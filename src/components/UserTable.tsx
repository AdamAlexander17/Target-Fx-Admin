import React, { useMemo } from 'react'
import Loader from './ui/Loader'
import {
  UserGroupIcon
} from '@heroicons/react/24/outline'
import { User, PaginationInfo } from '../services/userService'
import { PermissionGate } from './PermissionGate'
import { MODULES } from '../utils/permissions'
import { usePermissions } from '../contexts/PermissionContext'
import type { ColumnOption } from '../hooks/useColumnSettings'
import { usePinnedColumnOffsets, pinnedColumnClasses } from '../hooks/usePinnedColumnOffsets'

// ---------------------------------------------------------------------------
// Column definitions (fields of the User type returned by the users API)
// ---------------------------------------------------------------------------

export const USER_ACTIONS_COLUMN_KEY = 'actions'

export interface UserColumnDef extends ColumnOption {
  /** Field passed to onSort. Omit for non-sortable columns. */
  sortField?: string
  minWidth?: number
}

export const USER_COLUMNS: UserColumnDef[] = [
  { key: 'username', label: 'User', defaultVisible: true, sortField: 'username', minWidth: 140 },
  { key: 'email', label: 'Email', defaultVisible: true, sortField: 'email', minWidth: 180 },
  { key: 'roles', label: 'Roles', defaultVisible: true, minWidth: 200 },
  { key: 'is_active', label: 'Status', defaultVisible: true, sortField: 'is_active' },
  { key: 'created_at', label: 'Created', defaultVisible: true, sortField: 'created_at', minWidth: 120 },
  { key: 'id', label: 'ID', defaultVisible: false },
  { key: 'updated_at', label: 'Updated', defaultVisible: false, sortField: 'updated_at', minWidth: 120 },
  { key: 'permissions', label: 'Direct Permissions', defaultVisible: false, minWidth: 130 },
  { key: 'two_factor_enabled', label: '2FA Enabled', defaultVisible: false },
  { key: 'force_two_factor', label: 'Force 2FA', defaultVisible: false },
  { key: 'two_factor_verified_at', label: '2FA Verified At', defaultVisible: false, minWidth: 150 },
  { key: 'failed_login_attempts', label: 'Failed Logins', defaultVisible: false },
  { key: 'last_failed_login', label: 'Last Failed Login', defaultVisible: false, minWidth: 150 },
  { key: 'locked_until', label: 'Locked Until', defaultVisible: false, minWidth: 150 },
  { key: USER_ACTIONS_COLUMN_KEY, label: 'Actions', defaultVisible: true, locked: true },
]

const columnByKey = new Map(USER_COLUMNS.map((c) => [c.key, c]))
const DEFAULT_VISIBLE = USER_COLUMNS.filter((c) => c.defaultVisible !== false).map((c) => c.key)
const DEFAULT_PINNED = USER_COLUMNS.filter((c) => c.defaultPinned).map((c) => c.key)

// ---------------------------------------------------------------------------
// Formatting helpers
// ---------------------------------------------------------------------------

// Format date
const formatDate = (dateString: string) => {
  return new Date(dateString).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  })
}

