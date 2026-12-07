import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from 'react-query'
import { motion, AnimatePresence } from 'framer-motion'
import {
  MagnifyingGlassIcon,
  ChevronUpDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronDownIcon,
  BanknotesIcon,
  ScaleIcon,
  ChartBarIcon,
  XMarkIcon,
  ArrowTrendingUpIcon,
  ArrowTrendingDownIcon,
} from '@heroicons/react/24/outline'
import toast from 'react-hot-toast'
import ColumnManager from '../ColumnManager'
import { useColumnSettings, type ColumnOption } from '../../hooks/useColumnSettings'
import { usePinnedColumnOffsets } from '../../hooks/usePinnedColumnOffsets'
import {
  exchangeService,
  ExchangePagination,
  ExchangeReportRow,
  ExchangeReportTotals,
} from '../../services/exchangeService'

export const formatNumber = (val: number, decimals = 2) =>
  new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(val ?? 0)

// Color class for signed numeric values.
const signColor = (val: number, opts: { colorZero?: boolean } = {}) => {
  if (val > 0) return 'text-emerald-600'
  if (val < 0) return 'text-red-600'
  return opts.colorZero ? 'text-slate-400' : 'text-slate-700'
}

const SignedValue: React.FC<{
  value: number
  decimals?: number
  bold?: boolean
  showSign?: boolean
}> = ({ value, decimals = 2, bold, showSign }) => (
  <span className={`${signColor(value)} ${bold ? 'font-semibold' : 'font-medium'}`}>
    {showSign && value > 0 ? '+' : ''}
    {formatNumber(value, decimals)}
  </span>
)

const rowTotals = (row: ExchangeReportRow) =>
  row.Exchanges.reduce(
    (acc, e) => ({
      commission: acc.commission + e.Commission,
      lots: acc.lots + e.Lots,
      volume: acc.volume + e.Volume,
    }),
    { commission: 0, lots: 0, volume: 0 }
  )

type SortKey =
  | 'login'
  | 'name'
  | 'agentCommission'
  | 'commission'
  | 'lots'
  | 'volume'

// ─── Table columns ──────────────────────────────────────────────────
// Fixed columns plus one managed "group" column per exchange code returned by
// the API. A group renders three sub-columns (Commission / Lots / Volume).
const EXCHANGE_GROUP_PREFIX = 'exchange:'
const EXCHANGE_SUB_COLUMNS = ['commission', 'lots', 'volume'] as const
type ExchangeSubColumn = (typeof EXCHANGE_SUB_COLUMNS)[number]

export interface ExchangeColumnDef extends ColumnOption {
  sortKey?: SortKey
  /** Exchange code for group columns. */
  exchangeCode?: string
}

export const EXCHANGE_FIXED_COLUMNS: ExchangeColumnDef[] = [
  { key: 'login', label: 'Login', defaultVisible: true, sortKey: 'login' },
  { key: 'name', label: 'Name', defaultVisible: true, sortKey: 'name' },
  { key: 'agentCommission', label: 'Agent Commission', defaultVisible: true, sortKey: 'agentCommission' },
]

export const buildExchangeColumns = (exchangeCodes: string[]): ExchangeColumnDef[] => [
  ...EXCHANGE_FIXED_COLUMNS,
  ...exchangeCodes.map((code) => ({
    key: `${EXCHANGE_GROUP_PREFIX}${code}`,
    label: `${code} (Commission / Lots / Volume)`,
    defaultVisible: true,
    exchangeCode: code,
  })),
]

interface ExchangeReportViewProps {
  brokerId: number | null
  weekId: number | null
  isLoading: boolean
  isFetching: boolean
  report: ExchangeReportRow[]
  exchangeCodes: string[]
  totals?: ExchangeReportTotals
  pagination?: ExchangePagination
  page: number
  pageSize: number
  onPageChange: (page: number) => void
  onPageSizeChange: (pageSize: number) => void
}

