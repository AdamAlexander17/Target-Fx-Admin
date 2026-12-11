import React, { useMemo, useState } from 'react'
import Loader from './ui/Loader'
import { motion } from 'framer-motion'
import { AuditLog } from '../types'
import { format } from 'date-fns'
import type { ColumnOption } from '../hooks/useColumnSettings'
import { usePinnedColumnOffsets, pinnedColumnClasses } from '../hooks/usePinnedColumnOffsets'
import { summarizeAuditLog, formatAuditValues, formatAuditValue } from '../utils/auditLogFormat'

// ---------------------------------------------------------------------------
// Column definitions (every field of the AuditLog type)
// ---------------------------------------------------------------------------

export interface AuditLogColumnDef extends ColumnOption {
  /** Field passed to onSort. Omit for non-sortable columns. */
  sortField?: string
  align?: 'left' | 'center' | 'right'
  minWidth?: number
  /** Allow text wrapping (long values). */
  wrap?: boolean
  /** Absorb any spare table width so the other columns stay compact. */
  fill?: boolean
}

export const AUDIT_LOG_COLUMNS: AuditLogColumnDef[] = [
  { key: 'id', label: 'ID', defaultVisible: true, sortField: 'id', align: 'center', minWidth: 56 },
  { key: 'username', label: 'User', defaultVisible: true, sortField: 'username', align: 'left', minWidth: 120 },
  { key: 'action', label: 'Action', defaultVisible: true, sortField: 'action', align: 'left', minWidth: 190 },
  { key: 'table_name', label: 'Table', defaultVisible: true, sortField: 'table_name', align: 'left', minWidth: 90 },
  { key: 'broker_id', label: 'Broker ID', defaultVisible: true, sortField: 'record_id', align: 'center', minWidth: 80 },
  { key: 'client_login', label: 'Client Login', defaultVisible: true, align: 'center', minWidth: 96 },
  { key: 'ip_address', label: 'IP Address', defaultVisible: true, sortField: 'ip_address', align: 'left', minWidth: 120 },
  { key: 'created_at', label: 'Timestamp', defaultVisible: true, sortField: 'created_at', align: 'left', minWidth: 150 },
  { key: 'changes', label: 'Changes', defaultVisible: true, align: 'left', minWidth: 300, wrap: true, fill: true },
  { key: 'broker_username', label: 'Broker', defaultVisible: false, align: 'left', minWidth: 120 },
  { key: 'category', label: 'Category', defaultVisible: false, align: 'center', minWidth: 100 },
  { key: 'record_id', label: 'Record ID', defaultVisible: false, sortField: 'record_id', align: 'center', minWidth: 90 },
  { key: 'user_id', label: 'User ID', defaultVisible: false, sortField: 'user_id', align: 'center', minWidth: 80 },
  { key: 'user_email', label: 'User Email', defaultVisible: false, align: 'left', minWidth: 180 },
  { key: 'user_agent', label: 'User Agent', defaultVisible: false, align: 'left', minWidth: 240 },
  { key: 'new_values', label: 'New Values', defaultVisible: false, align: 'left', minWidth: 240, wrap: true },
  { key: 'old_values', label: 'Old Values', defaultVisible: false, align: 'left', minWidth: 240, wrap: true },
]

const columnByKey = new Map(AUDIT_LOG_COLUMNS.map((c) => [c.key, c]))
const DEFAULT_VISIBLE = AUDIT_LOG_COLUMNS.filter((c) => c.defaultVisible !== false).map((c) => c.key)
const DEFAULT_PINNED = AUDIT_LOG_COLUMNS.filter((c) => c.defaultPinned).map((c) => c.key)

const alignClass = (align?: 'left' | 'center' | 'right') =>
  align === 'left' ? 'text-left' : align === 'right' ? 'text-right' : 'text-center'

// ---------------------------------------------------------------------------
// Changes cell: plain-English headline + old -> new diff
// ---------------------------------------------------------------------------

const COLLAPSED_ROWS = 3

