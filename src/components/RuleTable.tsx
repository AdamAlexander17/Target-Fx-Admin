import React, { useMemo } from 'react'
import Loader from './ui/Loader'
import { motion } from 'framer-motion'
import { PowerIcon } from '@heroicons/react/24/outline'
import { Rule } from '../types'
import { PermissionGate } from './PermissionGate'
import { MODULES } from '../utils/permissions'
import { usePermissions } from '../contexts/PermissionContext'
import type { ColumnOption } from '../hooks/useColumnSettings'
import { usePinnedColumnOffsets, pinnedColumnClasses } from '../hooks/usePinnedColumnOffsets'

// ---------------------------------------------------------------------------
// Column definitions (every field of the Rule type)
// ---------------------------------------------------------------------------

export const RULE_ACTIONS_COLUMN_KEY = 'actions'

export interface RuleColumnDef extends ColumnOption {
  align?: 'left' | 'center' | 'right'
  minWidth?: number
}

export const RULE_COLUMNS: RuleColumnDef[] = [
  { key: 'rule_name', label: 'Rule Name', defaultVisible: true, align: 'left', minWidth: 160 },
  { key: 'rule_code', label: 'Code', defaultVisible: true, align: 'center', minWidth: 110 },
  { key: 'description', label: 'Description', defaultVisible: true, align: 'left', minWidth: 200 },
  { key: 'mt5_field', label: 'MT5 Field', defaultVisible: true, align: 'center', minWidth: 120 },
  { key: 'mt5_value_template', label: 'Value Template', defaultVisible: true, align: 'center', minWidth: 140 },
  { key: 'is_active', label: 'Status', defaultVisible: true, align: 'center' },
  { key: 'id', label: 'ID', defaultVisible: false, align: 'center' },
  { key: 'requires_time_parameter', label: 'Requires Time', defaultVisible: false, align: 'center', minWidth: 120 },
  { key: 'created_at', label: 'Created At', defaultVisible: false, align: 'center', minWidth: 140 },
  { key: 'updated_at', label: 'Updated At', defaultVisible: false, align: 'center', minWidth: 140 },
  { key: RULE_ACTIONS_COLUMN_KEY, label: 'Actions', defaultVisible: true, locked: true, align: 'center' },
]

const columnByKey = new Map(RULE_COLUMNS.map((c) => [c.key, c]))
const DEFAULT_VISIBLE = RULE_COLUMNS.filter((c) => c.defaultVisible !== false).map((c) => c.key)
const DEFAULT_PINNED = RULE_COLUMNS.filter((c) => c.defaultPinned).map((c) => c.key)

const alignClass = (align?: 'left' | 'center' | 'right') =>
  align === 'left' ? 'text-left' : align === 'right' ? 'text-right' : 'text-center'

interface RuleTableProps {
  rules: Rule[]
  isLoading: boolean
  onEdit: (rule: Rule) => void
  onDelete: (id: number) => void
  onToggleStatus: (rule: Rule) => void
  topContent?: React.ReactNode
  /** Visible column keys in display order. Defaults to the built-in default set. */
  visibleColumns?: string[]
  /** Keys of visible columns pinned (sticky) to the left. */
  pinnedColumns?: string[]
}

