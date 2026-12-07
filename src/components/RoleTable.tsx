import React, { useState, useMemo } from 'react'
import Loader from './ui/Loader'
import { UserGroupIcon, ShieldCheckIcon, ChartBarIcon, UserCircleIcon, EyeIcon, WrenchScrewdriverIcon } from '@heroicons/react/24/outline'
import { Role } from '../types'
import { PermissionGate } from './PermissionGate'
import { MODULES } from '../utils/permissions'
import { usePermissions } from '../contexts/PermissionContext'
import type { ColumnOption } from '../hooks/useColumnSettings'
import { usePinnedColumnOffsets, pinnedColumnClasses } from '../hooks/usePinnedColumnOffsets'

// ---------------------------------------------------------------------------
// Column definitions (fields of the Role type returned by the roles API)
// ---------------------------------------------------------------------------

export const ROLE_ACTIONS_COLUMN_KEY = 'actions'

export interface RoleColumnDef extends ColumnOption {
  /** Field used for the table's internal client-side sort. Omit for non-sortable columns. */
  sortField?: string
  minWidth?: number
}

export const ROLE_COLUMNS: RoleColumnDef[] = [
  { key: 'name', label: 'Role', defaultVisible: true, sortField: 'name', minWidth: 160 },
  { key: 'description', label: 'Description', defaultVisible: true, sortField: 'description', minWidth: 200 },
  { key: 'permissions', label: 'Permissions', defaultVisible: true, sortField: 'permissions', minWidth: 130 },
  { key: 'status', label: 'Status', defaultVisible: true },
  { key: 'id', label: 'ID', defaultVisible: false },
  { key: 'user_count', label: 'Users', defaultVisible: false, sortField: 'user_count' },
  { key: 'created_at', label: 'Created', defaultVisible: false, sortField: 'created_at', minWidth: 120 },
  { key: 'updated_at', label: 'Updated', defaultVisible: false, sortField: 'updated_at', minWidth: 120 },
  { key: ROLE_ACTIONS_COLUMN_KEY, label: 'Actions', defaultVisible: true, locked: true },
]

const columnByKey = new Map(ROLE_COLUMNS.map((c) => [c.key, c]))
const DEFAULT_VISIBLE = ROLE_COLUMNS.filter((c) => c.defaultVisible !== false).map((c) => c.key)
const DEFAULT_PINNED = ROLE_COLUMNS.filter((c) => c.defaultPinned).map((c) => c.key)

