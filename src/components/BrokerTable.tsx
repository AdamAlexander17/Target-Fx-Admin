import React, { useState, useMemo } from 'react'
import Loader from './ui/Loader'
import BrokerOverviewModal from './BrokerOverviewModal'
import {
  PencilIcon,
  TrashIcon,
  DocumentTextIcon,
  ArrowPathRoundedSquareIcon,
  ArrowsRightLeftIcon,
  EyeIcon
} from '@heroicons/react/24/outline'
import { Broker } from '../types'
import type { ColumnOption } from '../hooks/useColumnSettings'
import { usePinnedColumnOffsets, pinnedColumnClasses } from '../hooks/usePinnedColumnOffsets'

import { PermissionGate } from './PermissionGate'
import { MODULES } from '../utils/permissions'
import { usePermissions } from '../contexts/PermissionContext'

// ---------------------------------------------------------------------------
// Column definitions (every field returned by GET /api/brokers)
// ---------------------------------------------------------------------------

export const ACTIONS_COLUMN_KEY = 'actions'

export interface BrokerColumnDef extends ColumnOption {
  /** Field passed to onSort. Omit for non-sortable columns. */
  sortField?: string
  /** Client-side sort comparator value. Used by the page for fields the API cannot sort. */
  clientSortValue?: (b: Broker) => number | string
  align?: 'left' | 'center' | 'right'
  minWidth?: number
}

export const BROKER_COLUMNS: BrokerColumnDef[] = [
  { key: 'username', label: 'Username', defaultVisible: true, defaultPinned: true, sortField: 'username', minWidth: 110 },
  { key: 'full_name', label: 'Full Name', defaultVisible: true, sortField: 'full_name', minWidth: 140 },
  { key: 'default_percentage', label: 'Default %', defaultVisible: true, sortField: 'default_percentage' },
  { key: 'available_credit', label: 'Available Credit', defaultVisible: true, sortField: 'available_credit', clientSortValue: (b) => Number(b.credit_usage?.available_credit ?? b.available_credit ?? 0), minWidth: 120 },
  { key: 'credit_limit', label: 'Credit Limit', defaultVisible: true, sortField: 'credit_limit', clientSortValue: (b) => Number(b.credit_usage?.credit_limit ?? b.credit_limit ?? 0), minWidth: 110 },
  { key: 'max_credit_per_account', label: 'Max Credit / Account', defaultVisible: false, minWidth: 140 },
  { key: 'used_credit', label: 'Used Credit', defaultVisible: false, sortField: 'used_credit', clientSortValue: (b) => Number(b.credit_usage?.used_credit ?? 0), minWidth: 120 },
  { key: 'reserved_credit', label: 'Reserved Credit', defaultVisible: false, sortField: 'reserved_credit', clientSortValue: (b) => Number(b.credit_usage?.reserved_credit ?? 0), minWidth: 120 },
  { key: 'accounts_with_credit', label: 'Accounts With Credit', defaultVisible: false, sortField: 'accounts_with_credit', clientSortValue: (b) => Number(b.credit_usage?.accounts_with_credit ?? 0), minWidth: 140 },
  { key: 'pending_temp_credits', label: 'Pending Temp Credits', defaultVisible: false, sortField: 'pending_temp_credits', clientSortValue: (b) => Number(b.credit_usage?.pending_temp_credits ?? 0), minWidth: 140 },
  { key: 'pending_temp_credit_in', label: 'Temp Credit In', defaultVisible: false, minWidth: 120 },
  { key: 'pending_temp_credit_out', label: 'Temp Credit Out', defaultVisible: false, minWidth: 120 },
  { key: 'temp_credit_revert', label: 'Next Credit Revert', defaultVisible: false, minWidth: 160 },
  { key: 'is_active', label: 'Status', defaultVisible: true, sortField: 'is_active' },
  { key: 'telegram_id', label: 'Telegram ID', defaultVisible: true, sortField: 'telegram_id', clientSortValue: (b) => b.telegram_id ?? Number.MAX_SAFE_INTEGER, minWidth: 130 },
  { key: 'clients_count', label: 'Clients', defaultVisible: true, sortField: 'clients_count', clientSortValue: (b) => b.clients_count || 0 },
  { key: 'account_mappings_count', label: 'Account Mappings', defaultVisible: false, sortField: 'account_mappings_count', clientSortValue: (b) => b.account_mappings_count || 0, minWidth: 130 },
  { key: 'usd_rate_mode', label: 'USD Rate Mode', defaultVisible: false, minWidth: 110 },
  { key: 'usd_fixed_rate', label: 'USD Fixed Rate', defaultVisible: false, minWidth: 110 },
  { key: 'usd_spread', label: 'USD Spread', defaultVisible: false, minWidth: 100 },
  { key: 'last_login_at', label: 'Last Login', defaultVisible: false, sortField: 'last_login_at', clientSortValue: (b) => (b.last_login_at ? new Date(b.last_login_at).getTime() : 0), minWidth: 150 },
  { key: 'created_at', label: 'Created At', defaultVisible: false, sortField: 'created_at', minWidth: 150 },
  { key: 'updated_at', label: 'Updated At', defaultVisible: false, sortField: 'updated_at', minWidth: 150 },
  { key: ACTIONS_COLUMN_KEY, label: 'Actions', defaultVisible: true, locked: true },
]