const formatDateTime = (v?: string | null) => {
  if (!v) return null
  const d = new Date(v.includes('T') ? v : v.replace(' ', 'T'))
  if (Number.isNaN(d.getTime())) return v
  return d.toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

const Muted: React.FC<{ children?: React.ReactNode }> = ({ children }) => (
  <span className="text-slate-300 text-xs">{children ?? '—'}</span>
)

const YesNo: React.FC<{ value?: boolean | null }> = ({ value }) => (
  <span
    className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
      value ? 'bg-emerald-50 text-emerald-700 border-emerald-100' : 'bg-slate-50 text-slate-500 border-slate-200'
    }`}
  >
    {value ? 'Yes' : 'No'}
  </span>
)

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

interface UserTableProps {
  users: User[]
  isLoading: boolean
  topContent?: React.ReactNode
  onEdit: (user: User) => void
  onDelete: (id: number) => void
  onToggleStatus: (id: number) => void
  onSort?: (field: string) => void
  currentSort?: { field: string; order: 'ASC' | 'DESC' }
  pagination?: PaginationInfo
  currentPage: number
  onPageChange: (page: number) => void
  false?: boolean
  /** Visible column keys in display order. Defaults to the built-in default set. */
  visibleColumns?: string[]
  /** Keys of visible columns pinned (sticky) to the left. */
  pinnedColumns?: string[]
}

const UserTable: React.FC<UserTableProps> = ({
  users,
  isLoading,
  topContent,
  onEdit,
  onDelete,
  onToggleStatus,
  onSort,
  currentSort,
  visibleColumns = DEFAULT_VISIBLE,
  pinnedColumns = DEFAULT_PINNED,
}) => {
  const { canEdit, canDelete } = usePermissions()
  const showActions = canEdit(MODULES.USERS) || canDelete(MODULES.USERS)

  const columns = useMemo(
    () =>
      visibleColumns
        .map((k) => columnByKey.get(k))
        .filter((c): c is UserColumnDef => Boolean(c))
        .filter((c) => c.key !== USER_ACTIONS_COLUMN_KEY || showActions),
    [visibleColumns, showActions]
  )
  const pinnedSet = useMemo(() => new Set(pinnedColumns), [pinnedColumns])
  const pinnedInOrder = useMemo(() => columns.filter((c) => pinnedSet.has(c.key) && !c.locked).map((c) => c.key), [columns, pinnedSet])
  const lastPinnedKey = pinnedInOrder[pinnedInOrder.length - 1]

  // Sticky-left offsets for pinned columns, measured from rendered header widths.
  const { offsets: stickyLeft, setHeaderRef } = usePinnedColumnOffsets(pinnedInOrder, [visibleColumns.join('|'), users])

  const pinnedCellStyle = (key: string): React.CSSProperties | undefined =>
    pinnedSet.has(key) ? { left: stickyLeft[key] ?? 0 } : undefined
  const pinnedHeadClass = (key: string) => (pinnedSet.has(key) ? pinnedColumnClasses.head(key === lastPinnedKey) : '')
  const pinnedBodyClass = (key: string) => (pinnedSet.has(key) ? pinnedColumnClasses.body(key === lastPinnedKey) : '')

  const renderCell = (column: UserColumnDef, user: User): React.ReactNode => {
    switch (column.key) {
      case 'username':
        return (
          <div className="flex flex-col items-center">
            <div className="text-sm font-medium text-slate-900">{user.username}</div>
            <div className="text-xs text-slate-500">@{user.username.toLowerCase().replace(/\s+/g, '')}</div>
          </div>
        )
      case 'email':
        return <div className="text-xs font-medium text-slate-700">{user.email}</div>
      case 'roles':
        return (
          <div className="flex items-center gap-1 flex-nowrap whitespace-nowrap justify-center">
            {user.roles.slice(0, 2).map((role) => (
              <span
                key={role.id}
                className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold ${
                  role.name.toLowerCase() === 'admin'
                    ? 'bg-blue-700 text-white'
                    : role.name.toLowerCase() === 'editor'
                    ? 'bg-amber-100 text-amber-800'
                    : role.name.toLowerCase() === 'viewer'
                    ? 'bg-slate-100 text-slate-700'
                    : 'bg-blue-50 text-blue-700'
                }`}
              >
                {role.name}
              </span>
            ))}
            {user.roles.length > 2 && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold bg-gradient-to-r from-orange-100 to-orange-200 text-orange-700 shadow-sm">
                +{user.roles.length - 2}
              </span>
            )}
          </div>
        )
      case 'is_active':
        return (
          <PermissionGate
            module={MODULES.USERS}
            action="edit"
            fallback={
              <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                user.is_active
                  ? 'bg-yellow-100 text-yellow-800'
                  : 'bg-red-100 text-red-800'
              }`}>
                {user.is_active ? 'Active' : 'Inactive'}
              </span>
            }
          >
            <label className="relative inline-flex items-center cursor-pointer group/toggle">
              <input
                type="checkbox"
                className="sr-only peer"
                checked={user.is_active}
                onChange={() => onToggleStatus(user.id)}
              />
              <div className="w-9 h-5 bg-blue-200 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-blue-300/50 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all after:shadow-sm peer-checked:bg-gradient-to-r peer-checked:from-blue-600 peer-checked:to-blue-700"></div>
            </label>
          </PermissionGate>
        )
      case 'created_at':
        return (
          <div className="flex items-center justify-center gap-1">
            <svg className="w-3 h-3 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
            <span className="text-xs text-slate-600 font-medium">{formatDate(user.created_at)}</span>
          </div>
        )
      case 'id':
        return <span className="text-xs font-mono text-slate-700">{user.id}</span>
      case 'updated_at':
        return <span className="text-xs text-slate-600 font-medium">{formatDate(user.updated_at)}</span>
      case 'permissions':
        return (
          <span className="px-2.5 py-1 bg-blue-50 text-blue-700 rounded-full text-xs font-medium">
            {user.permissions?.length ?? 0}
          </span>
        )
      case 'two_factor_enabled':
        return <YesNo value={user.two_factor_enabled} />
      case 'force_two_factor':
        return <YesNo value={user.force_two_factor} />
      case 'two_factor_verified_at': {
        const v = formatDateTime(user.two_factor_verified_at)
        return v ? <span className="text-xs text-slate-600">{v}</span> : <Muted />
      }
      case 'failed_login_attempts':
        return (
          <span className={`text-xs font-semibold ${user.failed_login_attempts > 0 ? 'text-amber-700' : 'text-slate-600'}`}>
            {user.failed_login_attempts ?? 0}
          </span>
        )
      case 'last_failed_login': {
        const v = formatDateTime(user.last_failed_login)
        return v ? <span className="text-xs text-slate-600">{v}</span> : <Muted />
      }
      case 'locked_until': {
        const v = formatDateTime(user.locked_until)
        if (!v) return <Muted />
        const locked = new Date(user.locked_until as string).getTime() > Date.now()
        return <span className={`text-xs font-medium ${locked ? 'text-red-600' : 'text-slate-600'}`}>{v}</span>
      }
      case USER_ACTIONS_COLUMN_KEY:
        return (
          <div className="flex items-center justify-center gap-1">
            <PermissionGate module={MODULES.USERS} action="edit">
              <button
                onClick={() => onEdit(user)}
                className="group/btn relative p-1.5 text-blue-600 hover:text-white rounded-lg bg-blue-50 hover:bg-blue-700 transition-all duration-200 hover:shadow-md hover:shadow-blue-500/50 hover:scale-110"
                title="Edit user"
              >
                <svg className="w-3.5 h-3.5 transition-transform group-hover/btn:scale-110" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                </svg>
              </button>
            </PermissionGate>
            <PermissionGate module={MODULES.USERS} action="delete">
              <button
                onClick={() => onDelete(user.id)}
                className="group/btn relative p-1.5 text-red-500 hover:text-white rounded-lg bg-blue-50 hover:bg-gradient-to-r hover:from-red-500 hover:to-red-600 transition-all duration-200 hover:shadow-md hover:shadow-red-500/50 hover:scale-110"
                title="Delete user"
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
        {topContent && (
          <div className="p-3 border-b border-slate-300">
            {topContent}
          </div>
        )}
        <Loader label="Loading users..." />
      </div>
    )
  }

  if (users.length === 0) {
    return (
      <div className="bg-white rounded-xl border border-slate-300 shadow-sm overflow-hidden">
        {topContent && (
          <div className="p-3 border-b border-slate-300">
            {topContent}
          </div>
        )}
        <div className="p-16 text-center">
          <div className={`w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-4 border ${
            false
              ? 'bg-blue-7900/30 to-purple-900/30 border-slate-300'
              : 'bg-blue-750 to-purple-50 border-slate-300'
          }`}>
            <UserGroupIcon className="w-8 h-8 text-slate-400" />
          </div>
          <h3 className="text-base font-bold mb-2 text-slate-900">No users found</h3>
          <p className="text-sm font-medium text-slate-500">Get started by creating your first user or adjust your filters.</p>
        </div>
      </div>
    )
  }

  return (
    <>
      {/* Compact Table with Glass Effect */}
      <div className="bg-white rounded-xl border border-slate-300 shadow-sm overflow-hidden">
        {topContent && (
          <div className="p-3 border-b border-slate-300 bg-white/60">
            {topContent}
          </div>
        )}
        <div className="overflow-auto thin-scrollbar max-h-[calc(100vh-220px)]">
        <table className="w-full min-w-full border-separate border-spacing-0">
          <thead className="sticky top-0 z-10">
            <tr>
              {columns.map((column) => {
                const sortable = Boolean(onSort && column.sortField)
                const isSorted = sortable && currentSort?.field === column.sortField
                return (
                  <th
                    key={column.key}
                    ref={setHeaderRef(column.key)}
                    onClick={sortable ? () => onSort?.(column.sortField as string) : undefined}
                    style={{ ...pinnedCellStyle(column.key), minWidth: column.minWidth }}
                    className={`px-4 py-2.5 text-center text-xs font-bold uppercase tracking-wider text-white whitespace-nowrap bg-blue-600 border-b border-blue-700 transition-colors ${
                      sortable ? 'cursor-pointer hover:bg-blue-700' : ''
                    } ${pinnedHeadClass(column.key)} ${column.key === 'actions' ? pinnedColumnClasses.actionsHeadPlain : ''}`}
                    title={sortable ? 'Click to sort' : ''}
                  >
                    <div className="flex items-center justify-center gap-1">
                      <span>{column.label}</span>
                      {isSorted && (
                        <span className="text-xs text-white">{currentSort?.order === 'ASC' ? '↑' : '↓'}</span>
                      )}
                    </div>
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
            {users.map((user) => (
              <tr key={user.id} className="group/row hover:bg-slate-50 transition-colors duration-150">
                {columns.map((column) => {
                  return (
                    <td
                      key={column.key}
                      style={pinnedCellStyle(column.key)}
                      className={`px-3 py-2 whitespace-nowrap text-center border-b border-slate-200 group-hover/row:bg-slate-50 ${pinnedBodyClass(column.key)} ${column.key === 'actions' ? pinnedColumnClasses.actionsBodyPlain : ''} ${
                        ''
                      }`}
                    >
                      {renderCell(column, user)}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </div>

    </>
  )
}

export default UserTable
