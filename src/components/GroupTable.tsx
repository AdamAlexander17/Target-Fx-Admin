import React, { useState, useMemo } from 'react'
import Loader from './ui/Loader'
import { motion } from 'framer-motion'
import { 
  PowerIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ServerIcon,
  CalendarIcon
} from '@heroicons/react/24/outline'
import { Group } from '../types'

import { PermissionGate } from './PermissionGate'
import { MODULES } from '../utils/permissions'
import { usePermissions } from '../contexts/PermissionContext'
import type { ColumnOption } from '../hooks/useColumnSettings'
import { usePinnedColumnOffsets, pinnedColumnClasses } from '../hooks/usePinnedColumnOffsets'

// ---------------------------------------------------------------------------
// Column definitions (fields of the Group type returned by the groups API)
// ---------------------------------------------------------------------------

export const GROUP_ACTIONS_COLUMN_KEY = 'actions'

export interface GroupColumnDef extends ColumnOption {
  /** Field used for the table's internal client-side sort. Omit for non-sortable columns. */
  sortField?: string
  minWidth?: number
}

export const GROUP_COLUMNS: GroupColumnDef[] = [
  { key: 'broker_view_group', label: 'Group', defaultVisible: true, sortField: 'broker_view_group', minWidth: 150 },
  { key: 'mt5_group', label: 'MT5 Group', defaultVisible: true, sortField: 'mt5_group', minWidth: 140 },
  { key: 'description', label: 'Description', defaultVisible: true, minWidth: 200 },
  { key: 'is_active', label: 'Status', defaultVisible: true, sortField: 'is_active' },
  { key: 'created_at', label: 'Created', defaultVisible: true, sortField: 'created_at', minWidth: 110 },
  { key: 'id', label: 'ID', defaultVisible: false },
  { key: 'updated_at', label: 'Updated', defaultVisible: false, sortField: 'updated_at', minWidth: 110 },
  { key: GROUP_ACTIONS_COLUMN_KEY, label: 'Actions', defaultVisible: true, locked: true },
]

const columnByKey = new Map(GROUP_COLUMNS.map((c) => [c.key, c]))
const DEFAULT_VISIBLE = GROUP_COLUMNS.filter((c) => c.defaultVisible !== false).map((c) => c.key)
const DEFAULT_PINNED = GROUP_COLUMNS.filter((c) => c.defaultPinned).map((c) => c.key)

interface GroupTableProps {
  groups: Group[]
  isLoading: boolean
  onEdit: (group: Group) => void
  onDelete: (id: number) => void
  onToggleStatus: (id: number) => void
  pagination?: {
    page: number
    limit: number
    total: number
    total_pages: number
  }
  currentPage: number
  onPageChange: (page: number) => void
  viewMode: 'table' | 'grid'
  topContent?: React.ReactNode
  /** Visible column keys in display order. Defaults to the built-in default set. */
  visibleColumns?: string[]
  /** Keys of visible columns pinned (sticky) to the left. */
  pinnedColumns?: string[]
}

