import { useCallback, useLayoutEffect, useRef, useState } from 'react'

/**
 * Measures rendered header cell widths so pinned (sticky-left) columns can be
 * stacked next to each other. Attach `setHeaderRef(key)` to every <th> and use
 * `offsets[key]` as the `left` style of pinned header and body cells.
 *
 * `deps` should change whenever cell widths may change (visible columns, rows).
 */
export function usePinnedColumnOffsets(pinnedKeys: string[], deps: unknown[]) {
  const headerRefs = useRef<Record<string, HTMLTableCellElement | null>>({})
  const [offsets, setOffsets] = useState<Record<string, number>>({})
  const pinnedSignature = pinnedKeys.join('|')

  useLayoutEffect(() => {
    const measure = () => {
      let acc = 0
      const next: Record<string, number> = {}
      pinnedKeys.forEach((key) => {
        next[key] = acc
        acc += headerRefs.current[key]?.offsetWidth ?? 0
      })
      setOffsets((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next))
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pinnedSignature, ...deps])

  const setHeaderRef = useCallback(
    (key: string) => (el: HTMLTableCellElement | null) => {
      headerRefs.current[key] = el
    },
    []
  )

  return { offsets, setHeaderRef }
}

/** Tailwind classes shared by every column-managed table. */
export const pinnedColumnClasses = {
  /** Header cell that is pinned left. Pass `isLast` for the right-most pinned column. */
  head: (isLast: boolean) => `sticky z-20 ${isLast ? 'shadow-[inset_-1px_0_0_rgba(255,255,255,0.35)]' : ''}`,
  /** Body cell that is pinned left. */
  body: (isLast: boolean) => `sticky z-[5] bg-white ${isLast ? 'shadow-[inset_-1px_0_0_#e2e8f0]' : ''}`,
  /** Locked actions column pinned to the right edge. */
  actionsHead: 'sticky right-0 z-20',
  actionsBody: 'sticky right-0 z-[5] bg-white shadow-[inset_1px_0_0_#e2e8f0]',
  /** Same as above but without the divider line on the left. */
  actionsHeadPlain: 'sticky right-0 z-20',
  actionsBodyPlain: 'sticky right-0 z-[5] bg-white',
}