/** Keys whose sorting is done in the browser because the API does not support them. */
export const BROKER_CLIENT_SORT_FIELDS = BROKER_COLUMNS.filter((c) => c.clientSortValue).map((c) => c.sortField as string)

/** Comparator value for a client-side sort field, or undefined if the field is API-sorted. */
export const brokerClientSortValue = (field: string, broker: Broker): number | string | undefined =>
  BROKER_COLUMNS.find((c) => c.sortField === field)?.clientSortValue?.(broker)

const columnByKey = new Map(BROKER_COLUMNS.map((c) => [c.key, c]))

// ---------------------------------------------------------------------------
// Formatting helpers
// ---------------------------------------------------------------------------

// null/undefined → "0.00"; numbers in Indian grouping with 2 decimals
const formatCredit = (v?: number | null) =>
  v === null || v === undefined || Number.isNaN(Number(v))
    ? '0.00'
    : Number(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const formatNumber = (v?: number | null, digits = 2) =>
  v === null || v === undefined || Number.isNaN(Number(v))
    ? '—'
    : Number(v).toLocaleString('en-IN', { maximumFractionDigits: digits })

const formatDateTime = (v?: string | null) => {
  if (!v) return '—'
  const d = new Date(v.includes('T') ? v : v.replace(' ', 'T'))
  if (Number.isNaN(d.getTime())) return v
  return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true })
}

const Muted: React.FC<{ children?: React.ReactNode }> = ({ children }) => (
  <span className="text-slate-300 text-xs">{children ?? '—'}</span>
)

const Text: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className = '' }) => (
  <p className={`text-xs text-slate-700 ${className}`}>{children}</p>
)

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

interface BrokerTableProps {
  brokers: Broker[]
  isLoading: boolean
  onEdit: (broker: Broker) => void
  onDelete: (id: number) => void
  onToggleStatus: (id: number) => void
  onViewBills?: (broker: Broker) => void
  onViewExchange?: (broker: Broker) => void
  onUnlock?: (broker: Broker) => void
  onSort: (field: string) => void
  currentSort: { field: string; order: 'ASC' | 'DESC' }
  pagination?: {
    page: number
    limit: number
    total: number
    pages: number
  }
  currentPage: number
  onPageChange: (page: number) => void
  topContent?: React.ReactNode
  /** Visible column keys in display order. Defaults to the built-in default set. */
  visibleColumns?: string[]
  /** Keys of visible columns pinned (sticky) to the left. */
  pinnedColumns?: string[]
}

const DEFAULT_VISIBLE = BROKER_COLUMNS.filter((c) => c.defaultVisible !== false).map((c) => c.key)
const DEFAULT_PINNED = BROKER_COLUMNS.filter((c) => c.defaultPinned).map((c) => c.key)