const GroupTable: React.FC<GroupTableProps> = ({
  groups,
  isLoading,
  onEdit,
  onDelete,
  onToggleStatus,
  pagination,
  currentPage,
  onPageChange,
  viewMode,
  topContent,
  visibleColumns = DEFAULT_VISIBLE,
  pinnedColumns = DEFAULT_PINNED,
}) => {
  const { canEdit, canDelete } = usePermissions()
  const showActions = canEdit(MODULES.GROUPS) || canDelete(MODULES.GROUPS)

  const columns = useMemo(
    () =>
      visibleColumns
        .map((k) => columnByKey.get(k))
        .filter((c): c is GroupColumnDef => Boolean(c))
        .filter((c) => c.key !== GROUP_ACTIONS_COLUMN_KEY || showActions),
    [visibleColumns, showActions]
  )
  const pinnedSet = useMemo(() => new Set(pinnedColumns), [pinnedColumns])
  const pinnedInOrder = useMemo(() => columns.filter((c) => pinnedSet.has(c.key) && !c.locked).map((c) => c.key), [columns, pinnedSet])
  const lastPinnedKey = pinnedInOrder[pinnedInOrder.length - 1]

  // Sticky-left offsets for pinned columns, measured from rendered header widths.
  const { offsets: stickyLeft, setHeaderRef } = usePinnedColumnOffsets(pinnedInOrder, [visibleColumns.join('|'), groups, viewMode])

  const pinnedCellStyle = (key: string): React.CSSProperties | undefined =>
    pinnedSet.has(key) ? { left: stickyLeft[key] ?? 0 } : undefined
  const pinnedHeadClass = (key: string) => (pinnedSet.has(key) ? pinnedColumnClasses.head(key === lastPinnedKey) : '')
  const pinnedBodyClass = (key: string) => (pinnedSet.has(key) ? pinnedColumnClasses.body(key === lastPinnedKey) : '')
  const [sortField, setSortField] = useState<string | null>(null)
  const [sortOrder, setSortOrder] = useState<'ASC' | 'DESC'>('ASC')

  const handleSort = (field: string) => {
    if (sortField === field) {
      setSortOrder(sortOrder === 'ASC' ? 'DESC' : 'ASC')
    } else {
      setSortField(field)
      setSortOrder('ASC')
    }
  }

  const sortedGroups = useMemo(() => {
    if (!sortField) return groups

    return [...groups].sort((a, b) => {
      let aValue: any = a[sortField as keyof Group]
      let bValue: any = b[sortField as keyof Group]

      // Handle boolean for is_active
      if (sortField === 'is_active') {
        aValue = aValue ? 1 : 0
        bValue = bValue ? 1 : 0
      }

      if (aValue < bValue) return sortOrder === 'ASC' ? -1 : 1
      if (aValue > bValue) return sortOrder === 'ASC' ? 1 : -1
      return 0
    })
  }, [groups, sortField, sortOrder])
  if (isLoading) {
    return (
      <div className={`backdrop-blur-xl rounded-xl border shadow-lg transition-colors ${
        false 
          ? 'bg-blue-800/80 border-blue-700/60' 
          : 'bg-white/80 border-white/60'
      }`}>
        {topContent && <div className="p-3 border-b border-slate-300">{topContent}</div>}
        <Loader label="Loading groups..." />
      </div>
    )
  }

  if (groups.length === 0) {
    return (
      <div className={`backdrop-blur-xl rounded-xl border shadow-lg transition-colors ${
        false 
          ? 'bg-blue-800/80 border-blue-700/60' 
          : 'bg-white/80 border-white/60'
      }`}>
        {topContent && <div className="p-3 border-b border-slate-300">{topContent}</div>}
        <div className="p-8 text-center">
        <ServerIcon className="w-12 h-12 mx-auto mb-3 text-slate-300" />
        <h3 className="text-base font-medium mb-1 text-slate-900">No groups found</h3>
        <p className="text-sm text-slate-500">Create your first trading group to get started.</p>
        </div>
      </div>
    )
  }

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    })
  }

  const getGroupTypeColor = (mt5Group: string) => {
    if (mt5Group.toLowerCase().includes('demo')) {
      return 'bg-blue-100 text-slate-800'
    } else if (mt5Group.toLowerCase().includes('real')) {
      return 'bg-green-100 text-green-800'
    } else if (mt5Group.toLowerCase().includes('vip') || mt5Group.toLowerCase().includes('premium')) {
      return 'bg-purple-100 text-purple-800'
    }
    return 'bg-blue-100 text-slate-800'
  }

  const renderCell = (column: GroupColumnDef, group: Group): React.ReactNode => {
    switch (column.key) {
      case 'broker_view_group':
        return <p className="font-medium text-slate-900 text-xs">{group.broker_view_group}</p>
      case 'mt5_group':
        return (
          <span className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-medium ${getGroupTypeColor(group.mt5_group)}`}>
            {group.mt5_group}
          </span>
        )
      case 'description':
        return (
          <p className="text-xs text-slate-700 max-w-xs truncate" title={group.description}>
            {group.description}
          </p>
        )
      case 'is_active':
        return (
          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium ${
            group.is_active
              ? 'bg-green-100 text-green-800'
              : 'bg-red-100 text-red-800'
          }`}>
            {group.is_active ? 'Active' : 'Inactive'}
          </span>
        )
      case 'created_at':
        return <span className="text-[10px] text-slate-500">{formatDate(group.created_at)}</span>
      case 'updated_at':
        return <span className="text-[10px] text-slate-500">{group.updated_at ? formatDate(group.updated_at) : '—'}</span>
      case 'id':
        return <span className="text-xs font-mono text-slate-700">{group.id}</span>
      case GROUP_ACTIONS_COLUMN_KEY:
        return (
          <div className="flex items-center space-x-0.5">
            <PermissionGate module={MODULES.GROUPS} action="edit">
              <button
                onClick={() => onEdit(group)}
                className="group relative p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-blue-700 transition-all duration-200 hover:shadow-md hover:scale-105"
                title="Edit"
              >
                <svg className="w-3.5 h-3.5 transition-transform group-hover:scale-110" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                </svg>
              </button>
            </PermissionGate>
            <PermissionGate module={MODULES.GROUPS} action="edit">
              <button
                onClick={() => onToggleStatus(group.id)}
                className={`group relative p-1.5 text-slate-400 hover:text-white rounded-lg transition-all duration-200 hover:shadow-md hover:scale-105 ${
                  group.is_active
                    ? 'hover:bg-gradient-to-r hover:from-orange-500 hover:to-orange-600'
                    : 'hover:bg-gradient-to-r hover:from-green-500 hover:to-green-600'
                }`}
                title={group.is_active ? 'Deactivate' : 'Activate'}
              >
                <PowerIcon className="w-3.5 h-3.5 transition-transform group-hover:scale-110" />
              </button>
            </PermissionGate>
            <PermissionGate module={MODULES.GROUPS} action="delete">
              <button
                onClick={() => onDelete(group.id)}
                className="group relative p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-gradient-to-r hover:from-red-500 hover:to-red-600 transition-all duration-200 hover:shadow-md hover:scale-105"
                title="Delete"
              >
                <svg className="w-3.5 h-3.5 transition-transform group-hover:scale-110" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
              </button>
            </PermissionGate>
          </div>
        )
      default:
        return <span className="text-slate-300 text-xs">{'—'}</span>
    }
  }

  if (viewMode === 'grid') {
    return (
      <div className="space-y-4">
        {/* Grid View */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {groups.map((group, index) => (
            <motion.div
              key={group.id}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.05 }}
              className="bg-white rounded-lg shadow-sm border border-slate-300 hover:shadow-md transition-all duration-200"
            >
              <div className="p-4">
                {/* Header */}
                <div className="flex items-start justify-between mb-3">
                  <div>
                    <h3 className="font-medium text-slate-900 text-sm truncate">
                      {group.broker_view_group}
                    </h3>
                  </div>
                  <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
                    group.is_active 
                      ? 'bg-green-100 text-green-800' 
                      : 'bg-red-100 text-red-800'
                  }`}>
                    {group.is_active ? 'Active' : 'Inactive'}
                  </span>
                </div>

                {/* MT5 Group */}
                <div className="mb-3">
                  <span className="inline-flex items-center px-2 py-1 rounded text-xs font-medium ${getGroupTypeColor(group.mt5_group)}">
                    {group.mt5_group}
                  </span>
                </div>

                {/* Description */}
                <div className="mb-3">
                  <p className="text-xs text-slate-600 line-clamp-2">
                    {group.description}
                  </p>
                </div>

                {/* Created Date */}
                <div className="flex items-center space-x-2 mb-4 text-sm text-slate-500">
                  <CalendarIcon className="w-4 h-4" />
                  <span>Created {formatDate(group.created_at)}</span>
                </div>

                {/* Actions */}
                <div className="flex items-center justify-between pt-4 border-t border-slate-300">
                  <div className="flex items-center space-x-1">
                    <PermissionGate module={MODULES.GROUPS} action="edit">
                      <button
                        onClick={() => onEdit(group)}
                        className="group relative p-2.5 text-slate-400 hover:text-white rounded-xl hover:bg-blue-700 transition-all duration-200 hover:shadow-lg hover:scale-105"
                        title="Edit"
                      >
                        <svg className="w-4 h-4 transition-transform group-hover:scale-110" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                        </svg>
                      </button>
                    </PermissionGate>
                    <PermissionGate module={MODULES.GROUPS} action="edit">
                      <button
                        onClick={() => onToggleStatus(group.id)}
                        className={`group relative p-2.5 text-slate-400 hover:text-white rounded-xl transition-all duration-200 hover:shadow-lg hover:scale-105 ${
                          group.is_active 
                            ? 'hover:bg-gradient-to-r hover:from-orange-500 hover:to-orange-600' 
                            : 'hover:bg-gradient-to-r hover:from-green-500 hover:to-green-600'
                        }`}
                        title={group.is_active ? 'Deactivate' : 'Activate'}
                      >
                        <PowerIcon className="w-4 h-4 transition-transform group-hover:scale-110" />
                      </button>
                    </PermissionGate>
                    <PermissionGate module={MODULES.GROUPS} action="delete">
                      <button
                        onClick={() => onDelete(group.id)}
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
              </div>
            </motion.div>
          ))}
        </div>

        {/* Pagination for Grid */}
        {pagination && pagination.total_pages > 1 && (
          <div className="flex items-center justify-between bg-white px-6 py-4 rounded-xl shadow-sm border border-slate-300">
            <div className="text-sm text-slate-700">
              Showing {((currentPage - 1) * pagination.limit) + 1} to {Math.min(currentPage * pagination.limit, pagination.total)} of {pagination.total} results
            </div>
            <div className="flex items-center space-x-2">
              <button
                onClick={() => onPageChange(currentPage - 1)}
                disabled={currentPage <= 1}
                className="p-2 text-slate-400 hover:text-slate-600 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <ChevronLeftIcon className="w-5 h-5" />
              </button>
              
              {[...Array(Math.min(5, pagination.total_pages))].map((_, i) => {
                const pageNum = i + 1
                return (
                  <button
                    key={pageNum}
                    onClick={() => onPageChange(pageNum)}
                    className={`px-3 py-1 rounded-md text-sm ${
                      currentPage === pageNum
                        ? 'bg-purple-600 text-white'
                        : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {pageNum}
                  </button>
                )
              })}
              
              <button
                onClick={() => onPageChange(currentPage + 1)}
                disabled={currentPage >= pagination.total_pages}
                className="p-2 text-slate-400 hover:text-slate-600 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <ChevronRightIcon className="w-5 h-5" />
              </button>
            </div>
          </div>
        )}
      </div>
    )
  }

  // Table View
  return (
    <div className={`backdrop-blur-xl rounded-xl border shadow-lg overflow-hidden transition-colors ${
      false 
        ? 'bg-blue-800/80 border-blue-700/60' 
        : 'bg-white/80 border-white/60'
    }`}>
      {topContent && <div className="p-3 border-b border-slate-300">{topContent}</div>}
      {/* Mobile view */}
      <div className="block lg:hidden">
        <div className="divide-y divide-slate-200">
          {groups.map((group, index) => (
            <motion.div
              key={group.id}
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: index * 0.05 }}
              className="p-4"
            >
              <div className="flex items-start justify-between">
                <div className="flex-1">
                  <div className="mb-2">
                    <h3 className="font-medium text-slate-900 text-sm">{group.broker_view_group}</h3>
                  </div>
                  
                  <div className="space-y-2">
                    <div className="flex items-center space-x-2">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${getGroupTypeColor(group.mt5_group)}">
                        {group.mt5_group}
                      </span>
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                        group.is_active 
                          ? 'bg-green-100 text-green-800' 
                          : 'bg-red-100 text-red-800'
                      }`}>
                        {group.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </div>
                    
                    <p className="text-sm text-slate-600">{group.description}</p>
                    <p className="text-xs text-slate-500">Created {formatDate(group.created_at)}</p>
                  </div>
                </div>
                
                <div className="flex items-center space-x-1 ml-4">
                  <PermissionGate module={MODULES.GROUPS} action="edit">
                    <button
                      onClick={() => onEdit(group)}
                      className="group relative p-2.5 text-slate-400 hover:text-white rounded-xl hover:bg-blue-700 transition-all duration-200 hover:shadow-lg hover:scale-105"
                    >
                      <svg className="w-4 h-4 transition-transform group-hover:scale-110" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                      </svg>
                    </button>
                  </PermissionGate>
                  <PermissionGate module={MODULES.GROUPS} action="edit">
                    <button
                      onClick={() => onToggleStatus(group.id)}
                      className={`group relative p-2.5 text-slate-400 hover:text-white rounded-xl transition-all duration-200 hover:shadow-lg hover:scale-105 ${
                        group.is_active 
                          ? 'hover:bg-gradient-to-r hover:from-orange-500 hover:to-orange-600' 
                          : 'hover:bg-gradient-to-r hover:from-green-500 hover:to-green-600'
                      }`}
                    >
                      <PowerIcon className="w-4 h-4 transition-transform group-hover:scale-110" />
                    </button>
                  </PermissionGate>
                  <PermissionGate module={MODULES.GROUPS} action="delete">
                    <button
                      onClick={() => onDelete(group.id)}
                      className="group relative p-2.5 text-slate-400 hover:text-white rounded-xl hover:bg-gradient-to-r hover:from-red-500 hover:to-red-600 transition-all duration-200 hover:shadow-lg hover:scale-105"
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
      </div>

      {/* Desktop table view */}
      <div className="hidden lg:block bg-white rounded-xl border border-slate-300 shadow-sm overflow-hidden">
        <div className="overflow-auto thin-scrollbar max-h-[calc(100vh-220px)]">
        <table className="w-full min-w-full border-separate border-spacing-0">
          <thead className="sticky top-0 z-10">
            <tr>
              {columns.map((column) => {
                const sortable = Boolean(column.sortField)
                const isSorted = sortable && sortField === column.sortField
                return (
                  <th
                    key={column.key}
                    ref={setHeaderRef(column.key)}
                    onClick={sortable ? () => handleSort(column.sortField as string) : undefined}
                    style={{ ...pinnedCellStyle(column.key), minWidth: column.minWidth }}
                    className={`px-3 py-2 text-left text-[10px] font-semibold text-slate-500 uppercase tracking-wider whitespace-nowrap bg-white border-b border-slate-300 transition-colors ${
                      sortable ? 'cursor-pointer hover:bg-slate-50' : ''
                    } ${pinnedHeadClass(column.key)} ${column.key === 'actions' ? pinnedColumnClasses.actionsHeadPlain : ''}`}
                    title={sortable ? 'Click to sort' : undefined}
                  >
                    <div className="flex items-center space-x-1">
                      <span>{column.label}</span>
                      {isSorted && <span className="text-slate-600">{sortOrder === 'ASC' ? '↑' : '↓'}</span>}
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
            {sortedGroups.map((group, index) => (
              <motion.tr
                key={group.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: index * 0.02 }}
                className="group/row hover:bg-slate-50 transition-colors duration-150"
              >
                {columns.map((column) => {
                  return (
                    <td
                      key={column.key}
                      style={pinnedCellStyle(column.key)}
                      className={`px-3 py-2 whitespace-nowrap border-b border-slate-200 group-hover/row:bg-slate-50 ${pinnedBodyClass(column.key)} ${column.key === 'actions' ? pinnedColumnClasses.actionsBodyPlain : ''} ${
                        ''
                      }`}
                    >
                      {renderCell(column, group)}
                    </td>
                  )
                })}
              </motion.tr>
            ))}
          </tbody>
        </table>
        </div>
      </div>
    </div>
  )
}

export default GroupTable