const ChangesCell: React.FC<{ log: AuditLog }> = ({ log }) => {
  const [expanded, setExpanded] = useState(false)
  const summary = useMemo(() => summarizeAuditLog(log), [log])
  const hasValues = Boolean(log.new_values || log.old_values)
  const rows = expanded ? summary.fields : summary.fields.slice(0, COLLAPSED_ROWS)
  const hiddenCount = summary.fields.length - rows.length
  const rawTooltip = hasValues ? `New: ${formatAuditValues(log.new_values)}\nOld: ${formatAuditValues(log.old_values)}` : undefined

  return (
    <div className="text-xs leading-tight" title={rawTooltip}>
      <p className="text-slate-800">
        <span className="font-semibold">{summary.headline}</span>
        <span className="text-slate-400"> · </span>
        <span className="text-[11px] text-slate-500">{summary.meta.join(' · ')}</span>
      </p>
      {rows.length > 0 && (
        <dl className="mt-1 grid grid-cols-[auto,1fr] gap-x-3 gap-y-px">
          {rows.map((f) => (
            <React.Fragment key={f.key}>
              <dt className={`whitespace-nowrap ${f.changed ? 'text-slate-600' : 'text-slate-400'}`}>{f.label}</dt>
              <dd className="min-w-0 break-words tabular-nums">
                {f.changed ? (
                  <>
                    {f.oldValue !== undefined && (
                      <span className="text-red-500 line-through decoration-red-300">{formatAuditValue(f.oldValue)}</span>
                    )}
                    {f.oldValue !== undefined && f.newValue !== undefined && <span className="mx-1 text-slate-400">→</span>}
                    {f.newValue !== undefined && (
                      <span className="font-medium text-emerald-700">{formatAuditValue(f.newValue)}</span>
                    )}
                  </>
                ) : (
                  <span className="text-slate-400">{formatAuditValue(f.newValue)} <span className="text-[10px]">(unchanged)</span></span>
                )}
              </dd>
            </React.Fragment>
          ))}
        </dl>
      )}
      {summary.fields.length > COLLAPSED_ROWS && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            setExpanded((v) => !v)
          }}
          className="mt-1 text-[11px] font-medium text-blue-600 hover:text-blue-800"
        >
          {expanded ? 'Show less' : `Show ${hiddenCount} more`}
        </button>
      )}
      {!hasValues && summary.fields.length === 0 && <span className="text-[11px] text-slate-400">No value changes recorded</span>}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

interface AuditLogTableProps {
  logs: AuditLog[]
  isLoading?: boolean
  onSort?: (field: string) => void
  currentSort?: { field: string; order: 'asc' | 'desc' }
  topContent?: React.ReactNode
  /** Visible column keys in display order. Defaults to the built-in default set. */
  visibleColumns?: string[]
  /** Keys of visible columns pinned (sticky) to the left. */
  pinnedColumns?: string[]
}

