import { AuditLog } from '../types'

/** One field of an audit entry, with its old and new value side by side. */
export interface AuditFieldChange {
  key: string
  label: string
  oldValue?: unknown
  newValue?: unknown
  /** true when the value differs (or only exists on one side). */
  changed: boolean
}

export interface AuditLogSummary {
  /** Plain-English sentence describing what happened. */
  headline: string
  /** Secondary facts: who did it, deal id, comment, etc. */
  meta: string[]
  /** Field-level diff, changed fields first. */
  fields: AuditFieldChange[]
}

const SKIP_IN_DIFF = new Set(['operation', 'comment', 'deal_id', 'amount', 'currency'])
// Sign-in / sign-out entries only carry identity fields, which the headline and actor already show.
const SKIP_FOR_AUTH = new Set(['broker_id', 'username', 'success', 'method', 'user_id', 'email'])
const isAuthAction = (action?: string) => /LOGIN|LOGOUT|SIGN_IN|SIGN_OUT|SIGNIN|SIGNOUT/i.test(action || '')

/** snake_case / camelCase -> "Sentence case" */
export const humanizeKey = (key: string): string =>
  key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()
    .toLowerCase()
    .replace(/^\w/, (c) => c.toUpperCase())
    .replace(/\bid\b/gi, 'ID')
    .replace(/\bmt5\b/gi, 'MT5')
    .replace(/\bip\b/gi, 'IP')

const isNumeric = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/** Format a raw audit value for display. */
export const formatAuditValue = (v: unknown): string => {
  if (v === null || v === undefined || v === '') return '—'
  if (typeof v === 'boolean') return v ? 'Yes' : 'No'
  if (isNumeric(v)) {
    const digits = Number.isInteger(v) ? 0 : 2
    return v.toLocaleString('en-IN', { minimumFractionDigits: digits, maximumFractionDigits: 2 })
  }
  if (typeof v === 'string') return v
  if (Array.isArray(v)) return v.map(formatAuditValue).join(', ')
  try {
    return JSON.stringify(v)
  } catch {
    return String(v)
  }
}