const ExchangeReportView: React.FC<ExchangeReportViewProps> = ({
  brokerId,
  weekId,
  isLoading,
  report,
  exchangeCodes,
  totals,
  pagination,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
}) => {
  const [search, setSearch] = useState('')
  const [sortBy, setSortBy] = useState<SortKey>('login')
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc')
  const [selectedLogin, setSelectedLogin] = useState<number | string | null>(null)

  // Show/hide, order and pin state for the table columns (persisted per browser)
  const allColumns = useMemo(() => buildExchangeColumns(exchangeCodes), [exchangeCodes])
  const columnSettings = useColumnSettings('broker-exchange.table.columns.v2', allColumns)
  const columnByKey = useMemo(() => new Map(allColumns.map((c) => [c.key, c])), [allColumns])
  const columns = useMemo(
    () =>
      columnSettings.visibleKeys
        .map((k) => columnByKey.get(k))
        .filter((c): c is ExchangeColumnDef => Boolean(c)),
    [columnSettings.visibleKeys, columnByKey]
  )
  const pinnedSet = useMemo(() => new Set(columnSettings.pinnedKeys), [columnSettings.pinnedKeys])
  const lastPinnedKey = columnSettings.pinnedKeys[columnSettings.pinnedKeys.length - 1]
  const firstVisibleKey = columns[0]?.key
  const visibleCellCount = columns.reduce((n, c) => n + (c.exchangeCode ? EXCHANGE_SUB_COLUMNS.length : 1), 0)

  // Per-login detail
  const { data: detailData, isLoading: detailLoading } = useQuery(
    ['exchange-data-detail', brokerId, weekId, selectedLogin],
    () =>
      exchangeService.getExchangeDataForLogins(
        brokerId as number,
        weekId as number,
        [selectedLogin as any]
      ),
    {
      enabled:
        selectedLogin !== null &&
        Number.isFinite(brokerId) &&
        !!weekId,
      retry: false,
      onError: () => toast.error('Failed to load login exchange detail'),
    }
  )
  const detailRow = detailData?.report?.[0]

  const enriched = useMemo(
    () => report.map((r) => ({ row: r, totals: rowTotals(r) })),
    [report]
  )

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return enriched
    return enriched.filter(
      ({ row }) =>
        String(row.Login).toLowerCase().includes(q) ||
        (row.Name ?? '').toLowerCase().includes(q)
    )
  }, [enriched, search])

  const sorted = useMemo(() => {
    const arr = [...filtered]
    arr.sort((a, b) => {
      let av: number | string
      let bv: number | string
      switch (sortBy) {
        case 'login':
          av = Number(a.row.Login); bv = Number(b.row.Login); break
        case 'name':
          av = (a.row.Name ?? '').toLowerCase(); bv = (b.row.Name ?? '').toLowerCase(); break
        case 'agentCommission':
          av = a.row.AgentCommission; bv = b.row.AgentCommission; break
        case 'commission':
          av = a.totals.commission; bv = b.totals.commission; break
        case 'lots':
          av = a.totals.lots; bv = b.totals.lots; break
        case 'volume':
          av = a.totals.volume; bv = b.totals.volume; break
        default:
          av = 0; bv = 0
      }
      if (av < bv) return sortOrder === 'asc' ? -1 : 1
      if (av > bv) return sortOrder === 'asc' ? 1 : -1
      return 0
    })
    return arr
  }, [filtered, sortBy, sortOrder])

  // The API owns pagination. This view only filters/sorts the rows returned for the current page.
  const totalPages = Math.max(1, pagination?.total_pages ?? 1)
  const safePage = Math.min(page, totalPages)
  const totalRows = pagination?.total ?? sorted.length
  const startIdx = totalRows === 0 ? 0 : (safePage - 1) * pageSize + 1
  const endIdx = Math.min(safePage * pageSize, totalRows)

  useEffect(() => {
    if (page !== 1) onPageChange(1)
  }, [search, sortBy, sortOrder])

  const handleSort = (key: SortKey) => {
    if (sortBy === key) setSortOrder((o) => (o === 'asc' ? 'desc' : 'asc'))
    else {
      setSortBy(key)
      setSortOrder('asc')
    }
  }

  // Sticky-left offsets for pinned columns, measured from rendered header widths.
  const { offsets: stickyLeft, setHeaderRef } = usePinnedColumnOffsets(columnSettings.pinnedKeys, [
    columnSettings.visibleKeys.join('|'),
    sorted,
  ])
  // Pinned exchange groups also need the widths of their three sub-columns.
  const subHeaderRefs = useRef<Record<string, HTMLTableCellElement | null>>({})
  const [subWidths, setSubWidths] = useState<Record<string, number>>({})
  const pinnedSignature = columnSettings.pinnedKeys.join('|')
  useLayoutEffect(() => {
    const measure = () => {
      const next: Record<string, number> = {}
      columnSettings.pinnedKeys.forEach((key) => {
        const def = columnByKey.get(key)
        if (!def?.exchangeCode) return
        EXCHANGE_SUB_COLUMNS.forEach((sub) => {
          const id = `${def.exchangeCode}-${sub}`
          next[id] = subHeaderRefs.current[id]?.offsetWidth ?? 0
        })
      })
      setSubWidths((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next))
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pinnedSignature, columnSettings.visibleKeys.join('|'), sorted])

  const isPinned = (key: string) => pinnedSet.has(key)
  const subLeft = (code: string, sub: ExchangeSubColumn): number => {
    const base = stickyLeft[`${EXCHANGE_GROUP_PREFIX}${code}`] ?? 0
    const idx = EXCHANGE_SUB_COLUMNS.indexOf(sub)
    let acc = base
    for (let i = 0; i < idx; i += 1) acc += subWidths[`${code}-${EXCHANGE_SUB_COLUMNS[i]}`] ?? 0
    return acc
  }
  const pinnedStyle = (key: string, left?: number): React.CSSProperties | undefined =>
    isPinned(key) ? { position: 'sticky', left: left ?? stickyLeft[key] ?? 0 } : undefined
  // Right edge shadow only on the last pinned unit (for groups: its Volume cell).
  const pinnedEdge = (key: string, sub?: ExchangeSubColumn) =>
    isPinned(key) && key === lastPinnedKey && (!sub || sub === 'volume')
  const pinnedHeadClass = (key: string, sub?: ExchangeSubColumn) =>
    isPinned(key) ? `sticky z-[70] ${pinnedEdge(key, sub) ? 'border-r border-[#8FB0E8] shadow-[3px_0_6px_rgba(15,23,42,0.14)]' : ''}` : ''
  const pinnedBodyClass = (key: string, sub?: ExchangeSubColumn) =>
    isPinned(key) ? `sticky z-40 bg-white group-hover:bg-slate-50 ${pinnedEdge(key, sub) ? 'border-r border-slate-300 shadow-[3px_0_6px_rgba(15,23,42,0.08)]' : ''}` : ''
  const pinnedFootClass = (key: string, sub?: ExchangeSubColumn) =>
    isPinned(key) ? `sticky z-[60] ${pinnedEdge(key, sub) ? 'border-r border-slate-300 shadow-[3px_0_6px_rgba(15,23,42,0.08)]' : ''}` : ''

  const SortIndicator: React.FC<{ sortKey?: SortKey }> = ({ sortKey }) =>
    !sortKey ? null : sortBy === sortKey ? (
      <span className="text-[10px]">{sortOrder === 'asc' ? '↑' : '↓'}</span>
    ) : (
      <ChevronUpDownIcon className="w-3.5 h-3.5 opacity-70" />
    )

  const kpis = useMemo(() => {
    return {
      logins: pagination?.total ?? enriched.length,
      agentCommission: totals?.AgentCommission ?? 0,
    }
  }, [enriched.length, pagination?.total, totals?.AgentCommission])

  const exchangeTotals = useMemo(
    () =>
      exchangeCodes.reduce<Record<string, { commission: number; lots: number; volume: number }>>(
        (acc, code) => {
          const exchange = totals?.Exchanges.find((item) => item.Exchange === code)
          acc[code] = {
            commission: exchange?.Commission ?? 0,
            lots: exchange?.Lots ?? 0,
            volume: exchange?.Volume ?? 0,
          }
          return acc
        },
        {}
      ),
    [exchangeCodes, totals]
  )

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="flex min-h-0 flex-1 flex-col px-2 pt-3 pb-6">
        <div className="flex min-h-0 flex-col bg-white rounded-xl border border-slate-300 shadow-sm overflow-hidden">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 px-3 py-3 border-b border-slate-200">
            <div className="flex items-center gap-2 w-full md:w-auto">
            <div className="relative w-full md:w-80">
              <MagnifyingGlassIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by Login or Name"
                className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-300"
              />
            </div>
            <ColumnManager settings={columnSettings} />
            </div>

            <div className="flex items-center gap-3 text-sm text-slate-600">
              <span className="text-xs text-slate-500 hidden sm:inline">
                {totalRows} login{totalRows === 1 ? '' : 's'} found
              </span>
              <div className="flex items-center gap-1.5">
                <span className="text-xs text-slate-500">Show</span>
                <div className="relative">
                  <select
                    value={pageSize}
                    onChange={(e) => onPageSizeChange(Number(e.target.value))}
                    className="appearance-none pr-7 pl-3 py-1.5 border border-slate-300 rounded-lg text-sm bg-white"
                  >
                    {[10, 25, 50, 100].map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                  <ChevronDownIcon className="w-3.5 h-3.5 text-slate-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
                <span className="text-xs text-slate-500">entries</span>
              </div>
              <div className="flex items-center gap-1">
                <button
                  disabled={safePage <= 1}
                  onClick={() => onPageChange(Math.max(1, safePage - 1))}
                  className="p-1.5 rounded-md border border-slate-300 disabled:opacity-40 hover:bg-slate-50"
                  title="Previous page"
                >
                  <ChevronLeftIcon className="w-4 h-4" />
                </button>
                <span className="px-2 py-1 border border-slate-300 rounded-md text-xs">
                  {safePage}/{totalPages}
                </span>
                <button
                  disabled={safePage >= totalPages}
                  onClick={() => onPageChange(Math.min(totalPages, safePage + 1))}
                  className="p-1.5 rounded-md border border-slate-300 disabled:opacity-40 hover:bg-slate-50"
                  title="Next page"
                >
                  <ChevronRightIcon className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          <div className="overflow-auto thin-scrollbar border-t border-slate-200 max-h-[calc(100vh-260px)]">
            <table className="w-max min-w-full border-separate border-spacing-0">
              <thead className="bg-[#09246B] text-white">
                <tr>
                  {columns.map((column) =>
                    column.exchangeCode ? (
                      <th
                        key={column.key}
                        ref={setHeaderRef(column.key)}
                        colSpan={EXCHANGE_SUB_COLUMNS.length}
                        style={{ position: 'sticky', top: 0, ...pinnedStyle(column.key) }}
                        className={`sticky top-0 z-50 h-11 whitespace-nowrap border-b border-l-2 border-b-[#245BC5] border-l-[#8FB0E8] bg-[#2F6FE4] px-3 py-2 text-center text-xs font-extrabold uppercase tracking-[0.12em] text-white ${pinnedHeadClass(column.key)}`}
                      >
                        <span className="inline-flex min-w-[72px] items-center justify-center rounded-md bg-[#2F6FE4] px-3 py-1">
                          {column.exchangeCode}
                        </span>
                      </th>
                    ) : (
                      <th
                        key={column.key}
                        ref={setHeaderRef(column.key)}
                        rowSpan={2}
                        onClick={column.sortKey ? () => handleSort(column.sortKey as SortKey) : undefined}
                        style={{ position: 'sticky', top: 0, ...pinnedStyle(column.key) }}
                        className={`sticky top-0 z-50 h-11 whitespace-nowrap border-b border-[#245BC5] bg-[#2F6FE4] px-3 py-2.5 text-left text-xs font-extrabold uppercase tracking-[0.08em] text-white select-none ${
                          column.sortKey ? 'cursor-pointer hover:bg-[#2563D4]' : ''
                        } ${column.key === 'login' ? 'w-[84px] min-w-[84px]' : ''} ${pinnedHeadClass(column.key)}`}
                      >
                        <div className="flex items-center gap-1.5">
                          <span>{column.label}</span>
                          <SortIndicator sortKey={column.sortKey} />
                        </div>
                      </th>
                    )
                  )}
                </tr>
                <tr>
                  {columns
                    .filter((column) => column.exchangeCode)
                    .flatMap((column) => {
                      const code = column.exchangeCode as string
                      return EXCHANGE_SUB_COLUMNS.map((sub, i) => (
                        <th
                          key={`${code}-${sub}`}
                          ref={(el) => {
                            subHeaderRefs.current[`${code}-${sub}`] = el
                          }}
                          style={{ position: 'sticky', top: 44, ...pinnedStyle(column.key, subLeft(code, sub)) }}
                          className={`sticky top-11 z-50 h-9 whitespace-nowrap border-b border-b-[#B7CBE8] ${
                            i === 0 ? 'border-l-2 border-l-[#B8CBEA]' : ''
                          } bg-[#EAF3FF] px-3 py-2 text-right text-[10px] font-extrabold uppercase tracking-[0.08em] text-[#09246B] ${pinnedHeadClass(column.key, sub)}`}
                        >
                          {sub === 'commission' ? 'Commission' : sub === 'lots' ? 'Lots' : 'Volume'}
                        </th>
                      ))
                    })}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {isLoading ? (
                  <tr>
                    <td colSpan={Math.max(1, visibleCellCount)} className="px-3 py-8 text-center">
                      <div className="inline-block h-6 w-6 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
                    </td>
                  </tr>
                ) : sorted.length === 0 ? (
                  <tr>
                    <td colSpan={Math.max(1, visibleCellCount)} className="px-3 py-8 text-center text-sm text-slate-500">
                      {brokerId && weekId
                        ? 'No exchange data found for this selection.'
                        : 'Select a broker and settlement week to view exchange data.'}
                    </td>
                  </tr>
                ) : columns.length === 0 ? (
                  <tr>
                    <td className="px-3 py-8 text-center text-sm text-slate-500">
                      All columns are hidden. Use the column manager to show some.
                    </td>
                  </tr>
                ) : (
                  sorted.map(({ row }) => {
                    return (
                      <tr key={String(row.Login)} className="group hover:bg-slate-50">
                        {columns.flatMap((column) => {
                          if (column.exchangeCode) {
                            const code = column.exchangeCode
                            const exchange = row.Exchanges.find((item) => item.Exchange === code)
                            const values: Record<ExchangeSubColumn, number> = {
                              commission: exchange?.Commission ?? 0,
                              lots: exchange?.Lots ?? 0,
                              volume: exchange?.Volume ?? 0,
                            }
                            return EXCHANGE_SUB_COLUMNS.map((sub, i) => (
                              <td
                                key={`${code}-${sub}`}
                                style={pinnedStyle(column.key, subLeft(code, sub))}
                                className={`${i === 0 ? 'border-l-2 border-[#D5E3F5]' : ''} px-3 py-2.5 text-right text-sm whitespace-nowrap ${pinnedBodyClass(column.key, sub)}`}
                              >
                                <SignedValue value={values[sub]} />
                              </td>
                            ))
                          }
                          if (column.key === 'login') {
                            return [
                              <td
                                key="login"
                                style={pinnedStyle('login')}
                                className={`w-[84px] min-w-[84px] px-3 py-2.5 text-sm whitespace-nowrap ${pinnedBodyClass('login')}`}
                              >
                                <button
                                  onClick={() => setSelectedLogin(row.Login)}
                                  className="font-semibold text-blue-600 hover:text-blue-800 hover:underline"
                                >
                                  {row.Login}
                                </button>
                              </td>,
                            ]
                          }
                          if (column.key === 'name') {
                            return [
                              <td key="name" style={pinnedStyle('name')} className={`px-3 py-2.5 text-sm text-slate-700 whitespace-nowrap ${pinnedBodyClass('name')}`}>
                                {row.Name}
                              </td>,
                            ]
                          }
                          return [
                            <td key="agentCommission" style={pinnedStyle('agentCommission')} className={`px-3 py-2.5 text-sm whitespace-nowrap ${pinnedBodyClass('agentCommission')}`}>
                              <SignedValue value={row.AgentCommission} bold />
                            </td>,
                          ]
                        })}
                      </tr>
                    )
                  })
                )}
              </tbody>
              {columns.length > 0 && (
                <tfoot>
                  <tr className="border-t-2 border-slate-300 bg-slate-100">
                    {columns.flatMap((column) => {
                      // "TOTALS" label lives in the Login cell, or in the first visible cell when Login is hidden.
                      const showTotalsLabel = column.key === 'login' || (firstVisibleKey === column.key && !columns.some((c) => c.key === 'login'))
                      if (column.exchangeCode) {
                        const code = column.exchangeCode
                        const values: Record<ExchangeSubColumn, number> = {
                          commission: exchangeTotals[code]?.commission ?? 0,
                          lots: exchangeTotals[code]?.lots ?? 0,
                          volume: exchangeTotals[code]?.volume ?? 0,
                        }
                        return EXCHANGE_SUB_COLUMNS.map((sub, i) => (
                          <td
                            key={`${code}-${sub}-total`}
                            style={pinnedStyle(column.key, subLeft(code, sub))}
                            className={`${i === 0 ? 'border-l-2 border-[#B8CBEA]' : ''} bg-slate-100 px-3 py-3 text-right text-sm whitespace-nowrap ${pinnedFootClass(column.key, sub)}`}
                          >
                            {showTotalsLabel && i === 0 && <span className="mr-2 font-bold text-slate-800">TOTALS</span>}
                            <SignedValue value={values[sub]} bold />
                          </td>
                        ))
                      }
                      if (column.key === 'login') {
                        return [
                          <td
                            key="login-total"
                            style={pinnedStyle('login')}
                            className={`w-[84px] min-w-[84px] bg-slate-100 px-3 py-3 text-sm font-bold text-slate-800 whitespace-nowrap ${pinnedFootClass('login')}`}
                          >
                            TOTALS
                          </td>,
                        ]
                      }
                      if (column.key === 'name') {
                        return [
                          <td key="name-total" style={pinnedStyle('name')} className={`bg-slate-100 px-3 py-3 text-sm font-semibold text-slate-700 whitespace-nowrap ${pinnedFootClass('name')}`}>
                            {showTotalsLabel && <span className="mr-2 font-bold text-slate-800">TOTALS</span>}
                            {kpis.logins} login{kpis.logins === 1 ? '' : 's'}
                          </td>,
                        ]
                      }
                      return [
                        <td key="agent-total" style={pinnedStyle('agentCommission')} className={`bg-slate-100 px-3 py-3 text-sm whitespace-nowrap ${pinnedFootClass('agentCommission')}`}>
                          {showTotalsLabel && <span className="mr-2 font-bold text-slate-800">TOTALS</span>}
                          <SignedValue value={kpis.agentCommission} bold />
                        </td>,
                      ]
                    })}
                  </tr>
                </tfoot>
              )}
            </table>
          </div>

          {/* Pagination footer */}
          <div className="flex items-center justify-between px-3 py-2.5 border-t border-slate-200 text-xs text-slate-500">
            <span>
              Showing {startIdx}-{endIdx} of {totalRows}
            </span>
            <span>
              Page {safePage} of {totalPages}
            </span>
          </div>
        </div>
      </div>

      <ExchangeDetailModal
        isOpen={selectedLogin !== null}
        onClose={() => setSelectedLogin(null)}
        login={selectedLogin}
        row={detailRow}
        loading={detailLoading}
      />
    </div>
  )
}

