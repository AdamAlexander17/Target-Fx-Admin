import React, { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { XMarkIcon, FunnelIcon } from '@heroicons/react/24/outline'
import { BrokerFilters } from '../types'

export type BrokerFilterValues = Pick<
  BrokerFilters,
  'is_active' | 'has_rights' | 'account_range_from' | 'account_range_to'
>

interface BrokerFiltersModalProps {
  isOpen: boolean
  filters: BrokerFilterValues
  onApply: (values: BrokerFilterValues) => void
  onClose: () => void
}

interface Draft {
  active: boolean
  inactive: boolean
  hasRights: boolean
  noRights: boolean
  rangeFrom: string
  rangeTo: string
}

const toDraft = (f: BrokerFilterValues): Draft => ({
  active: f.is_active !== false,
  inactive: f.is_active !== true,
  hasRights: f.has_rights !== false,
  noRights: f.has_rights !== true,
  rangeFrom: f.account_range_from != null ? String(f.account_range_from) : '',
  rangeTo: f.account_range_to != null ? String(f.account_range_to) : '',
})

// Both boxes ticked (or none) means "no filter" for that field.
const toBoolean = (yes: boolean, no: boolean): boolean | undefined =>
  yes === no ? undefined : yes

const toNumber = (value: string): number | undefined =>
  value.trim() === '' ? undefined : Math.max(0, Number(value))

const CheckboxOption: React.FC<{
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
}> = ({ label, checked, onChange }) => (
  <label
    className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-sm transition-colors ${
      checked
        ? 'border-blue-300 bg-blue-50 text-blue-800'
        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
    }`}
  >
    <input
      type="checkbox"
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
      className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
    />
    <span className="font-medium">{label}</span>
  </label>
)

const RangeInput: React.FC<{
  label: string
  placeholder: string
  value: string
  onChange: (value: string) => void
}> = ({ label, placeholder, value, onChange }) => (
  <div>
    <label className="mb-1 block text-xs font-medium text-slate-500">{label}</label>
    <input
      type="number"
      min={0}
      inputMode="numeric"
      placeholder={placeholder}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => {
        if (['-', '+', 'e', 'E', '.'].includes(e.key)) e.preventDefault()
      }}
      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder-slate-400 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
    />
  </div>
)

const Section: React.FC<{ title: string; hint?: string; children: React.ReactNode }> = ({
  title,
  hint,
  children,
}) => (
  <section className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
    <div className="mb-3">
      <h4 className="text-sm font-semibold text-slate-800">{title}</h4>
      {hint && <p className="mt-0.5 text-xs text-slate-500">{hint}</p>}
    </div>
    {children}
  </section>
)

const BrokerFiltersModal: React.FC<BrokerFiltersModalProps> = ({
  isOpen,
  filters,
  onApply,
  onClose,
}) => {
  const [draft, setDraft] = useState<Draft>(() => toDraft(filters))

  // Start from the applied filters each time the popup opens.
  useEffect(() => {
    if (isOpen) setDraft(toDraft(filters))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen])

  useEffect(() => {
    if (!isOpen) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isOpen, onClose])

  const update = (patch: Partial<Draft>) => setDraft((prev) => ({ ...prev, ...patch }))

  const from = toNumber(draft.rangeFrom)
  const to = toNumber(draft.rangeTo)
  const rangeInvalid = from !== undefined && to !== undefined && from > to

  const draftValues: BrokerFilterValues = {
    is_active: toBoolean(draft.active, draft.inactive),
    has_rights: toBoolean(draft.hasRights, draft.noRights),
    account_range_from: from,
    account_range_to: to,
  }
  const pendingCount = Object.values(draftValues).filter((v) => v !== undefined).length

  const handleClear = () => setDraft(toDraft({}))

  const handleApply = () => {
    if (rangeInvalid) return
    onApply(draftValues)
    onClose()
  }

  if (typeof document === 'undefined') return null

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm"
            style={{ zIndex: 10000 }}
            onClick={onClose}
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: -12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: -12 }}
            transition={{ duration: 0.15 }}
            className="pointer-events-none fixed inset-0 flex items-center justify-center p-4"
            style={{ zIndex: 10001 }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Broker filters"
              className="pointer-events-auto w-[min(520px,calc(100vw-2rem))] overflow-hidden rounded-xl border border-slate-300 bg-white shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                    <FunnelIcon className="h-5 w-5" />
                  </span>
                  <div>
                    <h3 className="text-base font-bold text-slate-900">Filter Brokers</h3>
                    <p className="text-xs text-slate-500">Narrow the list by status, rights and accounts</p>
                  </div>
                </div>
                <button
                  onClick={onClose}
                  aria-label="Close"
                  className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                >
                  <XMarkIcon className="h-5 w-5" />
                </button>
              </div>

              <div className="max-h-[calc(100vh-13rem)] space-y-4 overflow-y-auto px-6 py-5">
                <Section title="Status">
                  <div className="grid grid-cols-2 gap-2">
                    <CheckboxOption label="Active" checked={draft.active} onChange={(v) => update({ active: v })} />
                    <CheckboxOption label="Inactive" checked={draft.inactive} onChange={(v) => update({ inactive: v })} />
                  </div>
                </Section>

                <Section title="Rights">
                  <div className="grid grid-cols-2 gap-2">
                    <CheckboxOption label="Has Rights" checked={draft.hasRights} onChange={(v) => update({ hasRights: v })} />
                    <CheckboxOption label="No Rights" checked={draft.noRights} onChange={(v) => update({ noRights: v })} />
                  </div>
                </Section>

                <Section title="Account Range" hint="Brokers whose account range falls between these values">
                  <div className="grid grid-cols-2 gap-3">
                    <RangeInput label="From" placeholder="e.g. 1000" value={draft.rangeFrom} onChange={(v) => update({ rangeFrom: v })} />
                    <RangeInput label="To" placeholder="e.g. 5000" value={draft.rangeTo} onChange={(v) => update({ rangeTo: v })} />
                  </div>
                  {rangeInvalid && (
                    <p className="mt-2 text-xs font-medium text-red-600">"From" must not be greater than "To".</p>
                  )}
                </Section>
              </div>

              <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50/60 px-6 py-3.5">
                <button
                  onClick={handleClear}
                  className="text-sm font-medium text-slate-600 transition-colors hover:text-red-600"
                >
                  Clear All
                </button>
                <div className="flex items-center gap-2.5">
                  <button
                    onClick={onClose}
                    className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleApply}
                    disabled={rangeInvalid}
                    className="rounded-lg bg-blue-600 px-5 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Apply Filters{pendingCount > 0 ? ` (${pendingCount})` : ''}
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>,
    document.body
  )
}

export default BrokerFiltersModal