const formatMoney = (amount: unknown, currency?: unknown): string => {
  const n = typeof amount === 'number' ? amount : Number(amount)
  if (!Number.isFinite(n)) return formatAuditValue(amount)
  const formatted = Math.abs(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return currency ? `${formatted} ${String(currency)}` : formatted
}

const sameValue = (a: unknown, b: unknown): boolean => {
  if (a === b) return true
  if (isNumeric(a) && isNumeric(b)) return Math.abs(a - b) < 1e-9
  try {
    return JSON.stringify(a) === JSON.stringify(b)
  } catch {
    return false
  }
}

/** Actor shown in the meta line. Prefers the broker fields when present. */
export const describeActor = (log: AuditLog): string => {
  if (log.broker_username) {
    return log.broker_id ? `Broker ${log.broker_username} (#${log.broker_id})` : `Broker ${log.broker_username}`
  }
  // Sign-in entries name the broker inside new_values instead of the top-level fields.
  const nvUser = log.new_values?.username
  const nvBrokerId = log.new_values?.broker_id ?? log.broker_id
  if (nvUser && (nvBrokerId || isAuthAction(log.action))) {
    return nvBrokerId ? `Broker ${String(nvUser)} (#${nvBrokerId})` : `Broker ${String(nvUser)}`
  }
  const raw = (log.username || '').trim()
  if (!raw || raw.toLowerCase() === 'system') {
    if (log.broker_id) return `Broker #${log.broker_id}`
    return log.user_id ? `User #${log.user_id}` : 'System'
  }
  const m = raw.match(/^(broker|admin|user):(.+)$/i)
  if (m) {
    const kind = m[1].charAt(0).toUpperCase() + m[1].slice(1).toLowerCase()
    const id = kind === 'Broker' ? log.broker_id : log.user_id
    return id ? `${kind} ${m[2]} (#${id})` : `${kind} ${m[2]}`
  }
  return raw
}

/** Build the headline sentence for a known action, or a readable fallback. */
const buildHeadline = (log: AuditLog): string => {
  const action = (log.action || '').toUpperCase()
  const nv = log.new_values ?? {}
  const client = log.client_login ? `client ${log.client_login}` : 'client'
  const target = log.record_id && !log.client_login && log.table_name ? `${log.table_name} #${log.record_id}` : client

  switch (action) {
    case 'CLIENT_CREDIT_IN':
      return `Credit in of ${formatMoney(nv.amount, nv.currency)} to ${client}`
    case 'CLIENT_CREDIT_OUT':
      return `Credit out of ${formatMoney(nv.amount, nv.currency)} from ${client}`
    case 'CLIENT_BALANCE_IN':
    case 'CLIENT_DEPOSIT':
      return `Deposit of ${formatMoney(nv.amount, nv.currency)} to ${client}`
    case 'CLIENT_BALANCE_OUT':
    case 'CLIENT_WITHDRAWAL':
      return `Withdrawal of ${formatMoney(nv.amount, nv.currency)} from ${client}`
    case 'CLIENT_TRADING_ENABLED':
      return `Trading enabled for ${client}`
    case 'CLIENT_TRADING_DISABLED':
      return `Trading disabled for ${client}`
    case 'CLIENT_ACCOUNT_ENABLED':
      return `Account enabled for ${client}`
    case 'CLIENT_ACCOUNT_DISABLED':
      return `Account disabled for ${client}`
    case 'CLIENT_PASSWORD_CHANGED':
    case 'CLIENT_PASSWORD_RESET':
      return `Password reset for ${client}`
    case 'CLIENT_LEVERAGE_CHANGED':
      return `Leverage changed for ${client}`
    case 'CLIENT_GROUP_CHANGED':
      return `Group changed for ${client}`
    case 'LOGIN':
    case 'BROKER_LOGIN':
    case 'ADMIN_LOGIN':
    case 'USER_LOGIN':
      if (nv.success === false) return nv.method ? `Failed sign-in via ${String(nv.method)}` : 'Failed sign-in'
      return nv.method ? `Signed in via ${String(nv.method)}` : 'Signed in'
    case 'LOGOUT':
    case 'BROKER_LOGOUT':
    case 'ADMIN_LOGOUT':
    case 'USER_LOGOUT':
      return 'Signed out'
    case 'LOGIN_FAILED':
      return 'Failed sign-in attempt'
    default: {
      const words = humanizeKey(action.toLowerCase())
      if (!words) return 'Activity'
      // "Client trading enabled" -> keep, and point at the target when we know it
      return log.client_login || (log.record_id && log.table_name) ? `${words} (${target})` : words
    }
  }
}

/** Secondary facts shown under the headline. */
const buildMeta = (log: AuditLog): string[] => {
  const nv = log.new_values ?? {}
  const meta: string[] = [`By ${describeActor(log)}`]
  if (nv.deal_id !== undefined && nv.deal_id !== null) meta.push(`Deal #${nv.deal_id}`)
  if (nv.comment) meta.push(`"${String(nv.comment)}"`)
  if (log.category) meta.push(humanizeKey(String(log.category)))
  return meta
}

/** Field-by-field diff of old vs new values, changed fields first. */
export const diffAuditValues = (
  oldValues?: Record<string, any>,
  newValues?: Record<string, any>,
  action?: string
): AuditFieldChange[] => {
  const o = oldValues ?? {}
  const n = newValues ?? {}
  const auth = isAuthAction(action)
  const keys = Array.from(new Set([...Object.keys(n), ...Object.keys(o)])).filter(
    (k) => !SKIP_IN_DIFF.has(k) && !(auth && SKIP_FOR_AUTH.has(k))
  )
  const rows = keys.map<AuditFieldChange>((key) => {
    const hasOld = key in o
    const hasNew = key in n
    const changed = !(hasOld && hasNew) || !sameValue(o[key], n[key])
    return { key, label: humanizeKey(key), oldValue: hasOld ? o[key] : undefined, newValue: hasNew ? n[key] : undefined, changed }
  })
  return [...rows.filter((r) => r.changed), ...rows.filter((r) => !r.changed)]
}

export const summarizeAuditLog = (log: AuditLog): AuditLogSummary => ({
  headline: buildHeadline(log),
  meta: buildMeta(log),
  fields: diffAuditValues(log.old_values, log.new_values, log.action),
})

/** Compact one-line text of a values object, used for tooltips and the raw columns. */
export const formatAuditValues = (values?: Record<string, any>): string => {
  if (!values) return 'N/A'
  return Object.entries(values)
    .map(([key, value]) => `${key}: ${JSON.stringify(value)}`)
    .join(', ')
}