const BrokerTable: React.FC<BrokerTableProps> = ({
  brokers,
  isLoading,
  onEdit,
  onDelete,
  onToggleStatus,
  onViewBills,
  onViewExchange,
  onUnlock,
  onSort,
  currentSort,
  topContent,
  visibleColumns = DEFAULT_VISIBLE,
  pinnedColumns = DEFAULT_PINNED,
}) => {
  usePermissions()
  const [overviewBroker, setOverviewBroker] = useState<Broker | null>(null)

  const columns = useMemo(
    () => visibleColumns.map((k) => columnByKey.get(k)).filter((c): c is BrokerColumnDef => Boolean(c)),
    [visibleColumns]
  )
  const pinnedSet = useMemo(() => new Set(pinnedColumns), [pinnedColumns])
  const pinnedInOrder = useMemo(() => columns.filter((c) => pinnedSet.has(c.key) && !c.locked).map((c) => c.key), [columns, pinnedSet])
  const lastPinnedKey = pinnedInOrder[pinnedInOrder.length - 1]

  // Sticky-left offsets for pinned columns, measured from rendered header widths.
  const { offsets: stickyLeft, setHeaderRef } = usePinnedColumnOffsets(pinnedInOrder, [visibleColumns.join('|'), brokers])

  const pinnedCellStyle = (key: string): React.CSSProperties | undefined =>
    pinnedSet.has(key) ? { left: stickyLeft[key] ?? 0 } : undefined

  const pinnedHeadClass = (key: string) => (pinnedSet.has(key) ? pinnedColumnClasses.head(key === lastPinnedKey) : '')
  const pinnedBodyClass = (key: string) => (pinnedSet.has(key) ? pinnedColumnClasses.body(key === lastPinnedKey) : '')

  const renderCell = (column: BrokerColumnDef, broker: Broker): React.ReactNode => {
    const cu = broker.credit_usage
    switch (column.key) {
      case 'username':
        return <p className="text-sm font-medium text-slate-900">{broker.username || 'No Username'}</p>
      case 'full_name':
        return <Text>{broker.full_name || '-'}</Text>
      case 'default_percentage':
        return <Text>{broker.default_percentage ?? 0}</Text>
      case 'available_credit':
        return <Text>{formatCredit(cu?.available_credit)}</Text>
      case 'credit_limit':
        return <Text className="font-semibold">{formatCredit(cu?.credit_limit)}</Text>
      case 'max_credit_per_account':
        return <Text>{formatCredit(cu?.max_credit_per_account ?? broker.max_credit_per_account)}</Text>
      case 'used_credit':
        return <Text>{formatCredit(cu?.used_credit)}</Text>
      case 'reserved_credit':
        return <Text>{formatCredit(cu?.reserved_credit)}</Text>
      case 'accounts_with_credit':
        return (
          <Text>
            <span className="font-semibold text-slate-800">{formatNumber(cu?.accounts_with_credit, 0)}</span>
            <span className="text-slate-400"> / {formatNumber(cu?.accounts ?? broker.clients_count, 0)}</span>
          </Text>
        )
      case 'pending_temp_credits':
        return <Text>{formatNumber(cu?.pending_temp_credits, 0)}</Text>
      case 'pending_temp_credit_in':
        return <Text>{formatCredit(cu?.pending_temp_credit_in)}</Text>
      case 'pending_temp_credit_out':
        return <Text>{formatCredit(cu?.pending_temp_credit_out)}</Text>
      case 'temp_credit_revert': {
        const r = cu?.temp_credit_revert
        if (!r?.next_at_text) return <Muted />
        return (
          <div className="text-xs text-slate-700 leading-tight">
            <p>{formatDateTime(r.next_at_text)}</p>
            <p className="text-[10px] text-slate-400 capitalize">
              {r.weekday ?? ''} {r.time ?? ''} {r.timezone ? `· ${r.timezone}` : ''}
            </p>
          </div>
        )
      }
      case 'is_active':
        return (
          <PermissionGate module={MODULES.BROKERS} action="edit">
            <label className="relative inline-flex items-center cursor-pointer group/toggle">
              <input type="checkbox" className="sr-only peer" checked={broker.is_active} onChange={() => onToggleStatus(broker.id)} />
              <div className="w-9 h-5 bg-blue-200 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-blue-300/50 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all after:shadow-sm peer-checked:bg-gradient-to-r peer-checked:from-blue-600 peer-checked:to-blue-700"></div>
            </label>
          </PermissionGate>
        )
      case 'telegram_id':
        return broker.telegram_id ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-700 border border-sky-100">
            <svg className="w-3 h-3" viewBox="0 0 24 24" fill="currentColor">
              <path d="M9.04 15.31l-.38 5.32c.54 0 .78-.23 1.06-.5l2.55-2.44 5.28 3.87c.97.53 1.66.25 1.91-.9L22.9 4.62c.31-1.42-.51-1.98-1.45-1.63L2.9 10.6c-1.4.54-1.38 1.32-.24 1.67l4.7 1.47L18.23 7.3c.51-.34.98-.16.6.19l-9.79 7.82z" />
            </svg>
            {broker.telegram_id}
          </span>
        ) : (
          <Muted />
        )
      case 'clients_count':
        return <p className="text-xs font-semibold text-slate-600">{broker.clients_count || 0}</p>
      case 'account_mappings_count':
        return <Text>{broker.account_mappings_count ?? 0}</Text>
      case 'usd_rate_mode': {
        const mode = (broker.usd_rate_mode || '').toString().toLowerCase()
        if (!mode) return <Muted />
        return (
          <span
            className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold border capitalize ${
              mode === 'live' ? 'bg-emerald-50 text-emerald-700 border-emerald-100' : 'bg-amber-50 text-amber-700 border-amber-100'
            }`}
          >
            {mode}
          </span>
        )
      }
      case 'usd_fixed_rate':
        return broker.usd_fixed_rate === null || broker.usd_fixed_rate === undefined ? <Muted /> : <Text>{formatNumber(broker.usd_fixed_rate, 4)}</Text>
      case 'usd_spread':
        return <Text>{formatNumber(broker.usd_spread ?? 0, 4)}</Text>
      case 'last_login_at':
        return broker.last_login_at ? <Text>{formatDateTime(broker.last_login_at)}</Text> : <Muted>Never</Muted>
      case 'created_at':
        return <Text>{formatDateTime(broker.created_at)}</Text>
      case 'updated_at':
        return <Text>{formatDateTime(broker.updated_at)}</Text>
      case ACTIONS_COLUMN_KEY:
        return (
          <div className="flex items-center justify-center gap-1">
            <button
              onClick={() => setOverviewBroker(broker)}
              className="group/btn relative p-1.5 text-blue-600 hover:text-white rounded-lg bg-blue-50 hover:bg-blue-700 transition-all duration-200 hover:shadow-md hover:shadow-blue-500/50 hover:scale-110"
              title="Overview"
            >
              <EyeIcon className="w-3.5 h-3.5 transition-transform group-hover/btn:scale-110" />
            </button>
            {onViewBills && (
              <button
                onClick={() => onViewBills(broker)}
                className="group/btn relative p-1.5 text-blue-600 hover:text-white rounded-lg bg-blue-50 hover:bg-blue-700 transition-all duration-200 hover:shadow-md hover:shadow-blue-500/50 hover:scale-110"
                title="View bills"
              >
                <DocumentTextIcon className="w-3.5 h-3.5 transition-transform group-hover/btn:scale-110" />
              </button>
            )}
            {onViewExchange && (
              <button
                onClick={() => onViewExchange(broker)}
                className="group/btn relative p-1.5 text-blue-600 hover:text-white rounded-lg bg-blue-50 hover:bg-blue-700 transition-all duration-200 hover:shadow-md hover:shadow-blue-500/50 hover:scale-110"
                title="View exchange data"
              >
                <ArrowsRightLeftIcon className="w-3.5 h-3.5 transition-transform group-hover/btn:scale-110" />
              </button>
            )}
            {onUnlock && (
              <button
                onClick={() => onUnlock(broker)}
                className="group/btn relative p-1.5 text-blue-600 hover:text-white rounded-lg bg-blue-50 hover:bg-blue-700 transition-all duration-200 hover:shadow-md hover:shadow-blue-500/50 hover:scale-110"
                title="Clear Login"
              >
                <ArrowPathRoundedSquareIcon className="w-3.5 h-3.5 transition-transform group-hover/btn:scale-110" />
              </button>
            )}
            <PermissionGate module={MODULES.BROKERS} action="edit">
              <button
                onClick={() => onEdit(broker)}
                className="group/btn relative p-1.5 text-blue-600 hover:text-white rounded-lg bg-blue-50 hover:bg-blue-700 transition-all duration-200 hover:shadow-md hover:shadow-blue-500/50 hover:scale-110"
                title="Edit broker"
              >
                <svg className="w-3.5 h-3.5 transition-transform group-hover/btn:scale-110" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                </svg>
              </button>
            </PermissionGate>
            <PermissionGate module={MODULES.BROKERS} action="delete">
              <button
                onClick={() => onDelete(broker.id)}
                className="group/btn relative p-1.5 text-red-500 hover:text-white rounded-lg bg-blue-50 hover:bg-gradient-to-r hover:from-red-500 hover:to-red-600 transition-all duration-200 hover:shadow-md hover:shadow-red-500/50 hover:scale-110"
                title="Delete broker"
              >
                <svg className="w-3.5 h-3.5 transition-transform group-hover/btn:scale-110" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
              </button>
            </PermissionGate>
          </div>
        )
      default:
        return <Muted />
    }
  }

  if (isLoading) {
    return (
      <div className="bg-white rounded-xl border border-slate-300 shadow-sm overflow-hidden">
        {topContent && <div className="p-3 border-b border-slate-300">{topContent}</div>}
        <Loader label="Loading brokers..." />
      </div>
    )
  }

  return (
    <div className="bg-white rounded-xl border border-slate-300 shadow-sm overflow-hidden">
      {topContent && <div className="p-3 border-b border-slate-300">{topContent}</div>}
      {/* Mobile view */}
      <div className="block sm:hidden">
        <div className="px-4 py-5 sm:p-6">
          <div className="space-y-4">
            {brokers.length === 0 && (
              <p className="py-8 text-center text-sm text-slate-500">No brokers match your search or filters.</p>
            )}
            {brokers.map((broker) => (
              <div key={broker.id} className="border border-slate-300 rounded-lg p-4">
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <h3 className="text-sm font-medium text-slate-900">{broker.username || 'No Username'}</h3>
                    <p className="text-sm text-slate-500">{broker.full_name || '-'}</p>
                    <p className="text-sm text-slate-500">Default %: {broker.default_percentage ?? 0}</p>
                    <p className="text-sm text-slate-500">Range: {broker.account_range_from} - {broker.account_range_to}</p>
                    <div className="mt-2 flex items-center space-x-3">
                      <div className="flex items-center space-x-2">
                        <span className="text-xs font-medium text-slate-600">Status:</span>
                        <PermissionGate module={MODULES.BROKERS} action="edit">
                          <label className="relative inline-flex items-center cursor-pointer group/toggle">
                            <input
                              type="checkbox"
                              className="sr-only peer"
                              checked={broker.is_active}
                              onChange={() => onToggleStatus(broker.id)}
                            />
                            <div className="w-9 h-5 bg-blue-200 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-blue-300/50 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all after:shadow-sm peer-checked:bg-gradient-to-r peer-checked:from-blue-600 peer-checked:to-blue-700"></div>
                          </label>
                        </PermissionGate>
                      </div>
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-50 text-blue-700">
                        @{broker.username}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center space-x-2">
                    {onViewBills && (
                      <button onClick={() => onViewBills(broker)} className="p-1 text-blue-500 hover:text-blue-700" title="View bills">
                        <DocumentTextIcon className="h-5 w-5" />
                      </button>
                    )}
                    {onViewExchange && (
                      <button onClick={() => onViewExchange(broker)} className="p-1 text-blue-500 hover:text-blue-700" title="View exchange data">
                        <ArrowsRightLeftIcon className="h-5 w-5" />
                      </button>
                    )}
                    {onUnlock && (
                      <button onClick={() => onUnlock(broker)} className="p-1 text-blue-500 hover:text-blue-700" title="Clear Login">
                        <ArrowPathRoundedSquareIcon className="h-5 w-5" />
                      </button>
                    )}
                    <PermissionGate module={MODULES.BROKERS} action="edit">
                      <button onClick={() => onEdit(broker)} className="p-1 text-slate-400 hover:text-slate-500">
                        <PencilIcon className="h-5 w-5" />
                      </button>
                    </PermissionGate>
                    <PermissionGate module={MODULES.BROKERS} action="delete">
                      <button onClick={() => onDelete(broker.id)} className="p-1 text-red-400 hover:text-red-500">
                        <TrashIcon className="h-5 w-5" />
                      </button>
                    </PermissionGate>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Desktop view */}
      <div className="hidden sm:block overflow-auto thin-scrollbar max-h-[calc(100vh-220px)]">
        <table className="w-full min-w-full border-separate border-spacing-0">
          <thead className="sticky top-0 z-10">
            <tr>
              {columns.map((column) => {
                const sortable = Boolean(column.sortField)
                const isSorted = sortable && currentSort.field === column.sortField
                const isActions = column.key === ACTIONS_COLUMN_KEY
                return (
                  <th
                    key={column.key}
                    ref={setHeaderRef(column.key)}
                    onClick={sortable ? () => onSort(column.sortField as string) : undefined}
                    style={{ ...pinnedCellStyle(column.key), minWidth: column.minWidth }}
                    className={`px-2 py-2.5 text-center text-xs font-bold uppercase tracking-wide text-white whitespace-nowrap bg-blue-600 border-b border-blue-700 ${
                      sortable ? 'cursor-pointer transition-colors hover:bg-blue-700' : ''
                    } ${pinnedHeadClass(column.key)} ${isActions ? pinnedColumnClasses.actionsHead : ''}`}
                    title={sortable ? 'Click to sort' : undefined}
                  >
                    <div className="flex items-center justify-center space-x-1">
                      <span>{column.label}</span>
                      {isSorted && <span className="text-white">{currentSort.order === 'ASC' ? '↑' : '↓'}</span>}
                    </div>
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {brokers.length === 0 && (
              <tr>
                <td colSpan={Math.max(1, columns.length)} className="px-4 py-10 text-center text-sm text-slate-500">
                  No brokers match your search or filters.
                </td>
              </tr>
            )}
            {columns.length === 0 && brokers.length > 0 && (
              <tr>
                <td className="px-4 py-10 text-center text-sm text-slate-500">
                  All columns are hidden. Use the column manager to show some.
                </td>
              </tr>
            )}
            {brokers.map((broker) => (
              <tr key={broker.id} className="group/row transition-colors duration-150 hover:bg-slate-50">
                {columns.map((column) => {
                  const isActions = column.key === ACTIONS_COLUMN_KEY
                  return (
                    <td
                      key={column.key}
                      style={pinnedCellStyle(column.key)}
                      className={`px-3 py-2.5 text-center whitespace-nowrap border-b border-slate-200 group-hover/row:bg-slate-50 ${pinnedBodyClass(column.key)} ${
                        isActions ? pinnedColumnClasses.actionsBody : ''
                      }`}
                    >
                      {renderCell(column, broker)}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {overviewBroker && <BrokerOverviewModal broker={overviewBroker} onClose={() => setOverviewBroker(null)} />}
    </div>
  )
}

export default BrokerTable
