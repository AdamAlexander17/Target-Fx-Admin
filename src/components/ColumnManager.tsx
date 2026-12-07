import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AdjustmentsHorizontalIcon, ArrowPathIcon, MagnifyingGlassIcon } from '@heroicons/react/24/outline'
import type { ColumnSettings } from '../hooks/useColumnSettings'

interface ColumnManagerProps {
  settings: ColumnSettings
  title?: string
  /** Extra classes for the trigger button. */
  className?: string
  /** Which edge of the trigger the popover aligns to. */
  align?: 'left' | 'right'
}

const GripIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg className={className} viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
    <circle cx="7" cy="5" r="1.5" />
    <circle cx="13" cy="5" r="1.5" />
    <circle cx="7" cy="10" r="1.5" />
    <circle cx="13" cy="10" r="1.5" />
    <circle cx="7" cy="15" r="1.5" />
    <circle cx="13" cy="15" r="1.5" />
  </svg>
)

const PinIcon: React.FC<{ filled?: boolean; className?: string }> = ({ filled, className }) => (
  <svg
    className={className}
    viewBox="0 0 24 24"
    fill={filled ? 'currentColor' : 'none'}
    stroke="currentColor"
    strokeWidth={1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M9 4h6l-1 6 3 3v2h-4v5l-1 1-1-1v-5H7v-2l3-3z" />
  </svg>
)

/**
 * Show / hide, drag-to-reorder and pin columns of a data table.
 * Pure UI; all state lives in the `useColumnSettings` hook passed in.
 */
const ColumnManager: React.FC<ColumnManagerProps> = ({ settings, title = 'Show/Hide & Reorder Columns', className = '', align = 'left' }) => {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [dragKey, setDragKey] = useState<string | null>(null)
  const [overKey, setOverKey] = useState<string | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const [panelPos, setPanelPos] = useState<{ top: number; left?: number; right?: number }>({ top: 0 })

  // The panel is portaled to <body> so table cards with overflow-hidden and
  // sticky headers can never clip or overlap it. Position it under the trigger.
  useLayoutEffect(() => {
    if (!open) return
    const place = () => {
      const rect = rootRef.current?.getBoundingClientRect()
      if (!rect) return
      const top = rect.bottom + 8
      if (align === 'right') setPanelPos({ top, right: Math.max(8, window.innerWidth - rect.right) })
      else setPanelPos({ top, left: Math.max(8, rect.left) })
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [open, align])

  // Close on outside click or Escape
  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node
      if (rootRef.current?.contains(target) || panelRef.current?.contains(target)) return
      setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const manageable = useMemo(() => settings.orderedColumns.filter((c) => !c.locked), [settings.orderedColumns])
  const normalizedQuery = query.trim().toLowerCase()
  const filtered = useMemo(
    () => (normalizedQuery ? manageable.filter((c) => c.label.toLowerCase().includes(normalizedQuery)) : manageable),
    [manageable, normalizedQuery]
  )
  const visibleCount = manageable.filter((c) => settings.isVisible(c.key)).length
  const hiddenCount = manageable.length - visibleCount
  const canDrag = !normalizedQuery

  const endDrag = () => {
    setDragKey(null)
    setOverKey(null)
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`relative inline-flex items-center justify-center h-[38px] w-[38px] rounded-lg border bg-white transition-colors ${
          open ? 'border-blue-400 text-blue-700 ring-1 ring-blue-300' : 'border-slate-300 text-slate-600 hover:bg-slate-50 hover:text-slate-900'
        } ${className}`}
        title={`Manage columns (${visibleCount} of ${manageable.length} shown)`}
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <AdjustmentsHorizontalIcon className="w-5 h-5" />
        <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-blue-600 text-white text-[10px] font-semibold flex items-center justify-center shadow-sm">
          {visibleCount}
        </span>
      </button>

      {open &&
        createPortal(
        <div
          ref={panelRef}
          role="dialog"
          aria-label={title}
          style={{ top: panelPos.top, left: panelPos.left, right: panelPos.right, maxHeight: `calc(100vh - ${panelPos.top + 12}px)` }}
          className="fixed z-[1000] flex flex-col w-[340px] max-w-[calc(100vw-1rem)] rounded-xl border border-slate-200 bg-white shadow-2xl shadow-slate-900/20 overflow-hidden"
        >
          {/* Header */}
          <div className="flex items-center justify-between px-4 pt-3.5 pb-2.5">
            <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
            <button
              type="button"
              onClick={settings.reset}
              disabled={settings.isDefault}
              className="p-1.5 rounded-md text-slate-500 hover:text-blue-700 hover:bg-blue-50 disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-slate-500 transition-colors"
              title="Reset to default columns"
            >
              <ArrowPathIcon className="w-4 h-4" />
            </button>
          </div>

          {/* Search */}
          <div className="px-4">
            <div className="relative">
              <MagnifyingGlassIcon className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search columns..."
                className="w-full pl-9 pr-8 py-2 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-300 focus:border-blue-300"
                autoFocus
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-base leading-none"
                  aria-label="Clear column search"
                >
                  ×
                </button>
              )}
            </div>
            <div className="flex items-center justify-between py-2 text-[11px] text-slate-500">
              <span className="inline-flex items-center gap-1">
                {canDrag ? (
                  <>
                    Drag <GripIcon className="w-3.5 h-3.5 text-slate-400" /> to reorder
                  </>
                ) : (
                  'Clear search to reorder'
                )}
              </span>
              <span>
                {visibleCount}/{manageable.length} shown
              </span>
            </div>
          </div>

          {/* List */}
          <div className="border-t border-slate-200 max-h-[360px] min-h-0 overflow-y-auto">
            {filtered.length === 0 && <p className="px-4 py-8 text-center text-xs text-slate-500">No columns match your search.</p>}
            <ul className="py-1">
              {filtered.map((column, index) => {
                const visible = settings.isVisible(column.key)
                const pinned = settings.isPinned(column.key)
                const isDragging = dragKey === column.key
                const isOver = overKey === column.key && dragKey !== column.key
                const prev = filtered[index - 1]
                const showPinDivider = Boolean(prev) && settings.isPinned(prev.key) && !pinned && canDrag
                return (
                  <React.Fragment key={column.key}>
                    {showPinDivider && (
                      <li aria-hidden="true" className="mx-4 my-1 border-t border-dashed border-slate-200" />
                    )}
                    <li
                      draggable={canDrag}
                      onDragStart={(e) => {
                        if (!canDrag) return
                        e.dataTransfer.effectAllowed = 'move'
                        e.dataTransfer.setData('text/plain', column.key)
                        setDragKey(column.key)
                      }}
                      onDragOver={(e) => {
                        if (!dragKey || !canDrag) return
                        e.preventDefault()
                        e.dataTransfer.dropEffect = 'move'
                        if (overKey !== column.key) setOverKey(column.key)
                      }}
                      onDragLeave={() => {
                        if (overKey === column.key) setOverKey(null)
                      }}
                      onDrop={(e) => {
                        e.preventDefault()
                        if (dragKey && dragKey !== column.key) settings.move(dragKey, column.key)
                        endDrag()
                      }}
                      onDragEnd={endDrag}
                      className={`group flex items-center gap-2 px-3 py-1.5 mx-1 rounded-md select-none transition-colors ${
                        isDragging ? 'opacity-40' : ''
                      } ${isOver ? 'bg-blue-50 ring-1 ring-inset ring-blue-300' : 'hover:bg-slate-50'}`}
                    >
                      <span
                        className={`shrink-0 text-slate-300 ${canDrag ? 'cursor-grab active:cursor-grabbing group-hover:text-slate-500' : 'opacity-30'}`}
                        title={canDrag ? 'Drag to reorder' : undefined}
                      >
                        <GripIcon className="w-4 h-4" />
                      </span>
                      <label className="flex items-center gap-2.5 flex-1 min-w-0 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={visible}
                          onChange={() => settings.toggleVisible(column.key)}
                          className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 focus:ring-offset-0 cursor-pointer"
                        />
                        <span className={`text-sm truncate ${visible ? 'text-slate-800' : 'text-slate-500'}`}>{column.label}</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => settings.togglePinned(column.key)}
                        className={`shrink-0 p-1 rounded-md transition-colors ${
                          pinned
                            ? 'text-blue-600 hover:bg-blue-50'
                            : 'text-slate-300 hover:text-slate-500 hover:bg-slate-100 opacity-70 group-hover:opacity-100'
                        }`}
                        title={pinned ? 'Unpin column' : 'Pin column to the left'}
                        aria-pressed={pinned}
                      >
                        <PinIcon filled={pinned} className="w-4 h-4" />
                      </button>
                    </li>
                  </React.Fragment>
                )
              })}
            </ul>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-t border-slate-200 bg-slate-50">
            <button
              type="button"
              onClick={() => settings.setAllVisible(true)}
              disabled={hiddenCount === 0}
              className="text-xs font-medium text-blue-700 hover:text-blue-900 disabled:text-slate-400"
            >
              Show all
            </button>
            <button
              type="button"
              onClick={() => settings.setAllVisible(false)}
              disabled={visibleCount === 0}
              className="text-xs font-medium text-slate-600 hover:text-slate-900 disabled:text-slate-400"
            >
              Hide all
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="ml-auto px-3 py-1.5 text-xs font-semibold rounded-md bg-blue-600 text-white hover:bg-blue-700 transition-colors"
            >
              Done
            </button>
          </div>
        </div>,
        document.body
      )}
    </div>
  )
}

export default ColumnManager
