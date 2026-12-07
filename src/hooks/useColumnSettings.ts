import { useCallback, useEffect, useMemo, useState } from 'react'

export interface ColumnOption {
  key: string
  label: string
  defaultVisible?: boolean
  defaultPinned?: boolean
  /** Column can never be hidden, moved or pinned (e.g. an Actions column). */
  locked?: boolean
}

export interface ColumnSettingsState {
  order: string[]
  hidden: string[]
  pinned: string[]
}

export interface ColumnSettings {
  /** Every column in display order: pinned first, then free, then locked. */
  orderedColumns: ColumnOption[]
  /** Keys of visible columns in display order. */
  visibleKeys: string[]
  /** Keys of visible pinned columns in display order. */
  pinnedKeys: string[]
  isVisible: (key: string) => boolean
  isPinned: (key: string) => boolean
  toggleVisible: (key: string) => void
  setAllVisible: (visible: boolean) => void
  togglePinned: (key: string) => void
  /** Move `key` so that it takes the slot where `targetKey` currently sits. */
  move: (key: string, targetKey: string) => void
  reset: () => void
  isDefault: boolean
}

const buildDefaults = (columns: ColumnOption[]): ColumnSettingsState => ({
  order: columns.map((c) => c.key),
  hidden: columns.filter((c) => c.defaultVisible === false && !c.locked).map((c) => c.key),
  pinned: columns.filter((c) => c.defaultPinned && !c.locked).map((c) => c.key),
})

// Drop keys that no longer exist and append new columns, so a stale
// localStorage entry never hides a freshly added field.
const reconcile = (saved: Partial<ColumnSettingsState> | null, columns: ColumnOption[]): ColumnSettingsState => {
  const defaults = buildDefaults(columns)
  if (!saved) return defaults
  const known = new Set(columns.map((c) => c.key))
  const lockedKeys = new Set(columns.filter((c) => c.locked).map((c) => c.key))
  const order = (saved.order ?? []).filter((k) => known.has(k))
  defaults.order.forEach((k) => {
    if (!order.includes(k)) order.push(k)
  })
  const hidden = (saved.hidden ?? defaults.hidden).filter((k) => known.has(k) && !lockedKeys.has(k))
  const pinned = (saved.pinned ?? defaults.pinned).filter((k) => known.has(k) && !lockedKeys.has(k))
  return { order, hidden, pinned }
}

const readStorage = (storageKey: string): Partial<ColumnSettingsState> | null => {
  try {
    const raw = window.localStorage.getItem(storageKey)
    return raw ? (JSON.parse(raw) as Partial<ColumnSettingsState>) : null
  } catch {
    return null
  }
}

const sameSet = (a: string[], b: string[]) => [...a].sort().join('|') === [...b].sort().join('|')

/**
 * Persisted show/hide, reorder and pin state for a data table.
 * Stored in localStorage under `storageKey`.
 */
export function useColumnSettings(storageKey: string, columns: ColumnOption[]): ColumnSettings {
  const columnsKey = columns.map((c) => c.key).join('|')
  const [state, setState] = useState<ColumnSettingsState>(() => reconcile(readStorage(storageKey), columns))

  // Re-reconcile if the column list itself changes between renders.
  useEffect(() => {
    setState((prev) => reconcile(prev, columns))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [columnsKey])

  useEffect(() => {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(state))
    } catch {
      /* storage unavailable; settings simply won't persist */
    }
  }, [state, storageKey])

  const byKey = useMemo(() => new Map(columns.map((c) => [c.key, c])), [columns])
  const hiddenSet = useMemo(() => new Set(state.hidden), [state.hidden])
  const pinnedSet = useMemo(() => new Set(state.pinned), [state.pinned])

  const orderedColumns = useMemo(() => {
    const ordered = state.order.map((k) => byKey.get(k)).filter((c): c is ColumnOption => Boolean(c))
    const pinned = ordered.filter((c) => !c.locked && pinnedSet.has(c.key))
    const free = ordered.filter((c) => !c.locked && !pinnedSet.has(c.key))
    const locked = ordered.filter((c) => c.locked)
    return [...pinned, ...free, ...locked]
  }, [state.order, byKey, pinnedSet])

  const visibleKeys = useMemo(
    () => orderedColumns.filter((c) => !hiddenSet.has(c.key)).map((c) => c.key),
    [orderedColumns, hiddenSet]
  )
  const pinnedKeys = useMemo(
    () => visibleKeys.filter((k) => pinnedSet.has(k) && !byKey.get(k)?.locked),
    [visibleKeys, pinnedSet, byKey]
  )

  const isVisible = useCallback((key: string) => !hiddenSet.has(key), [hiddenSet])
  const isPinned = useCallback((key: string) => pinnedSet.has(key), [pinnedSet])

  const toggleVisible = useCallback(
    (key: string) => {
      if (byKey.get(key)?.locked) return
      setState((prev) => ({
        ...prev,
        hidden: prev.hidden.includes(key) ? prev.hidden.filter((k) => k !== key) : [...prev.hidden, key],
      }))
    },
    [byKey]
  )

  const setAllVisible = useCallback(
    (visible: boolean) => {
      setState((prev) => ({
        ...prev,
        hidden: visible ? [] : columns.filter((c) => !c.locked).map((c) => c.key),
      }))
    },
    [columns]
  )

  const togglePinned = useCallback(
    (key: string) => {
      if (byKey.get(key)?.locked) return
      setState((prev) => {
        const wasPinned = prev.pinned.includes(key)
        return {
          ...prev,
          pinned: wasPinned ? prev.pinned.filter((k) => k !== key) : [...prev.pinned, key],
          // Pinning a hidden column also shows it; otherwise the pin does nothing visible.
          hidden: wasPinned ? prev.hidden : prev.hidden.filter((k) => k !== key),
        }
      })
    },
    [byKey]
  )

  const move = useCallback(
    (key: string, targetKey: string) => {
      if (key === targetKey) return
      if (byKey.get(key)?.locked || byKey.get(targetKey)?.locked) return
      setState((prev) => {
        const order = [...prev.order]
        const from = order.indexOf(key)
        const to = order.indexOf(targetKey)
        if (from === -1 || to === -1) return prev
        order.splice(from, 1)
        order.splice(to, 0, key)
        // Dragging across the pinned boundary adopts the target's pin state.
        const targetPinned = prev.pinned.includes(targetKey)
        const pinned = targetPinned
          ? prev.pinned.includes(key)
            ? prev.pinned
            : [...prev.pinned, key]
          : prev.pinned.filter((k) => k !== key)
        return { ...prev, order, pinned }
      })
    },
    [byKey]
  )

  const reset = useCallback(() => setState(buildDefaults(columns)), [columns])

  const isDefault = useMemo(() => {
    const d = buildDefaults(columns)
    return (
      d.order.join('|') === state.order.join('|') &&
      sameSet(d.hidden, state.hidden) &&
      sameSet(d.pinned, state.pinned)
    )
  }, [columns, state])

  return {
    orderedColumns,
    visibleKeys,
    pinnedKeys,
    isVisible,
    isPinned,
    toggleVisible,
    setAllVisible,
    togglePinned,
    move,
    reset,
    isDefault,
  }
}