const RuleTable: React.FC<RuleTableProps> = ({
  rules,
  isLoading,
  onEdit,
  onDelete,
  onToggleStatus,
  topContent,
  visibleColumns = DEFAULT_VISIBLE,
  pinnedColumns = DEFAULT_PINNED,
}) => {
  const { canEdit, canDelete } = usePermissions()
  const showActions = canEdit(MODULES.RULES) || canDelete(MODULES.RULES)

  const columns = useMemo(
    () =>
      visibleColumns
        .map((k) => columnByKey.get(k))
        .filter((c): c is RuleColumnDef => Boolean(c))
        .filter((c) => c.key !== RULE_ACTIONS_COLUMN_KEY || showActions),
    [visibleColumns, showActions]
  )
  const pinnedSet = useMemo(() => new Set(pinnedColumns), [pinnedColumns])
  const pinnedInOrder = useMemo(() => columns.filter((c) => pinnedSet.has(c.key) && !c.locked).map((c) => c.key), [columns, pinnedSet])
  const lastPinnedKey = pinnedInOrder[pinnedInOrder.length - 1]
  const { offsets: stickyLeft, setHeaderRef } = usePinnedColumnOffsets(pinnedInOrder, [visibleColumns.join('|'), rules])

  const pinnedCellStyle = (key: string): React.CSSProperties | undefined =>
    pinnedSet.has(key) ? { left: stickyLeft[key] ?? 0 } : undefined
  const pinnedHeadClass = (key: string) => (pinnedSet.has(key) ? pinnedColumnClasses.head(key === lastPinnedKey) : '')
  const pinnedBodyClass = (key: string) => (pinnedSet.has(key) ? pinnedColumnClasses.body(key === lastPinnedKey) : '')

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    })
  }

  const formatDateTime = (dateString?: string | null) => {
    if (!dateString) return '—'
    const d = new Date(dateString.includes('T') ? dateString : dateString.replace(' ', 'T'))
    return Number.isNaN(d.getTime())
      ? dateString
      : d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true })
  }

  const renderCell = (column: RuleColumnDef, rule: Rule): React.ReactNode => {
    switch (column.key) {
      case 'rule_name':
        return (
          <>
            <div className="text-sm font-medium text-slate-900">{rule.rule_name}</div>
            {rule.requires_time_parameter && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-medium bg-white text-slate-700 mt-1">
                Requires Time
              </span>
            )}
          </>
        )
      case 'rule_code':
        return <span className="text-xs font-mono text-blue-700 bg-blue-50 px-2 py-1 rounded">{rule.rule_code}</span>
      case 'description':
        return (
          <div className="text-sm text-slate-600 max-w-xs truncate" title={rule.description}>
            {rule.description}
          </div>
        )
      case 'mt5_field':
        return <span className="text-sm text-slate-900">{rule.mt5_field}</span>
      case 'mt5_value_template':
        return <span className="text-xs font-mono text-slate-600 bg-white px-2 py-1 rounded">{rule.mt5_value_template}</span>
      case 'is_active':
        return (
          <span className="px-2.5 py-1 bg-blue-50 text-blue-700 rounded-full text-xs font-medium border border-slate-200">
            {rule.is_active ? 'Active' : 'Inactive'}
          </span>
        )
      case 'id':
        return <span className="text-xs font-mono text-slate-700">{rule.id}</span>
      case 'requires_time_parameter':
        return (
          <span
            className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
              rule.requires_time_parameter ? 'bg-emerald-50 text-emerald-700 border-emerald-100' : 'bg-slate-50 text-slate-500 border-slate-200'
            }`}
          >
            {rule.requires_time_parameter ? 'Yes' : 'No'}
          </span>
        )
      case 'created_at':
        return <span className="text-xs text-slate-700">{formatDateTime(rule.created_at)}</span>
      case 'updated_at':
        return <span className="text-xs text-slate-700">{formatDateTime(rule.updated_at)}</span>
      case RULE_ACTIONS_COLUMN_KEY:
        return (
          <div className="flex items-center justify-center gap-1">
            <PermissionGate module={MODULES.RULES} action="edit">
              <button
                onClick={() => onEdit(rule)}
                className="group/btn relative p-1.5 text-blue-600 hover:text-white rounded-lg bg-blue-50 hover:bg-blue-700 transition-all duration-200 hover:shadow-md hover:shadow-blue-500/50 hover:scale-110"
                title="Edit"
              >
                <svg className="w-3.5 h-3.5 transition-transform group-hover/btn:scale-110" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                </svg>
              </button>
            </PermissionGate>
            <PermissionGate module={MODULES.RULES} action="edit">
              <button
                onClick={() => onToggleStatus(rule)}
                className={`group/btn relative hover:text-white rounded-lg bg-blue-50 p-1.5 transition-all duration-200 hover:shadow-md hover:scale-110 ${
                  rule.is_active
                    ? 'text-orange-500 hover:bg-gradient-to-r hover:from-orange-500 hover:to-orange-600 hover:shadow-orange-500/50'
                    : 'text-green-600 hover:bg-gradient-to-r hover:from-green-500 hover:to-green-600 hover:shadow-green-500/50'
                }`}
                title={rule.is_active ? 'Deactivate' : 'Activate'}
              >
                <PowerIcon className="w-3.5 h-3.5 transition-transform group-hover/btn:scale-110" />
              </button>
            </PermissionGate>
            <PermissionGate module={MODULES.RULES} action="delete">
              <button
                onClick={() => onDelete(rule.id)}
                className="group/btn relative p-1.5 text-red-500 hover:text-white rounded-lg bg-blue-50 hover:bg-gradient-to-r hover:from-red-500 hover:to-red-600 transition-all duration-200 hover:shadow-md hover:shadow-red-500/50 hover:scale-110"
                title="Delete"
              >
                <svg className="w-3.5 h-3.5 transition-transform group-hover/btn:scale-110" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
              </button>
            </PermissionGate>
          </div>
        )
      default:
        return <span className="text-slate-300 text-xs">—</span>
    }
  }

  if (isLoading) {
    return (
      <div className="bg-white rounded-xl border border-slate-300 shadow-sm overflow-hidden">
        {topContent && <div className="p-3 border-b border-slate-300">{topContent}</div>}
        <Loader label="Loading rules..." />
      </div>
    )
  }

  if (rules.length === 0) {
    return (
      <div className="bg-white rounded-xl border border-slate-300 shadow-sm overflow-hidden">
        {topContent && <div className="p-3 border-b border-slate-300">{topContent}</div>}
        <div className="text-center py-12">
        <svg
          className="mx-auto h-12 w-12 text-slate-400"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
          />
        </svg>
        <h3 className="mt-2 text-sm font-medium text-slate-900">No rules found</h3>
        <p className="mt-1 text-sm text-slate-500">Get started by creating a new rule.</p>
        </div>
      </div>
    )
  }

  return (
    <div className="bg-white rounded-xl border border-slate-300 shadow-sm overflow-hidden">
      {topContent && <div className="p-3 border-b border-slate-300">{topContent}</div>}
      {/* Mobile view */}
      <div className="lg:hidden space-y-3">
        {rules.map((rule, index) => (
          <motion.div
            key={rule.id}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: index * 0.05 }}
            className="bg-white rounded-xl border border-slate-300 p-4 shadow-sm hover:shadow-md transition-shadow"
          >
            <div className="flex items-start justify-between mb-3">
              <div className="flex-1">
                <h3 className="font-semibold text-slate-900 text-sm">{rule.rule_name}</h3>
                <p className="text-xs text-slate-500 font-mono mt-0.5">{rule.rule_code}</p>
              </div>
              <span
                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${
                  rule.is_active
                    ? 'bg-blue-50 text-blue-700 border-slate-300'
                    : 'bg-white text-slate-400 border-slate-300'
                }`}
              >
                {rule.is_active ? 'Active' : 'Inactive'}
              </span>
            </div>

            <p className="text-xs text-slate-600 mb-3">{rule.description}</p>

            <div className="space-y-2 mb-3">
              <div className="flex items-center text-xs">
                <span className="text-slate-500 w-24">MT5 Field:</span>
                <span className="text-slate-900 font-medium">{rule.mt5_field}</span>
              </div>
              <div className="flex items-center text-xs">
                <span className="text-slate-500 w-24">Value:</span>
                <span className="text-slate-900 font-mono text-[11px]">{rule.mt5_value_template}</span>
              </div>
              {rule.requires_time_parameter && (
                <div className="flex items-center text-xs">
                  <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-white text-slate-700 font-medium">
                    Requires Time
                  </span>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between pt-3 border-t">
              <span className="text-xs text-slate-500">
                Created {formatDate(rule.created_at)}
              </span>
              <div className="flex items-center gap-1">
                <PermissionGate module={MODULES.RULES} action="edit">
                  <button
                    onClick={() => onEdit(rule)}
                    className="group relative p-2.5 text-slate-400 hover:text-white rounded-xl hover:bg-blue-700 transition-all duration-200 hover:shadow-lg hover:scale-105"
                    title="Edit"
                  >
                    <svg className="w-4 h-4 transition-transform group-hover:scale-110" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                    </svg>
                  </button>
                </PermissionGate>
                <PermissionGate module={MODULES.RULES} action="edit">
                  <button
                    onClick={() => onToggleStatus(rule)}
                    className={`group relative p-2.5 text-slate-400 hover:text-white rounded-xl transition-all duration-200 hover:shadow-lg hover:scale-105 ${
                      rule.is_active
                        ? 'hover:bg-gradient-to-r hover:from-orange-500 hover:to-orange-600'
                        : 'hover:bg-gradient-to-r hover:from-green-500 hover:to-green-600'
                    }`}
                    title={rule.is_active ? 'Deactivate' : 'Activate'}
                  >
                    <PowerIcon className="w-4 h-4 transition-transform group-hover:scale-110" />
                  </button>
                </PermissionGate>
                <PermissionGate module={MODULES.RULES} action="delete">
                  <button
                    onClick={() => onDelete(rule.id)}
                    className="group relative p-2.5 text-slate-400 hover:text-white rounded-xl hover:bg-gradient-to-r hover:from-red-500 hover:to-red-600 transition-all duration-200 hover:shadow-lg hover:scale-105"
                    title="Delete"
                  >
                    <svg className="w-4 h-4 transition-transform group-hover:scale-110" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                    </svg>
                  </button>
                </PermissionGate>
              </div>
            </div>
          </motion.div>
        ))}
      </div>

      {/* Desktop view */}
      <div className="hidden lg:block overflow-auto thin-scrollbar max-h-[calc(100vh-220px)]">
        <table className="w-full min-w-full border-separate border-spacing-0">
          <thead className="sticky top-0 z-10">
            <tr>
              {columns.map((column) => {
                return (
                  <th
                    key={column.key}
                    ref={setHeaderRef(column.key)}
                    style={{ ...pinnedCellStyle(column.key), minWidth: column.minWidth }}
                    className={`px-4 py-2.5 text-xs font-bold text-white uppercase tracking-wider whitespace-nowrap bg-blue-600 border-b border-blue-700 ${alignClass(column.align)} ${pinnedHeadClass(column.key)} ${column.key === 'actions' ? pinnedColumnClasses.actionsHeadPlain : ''}`}
                  >
                    {column.label}
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody className="bg-white">
            {columns.length === 0 && (
              <tr>
                <td className="px-4 py-10 text-center text-sm text-slate-500">
                  All columns are hidden. Use the column manager to show some.
                </td>
              </tr>
            )}
            {rules.map((rule, index) => (
              <motion.tr
                key={rule.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: index * 0.03 }}
                className="group/row hover:bg-slate-50 transition-colors"
              >
                {columns.map((column) => {
                  return (
                    <td
                      key={column.key}
                      style={pinnedCellStyle(column.key)}
                      className={`px-4 py-3 whitespace-nowrap border-b border-slate-200 group-hover/row:bg-slate-50 ${alignClass(column.align)} ${pinnedBodyClass(column.key)} ${column.key === 'actions' ? pinnedColumnClasses.actionsBodyPlain : ''}`}
                    >
                      {renderCell(column, rule)}
                    </td>
                  )
                })}
              </motion.tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export default RuleTable