const formatDate = (v?: string | null) => {
  if (!v) return null
  const d = new Date(v.includes('T') ? v : v.replace(' ', 'T'))
  if (Number.isNaN(d.getTime())) return v
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

const Muted: React.FC<{ children?: React.ReactNode }> = ({ children }) => (
  <span className="text-slate-300 text-xs">{children ?? '—'}</span>
)

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

interface RoleTableProps {
  roles: Role[]
  isLoading: boolean
  onEdit: (role: Role) => void
  onDelete: (id: number) => void
  topContent?: React.ReactNode
  /** Visible column keys in display order. Defaults to the built-in default set. */
  visibleColumns?: string[]
  /** Keys of visible columns pinned (sticky) to the left. */
  pinnedColumns?: string[]
}

const RoleTable: React.FC<RoleTableProps> = ({
  roles,
  isLoading,
  onEdit,
  onDelete,
  topContent,
  visibleColumns = DEFAULT_VISIBLE,
  pinnedColumns = DEFAULT_PINNED,
}) => {
  const { canEdit, canDelete } = usePermissions()
  const showActions = canEdit(MODULES.ROLES) || canDelete(MODULES.ROLES)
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

  const sortedRoles = useMemo(() => {
    if (!sortField) return roles

    return [...roles].sort((a, b) => {
      let aValue: any = a[sortField as keyof Role]
      let bValue: any = b[sortField as keyof Role]

      // Special handling for permissions count
      if (sortField === 'permissions') {
        aValue = a.permissions?.length || 0
        bValue = b.permissions?.length || 0
      }
      if (sortField === 'user_count') {
        aValue = a.user_count ?? 0
        bValue = b.user_count ?? 0
      }

      if (aValue < bValue) return sortOrder === 'ASC' ? -1 : 1
      if (aValue > bValue) return sortOrder === 'ASC' ? 1 : -1
      return 0
    })
  }, [roles, sortField, sortOrder])

  const columns = useMemo(
    () =>
      visibleColumns
        .map((k) => columnByKey.get(k))
        .filter((c): c is RoleColumnDef => Boolean(c))
        .filter((c) => c.key !== ROLE_ACTIONS_COLUMN_KEY || showActions),
    [visibleColumns, showActions]
  )
  const pinnedSet = useMemo(() => new Set(pinnedColumns), [pinnedColumns])
  const pinnedInOrder = useMemo(() => columns.filter((c) => pinnedSet.has(c.key) && !c.locked).map((c) => c.key), [columns, pinnedSet])
  const lastPinnedKey = pinnedInOrder[pinnedInOrder.length - 1]

  // Sticky-left offsets for pinned columns, measured from rendered header widths.
  const { offsets: stickyLeft, setHeaderRef } = usePinnedColumnOffsets(pinnedInOrder, [visibleColumns.join('|'), roles])

  const pinnedCellStyle = (key: string): React.CSSProperties | undefined =>
    pinnedSet.has(key) ? { left: stickyLeft[key] ?? 0 } : undefined
  const pinnedHeadClass = (key: string) => (pinnedSet.has(key) ? pinnedColumnClasses.head(key === lastPinnedKey) : '')
  const pinnedBodyClass = (key: string) => (pinnedSet.has(key) ? pinnedColumnClasses.body(key === lastPinnedKey) : '')

  const getRoleIcon = (roleName: string) => {
    const name = roleName.toLowerCase()
    let Icon = UserCircleIcon
    if (name.includes('admin')) Icon = ShieldCheckIcon
    else if (name.includes('analyst')) Icon = ChartBarIcon
    else if (name.includes('broker')) Icon = UserGroupIcon
    else if (name.includes('viewer')) Icon = EyeIcon
    else if (name.includes('moderator')) Icon = WrenchScrewdriverIcon
    return (
      <div className="w-8 h-8 bg-blue-50 rounded-lg flex items-center justify-center border border-slate-200">
        <Icon className="w-4 h-4 text-blue-600" />
      </div>
    )
  }

  const renderCell = (column: RoleColumnDef, role: Role): React.ReactNode => {
    switch (column.key) {
      case 'name':
        return (
          <div className="flex items-center justify-center space-x-3">
            {getRoleIcon(role.name)}
            <div>
              <p className="text-sm font-medium text-slate-900">{role.name}</p>
            </div>
          </div>
        )
      case 'description':
        return <p className="text-sm text-slate-700">{role.description || 'No description provided'}</p>
      case 'permissions':
        return (
          <span className="px-2.5 py-1 bg-blue-50 text-blue-700 rounded-full text-xs font-medium">
            {role.permissions?.length || 0} permissions
          </span>
        )
      case 'status':
        return (
          <span className="px-2.5 py-1 bg-blue-50 text-blue-700 rounded-full text-xs font-medium border border-slate-200">
            Active
          </span>
        )
      case 'id':
        return <span className="text-xs font-mono text-slate-700">{role.id}</span>
      case 'user_count':
        return role.user_count === undefined || role.user_count === null ? (
          <Muted />
        ) : (
          <span className="text-xs font-semibold text-slate-600">{role.user_count}</span>
        )
      case 'created_at': {
        const v = formatDate(role.created_at)
        return v ? <span className="text-xs text-slate-600 font-medium">{v}</span> : <Muted />
      }
      case 'updated_at': {
        const v = formatDate(role.updated_at)
        return v ? <span className="text-xs text-slate-600 font-medium">{v}</span> : <Muted />
      }
      case ROLE_ACTIONS_COLUMN_KEY:
        return (
          <div className="flex items-center justify-center gap-1">
            <PermissionGate module={MODULES.ROLES} action="edit">
              <button
                onClick={() => onEdit(role)}
                className="group/btn relative p-1.5 text-blue-600 hover:text-white rounded-lg bg-blue-50 hover:bg-blue-700 transition-all duration-200 hover:shadow-md hover:shadow-blue-500/50 hover:scale-110"
                title="Edit role"
              >
                <svg className="w-3.5 h-3.5 transition-transform group-hover/btn:scale-110" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                </svg>
              </button>
            </PermissionGate>
            <PermissionGate module={MODULES.ROLES} action="delete">
              <button
                onClick={() => onDelete(role.id)}
                className="group/btn relative p-1.5 text-red-500 hover:text-white rounded-lg bg-blue-50 hover:bg-gradient-to-r hover:from-red-500 hover:to-red-600 transition-all duration-200 hover:shadow-md hover:shadow-red-500/50 hover:scale-110"
                title="Delete role"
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
      <div className={`rounded-xl shadow-sm overflow-hidden ${
        'bg-white'
      }`}>
        {topContent && <div className="p-3 border-b border-slate-300">{topContent}</div>}
        <Loader label="Loading roles..." />
      </div>
    )
  }

  if (roles.length === 0) {
    return (
      <div className={`rounded-xl shadow-sm overflow-hidden ${
        'bg-white'
      }`}>
        {topContent && <div className="p-3 border-b border-slate-300">{topContent}</div>}
        <div className="p-16 text-center">
          <div className={`w-20 h-20 rounded-2xl flex items-center justify-center mx-auto mb-6 ${
            'bg-blue-50'
          }`}>
            <UserGroupIcon className="w-10 h-10 text-blue-400" />
          </div>
          <h3 className="text-lg font-bold mb-2 text-slate-900">No roles found</h3>
          <p className="font-medium text-slate-600">Get started by creating your first role.</p>
        </div>
      </div>
    )
  }

  return (
    <div className="bg-white rounded-xl border border-slate-300 shadow-sm overflow-hidden">
      {topContent && <div className="p-3 border-b border-slate-300">{topContent}</div>}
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
                    className={`px-4 py-2.5 text-center text-xs font-bold uppercase tracking-wider text-white whitespace-nowrap bg-blue-600 border-b border-blue-700 transition-colors ${
                      sortable ? 'cursor-pointer hover:bg-blue-700' : ''
                    } ${pinnedHeadClass(column.key)} ${column.key === 'actions' ? pinnedColumnClasses.actionsHeadPlain : ''}`}
                    title={sortable ? 'Click to sort' : undefined}
                  >
                    <div className="flex items-center justify-center space-x-1">
                      <span>{column.label}</span>
                      {isSorted && <span className="text-white">{sortOrder === 'ASC' ? '↑' : '↓'}</span>}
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
            {sortedRoles.map((role) => (
              <tr key={role.id} className="group/row transition-colors duration-150 hover:bg-slate-50">
                {columns.map((column) => {
                  return (
                    <td
                      key={column.key}
                      style={pinnedCellStyle(column.key)}
                      className={`px-4 py-3 text-center whitespace-nowrap border-b border-slate-200 group-hover/row:bg-slate-50 ${pinnedBodyClass(column.key)} ${column.key === 'actions' ? pinnedColumnClasses.actionsBodyPlain : ''} ${
                        ''
                      }`}
                    >
                      {renderCell(column, role)}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export default RoleTable