// ─── Sub-components ────────────────────────────────────────────────
const ExchangeDetailModal: React.FC<{
  isOpen: boolean
  onClose: () => void
  login: number | string | null
  row?: ExchangeReportRow
  loading: boolean
}> = ({ isOpen, onClose, login, row, loading }) => {
  const totals = row
    ? row.Exchanges.reduce(
        (acc, e) => ({
          commission: acc.commission + e.Commission,
          lots: acc.lots + e.Lots,
          volume: acc.volume + e.Volume,
        }),
        { commission: 0, lots: 0, volume: 0 }
      )
    : { commission: 0, lots: 0, volume: 0 }

  const activeCount = row
    ? row.Exchanges.filter(
        (e) => e.Commission !== 0 || e.Lots !== 0 || e.Volume !== 0
      ).length
    : 0

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0"
            onClick={onClose}
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 20 }}
            transition={{ duration: 0.2 }}
            className="relative z-[101] w-full max-w-3xl overflow-hidden rounded-2xl bg-white shadow-2xl"
          >
            {/* Gradient Header */}
            <div className="relative flex items-center justify-between px-6 py-4 bg-gradient-to-r from-blue-700 via-blue-600 to-blue-500 text-white">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-11 h-11 rounded-xl bg-white/15 backdrop-blur-sm flex items-center justify-center flex-shrink-0 border border-white/20">
                  <BanknotesIcon className="w-6 h-6 text-white" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-lg font-bold tracking-tight truncate">
                    Login {login} — Exchange Breakdown
                  </h2>
                  <p className="text-xs text-blue-100 mt-0.5 truncate">
                    {row?.Name ? row.Name : 'Detailed exchange-wise data'}
                  </p>
                </div>
              </div>
              <button
                onClick={onClose}
                className="p-1.5 text-white/80 hover:text-white rounded-lg hover:bg-white/15 transition-all"
                aria-label="Close"
              >
                <XMarkIcon className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-y-auto max-h-[540px] bg-slate-50">
              {loading ? (
                <div className="flex items-center justify-center py-16">
                  <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
                </div>
              ) : !row ? (
                <div className="px-6 py-16 text-center text-sm text-slate-500">
                  No exchange detail found for this login.
                </div>
              ) : (
                <>
                  {/* Summary strip */}
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3 px-5 py-4 bg-white border-b border-slate-200">
                    <SummaryStat
                      label="AGENT COMMISSION"
                      value={row.AgentCommission}
                      icon={<BanknotesIcon className="w-4 h-4" />}
                    />
                    <SummaryStat
                      label="COMMISSION"
                      value={totals.commission}
                      icon={<BanknotesIcon className="w-4 h-4" />}
                    />
                    <SummaryStat
                      label="LOTS"
                      value={totals.lots}
                      icon={<ScaleIcon className="w-4 h-4" />}
                    />
                    <SummaryStat
                      label="VOLUME"
                      value={totals.volume}
                      icon={<ChartBarIcon className="w-4 h-4" />}
                    />
                  </div>

                  {/* Exchange count */}
                  <div className="px-5 py-2.5 flex items-center justify-between border-b border-slate-200 bg-white">
                    <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                      Exchange Breakdown
                    </span>
                    <span className="text-[11px] font-medium text-slate-500">
                      {activeCount} active of {row.Exchanges.length} exchange
                      {row.Exchanges.length === 1 ? '' : 's'}
                    </span>
                  </div>

                  {/* Table */}
                  <div className="overflow-x-auto bg-white">
                    <table className="w-full">
                      <thead>
                        <tr className="bg-slate-100 border-b border-slate-200">
                          <th className="px-5 py-2.5 text-left text-[11px] font-bold uppercase tracking-wider text-slate-600">
                            Exchange
                          </th>
                          <th className="px-5 py-2.5 text-right text-[11px] font-bold uppercase tracking-wider text-slate-600">
                            Commission
                          </th>
                          <th className="px-5 py-2.5 text-right text-[11px] font-bold uppercase tracking-wider text-slate-600">
                            Lots
                          </th>
                          <th className="px-5 py-2.5 text-right text-[11px] font-bold uppercase tracking-wider text-slate-600">
                            Volume
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {row.Exchanges.map((e) => {
                          const isActive =
                            e.Commission !== 0 || e.Lots !== 0 || e.Volume !== 0
                          return (
                            <tr
                              key={e.Exchange}
                              className={`transition-colors ${
                                isActive ? 'hover:bg-blue-50/40' : 'opacity-60'
                              }`}
                            >
                              <td className="px-5 py-3">
                                <div className="flex items-center gap-2">
                                  <span
                                    className={`inline-flex items-center justify-center w-2 h-2 rounded-full ${
                                      isActive ? 'bg-emerald-500' : 'bg-slate-300'
                                    }`}
                                  />
                                  <span className="text-sm font-semibold text-slate-800">
                                    {e.Exchange}
                                  </span>
                                </div>
                              </td>
                              <td className="px-5 py-3 text-right text-sm tabular-nums">
                                <SignedValue value={e.Commission} bold />
                              </td>
                              <td className="px-5 py-3 text-right text-sm tabular-nums">
                                <SignedValue value={e.Lots} />
                              </td>
                              <td className="px-5 py-3 text-right text-sm tabular-nums">
                                <SignedValue value={e.Volume} />
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                      <tfoot>
                        <tr className="bg-slate-50 border-t-2 border-slate-200">
                          <td className="px-5 py-3 text-xs font-bold uppercase tracking-wide text-slate-700">
                            Total
                          </td>
                          <td className="px-5 py-3 text-right text-sm tabular-nums">
                            <SignedValue value={totals.commission} bold />
                          </td>
                          <td className="px-5 py-3 text-right text-sm tabular-nums">
                            <SignedValue value={totals.lots} bold />
                          </td>
                          <td className="px-5 py-3 text-right text-sm tabular-nums">
                            <SignedValue value={totals.volume} bold />
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </>
              )}
            </div>

            <div className="px-6 py-3 border-t border-slate-200 bg-white flex items-center justify-end">
              <button
                onClick={onClose}
                className="px-5 py-1.5 text-sm bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-all duration-200 font-semibold shadow-sm"
              >
                Close
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}

const SummaryStat: React.FC<{
  label: string
  value: number
  icon: React.ReactNode
}> = ({ label, value, icon }) => {
  const isPositive = value > 0
  const isNegative = value < 0
  const trendIcon = isPositive ? (
    <ArrowTrendingUpIcon className="w-3.5 h-3.5 text-emerald-600" />
  ) : isNegative ? (
    <ArrowTrendingDownIcon className="w-3.5 h-3.5 text-red-600" />
  ) : null

  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2.5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-slate-500">
          <span className="text-slate-400">{icon}</span>
          <span className="text-[10px] font-bold tracking-wider uppercase">
            {label}
          </span>
        </div>
        {trendIcon}
      </div>
      <div className={`mt-1 text-sm font-bold tabular-nums ${signColor(value)}`}>
        {formatNumber(value)}
      </div>
    </div>
  )
}

export default ExchangeReportView