const AuditLogTable: React.FC<AuditLogTableProps> = ({
  logs,
  isLoading,
  onSort,
  currentSort,
  topContent,
  visibleColumns = DEFAULT_VISIBLE,
  pinnedColumns = DEFAULT_PINNED,
}) => {
  const columns = useMemo(
    () => visibleColumns.map((k) => columnByKey.get(k)).filter((c): c is AuditLogColumnDef => Boolean(c)),
    [visibleColumns]
  )
  const pinnedSet = useMemo(() => new Set(pinnedColumns), [pinnedColumns])
  const pinnedInOrder = useMemo(() => columns.filter((c) => pinnedSet.has(c.key) && !c.locked).map((c) => c.key), [columns, pinnedSet])
  const lastPinnedKey = pinnedInOrder[pinnedInOrder.length - 1]
  const { offsets: stickyLeft, setHeaderRef } = usePinnedColumnOffsets(pinnedInOrder, [visibleColumns.join('|'), logs])

  const pinnedCellStyle = (key: string): React.CSSProperties | undefined =>
    pinnedSet.has(key) ? { left: stickyLeft[key] ?? 0 } : undefined
  const pinnedHeadClass = (key: string) => (pinnedSet.has(key) ? pinnedColumnClasses.head(key === lastPinnedKey) : '')
  const pinnedBodyClass = (key: string) => (pinnedSet.has(key) ? pinnedColumnClasses.body(key === lastPinnedKey) : '')

  const getActionChipClass = (action: string): string => {
    if (action.includes('CREATE') || action.includes('LOGIN')) return 'bg-green-50 text-green-700 border-green-100'
    if (action.includes('UPDATE')) return 'bg-blue-50 text-blue-700 border-blue-100'
    if (action.includes('DELETE')) return 'bg-red-50 text-red-700 border-red-100'
    if (action.includes('LOGOUT')) return 'bg-amber-50 text-amber-700 border-amber-100'
    return 'bg-slate-50 text-slate-700 border-slate-200'
  }

  const formatDate = (dateString: string) => {
    try {
      return format(new Date(dateString), 'MMM dd, yyyy HH:mm:ss')
    } catch {
      return dateString
    }
  }

  const formatValues = formatAuditValues

  const Muted = () => <span className="text-slate-300 text-xs">—</span>

  const renderCell = (column: AuditLogColumnDef, log: AuditLog): React.ReactNode => {
    switch (column.key) {
      case 'id':
        return <p className="text-xs font-semibold text-slate-900 tabular-nums">{log.id}</p>
      case 'username':
        return (
          <>
            <p className="text-xs font-semibold text-slate-900 truncate max-w-[220px]" title={log.username}>{log.username}</p>
            {log.user_email && (
              <p className="text-[11px] text-slate-500 truncate max-w-[220px]" title={log.user_email}>{log.user_email}</p>
            )}
          </>
        )
      case 'action':
        return (
          <span className={`inline-flex items-center justify-center w-44 whitespace-nowrap px-2 py-0.5 rounded-full border text-[10px] font-semibold uppercase tracking-wide ${getActionChipClass(log.action)}`} title={log.action.replace(/_/g, ' ')}>
            {log.action.replace(/_/g, ' ')}
          </span>
        )
      case 'table_name':
        return <p className="text-xs text-slate-700 truncate max-w-[200px]" title={log.table_name}>{log.table_name}</p>
      case 'broker_id': {
        const id = log.broker_id ?? log.record_id
        return id === null || id === undefined ? <Muted /> : (
          <p className="text-xs text-slate-700 tabular-nums" title={log.broker_username ? `Broker ${log.broker_username}` : undefined}>{id}</p>
        )
      }
      case 'record_id':
        return <p className="text-xs text-slate-700 tabular-nums">{log.record_id}</p>
      case 'client_login':
        return log.client_login ? <p className="text-xs font-medium text-slate-800 tabular-nums">{log.client_login}</p> : <Muted />
      case 'broker_username':
        return log.broker_username ? <p className="text-xs text-slate-700">{log.broker_username}</p> : <Muted />
      case 'category':
        return log.category ? (
          <span className="inline-flex px-2 py-0.5 rounded-full border border-slate-200 bg-slate-50 text-[10px] font-semibold uppercase tracking-wide text-slate-600">
            {log.category}
          </span>
        ) : (
          <Muted />
        )
      case 'ip_address':
        return <p className="text-xs text-slate-700 tabular-nums truncate" title={log.ip_address}>{log.ip_address}</p>
      case 'created_at':
        return <p className="text-xs text-slate-700 whitespace-nowrap">{formatDate(log.created_at)}</p>
      case 'changes':
        return <ChangesCell log={log} />
      case 'user_id':
        return log.user_id === null || log.user_id === undefined ? <Muted /> : <p className="text-xs text-slate-700 tabular-nums">{log.user_id}</p>
      case 'user_email':
        return log.user_email ? <p className="text-xs text-slate-700 truncate max-w-[240px]" title={log.user_email}>{log.user_email}</p> : <Muted />
      case 'user_agent':
        return log.user_agent ? <p className="text-xs text-slate-700 truncate max-w-[320px]" title={log.user_agent}>{log.user_agent}</p> : <Muted />
      case 'new_values':
        return log.new_values ? (
          <p className="text-xs text-slate-600 line-clamp-2 break-words max-w-md" title={formatValues(log.new_values)}>{formatValues(log.new_values)}</p>
        ) : (
          <Muted />
        )
      case 'old_values':
        return log.old_values ? (
          <p className="text-xs text-slate-600 line-clamp-2 break-words max-w-md" title={formatValues(log.old_values)}>{formatValues(log.old_values)}</p>
        ) : (
          <Muted />
        )
      default:
        return <Muted />
    }
  }

  if (isLoading) {
    return (
      <div className="backdrop-blur-xl rounded-xl border shadow-lg p-8 transition-colors bg-white/80 border-white/60">
        {topContent && <div className="p-3 mb-3 border-b border-slate-300">{topContent}</div>}
        <Loader label="Loading audit logs..." />
      </div>
    )
  }

  if (logs.length === 0) {
    return (
      <div className="backdrop-blur-xl rounded-xl border shadow-lg p-12 text-center transition-colors bg-white/80 border-white/60">
        {topContent && <div className="p-3 mb-3 border-b border-slate-300 text-left">{topContent}</div>}
        <p className="text-slate-500">No audit logs found</p>
      </div>
    )
  }

  return (
    <div className="bg-white rounded-xl border border-slate-300 shadow-sm overflow-hidden">
      {topContent && <div className="p-3 border-b border-slate-300">{topContent}</div>}
      <div className="overflow-auto thin-scrollbar max-h-[calc(100vh-220px)]">
        <table className="w-full min-w-full border-separate border-spacing-0 text-sm">
          <thead className="sticky top-0 z-10">
            <tr>
              {columns.map((column) => {
                const sortable = Boolean(column.sortField && onSort)
                const isSorted = sortable && currentSort?.field === column.sortField
                const justify = column.align === 'left' ? 'justify-start' : column.align === 'right' ? 'justify-end' : 'justify-center'
                return (
                  <th
                    key={column.key}
                    ref={setHeaderRef(column.key)}
                    onClick={sortable ? () => onSort?.(column.sortField as string) : undefined}
                    style={{ ...pinnedCellStyle(column.key), minWidth: column.minWidth, width: column.fill ? '100%' : undefined }}
                    className={`px-3 py-2.5 text-xs font-bold text-white uppercase tracking-wider whitespace-nowrap bg-blue-600 border-b border-blue-700 ${alignClass(column.align)} ${
                      sortable ? 'cursor-pointer hover:bg-blue-700 transition-colors' : ''
                    } ${pinnedHeadClass(column.key)}`}
                    title={sortable ? 'Click to sort' : undefined}
                  >
                    <div className={`flex items-center ${justify} space-x-1`}>
                      <span>{column.label}</span>
                      {isSorted && <span className="text-white">{currentSort?.order === 'asc' ? '↑' : '↓'}</span>}
                    </div>
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {columns.length === 0 && (
              <tr>
                <td className="px-4 py-10 text-center text-sm text-slate-500">
                  All columns are hidden. Use the column manager to show some.
                </td>
              </tr>
            )}
            {logs.map((log, index) => (
              <motion.tr
                key={log.id}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(index, 12) * 0.02 }}
                className="group/row hover:bg-slate-50 transition-colors duration-150"
              >
                {columns.map((column) => (
                  <td
                    key={column.key}
                    style={pinnedCellStyle(column.key)}
                    className={`px-3 py-2 align-middle border-b border-slate-100 group-hover/row:bg-slate-50 ${column.wrap ? '' : 'whitespace-nowrap'} ${alignClass(column.align)} ${pinnedBodyClass(column.key)}`}
                  >
                    {renderCell(column, log)}
                  </td>
                ))}
              </motion.tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export default AuditLogTable
