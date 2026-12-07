import React, { useState, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from 'react-query'
import { motion, AnimatePresence } from 'framer-motion'
import { PlusIcon, FunnelIcon, MagnifyingGlassIcon, ArrowPathIcon, PaperAirplaneIcon } from '@heroicons/react/24/outline'
import { BuildingOfficeIcon } from '@heroicons/react/24/solid'
import { brokerService } from '../services/brokerService'
import { brokerRightsService } from '../services/brokerRightsService'
import BrokerTable, { BROKER_COLUMNS, BROKER_CLIENT_SORT_FIELDS, brokerClientSortValue } from '../components/BrokerTable'
import ColumnManager from '../components/ColumnManager'
import { useColumnSettings } from '../hooks/useColumnSettings'
import BrokerModal from '../components/BrokerModal'
import BrokerFiltersModal from '../components/BrokerFiltersModal'
import GlobalRightsSyncModal from '../components/GlobalRightsSyncModal'
import ConfirmationDialog from '../components/ui/ConfirmationDialog'
import { Broker, CreateBrokerData, UpdateBrokerData, BrokerFilters } from '../types'
import toast from 'react-hot-toast'
import { PermissionGate } from '../components/PermissionGate'
import { MODULES } from '../utils/permissions'
import PageHeaderShell from '../components/layout/PageHeaderShell'

// Fetch the API's supported page size with limited concurrency and publish
// partial results so Telegram searches can match before every page completes.
const fetchBrokerPages = async (
  filters: BrokerFilters,
  onProgress?: (brokers: Broker[]) => void,
  signal?: AbortSignal
): Promise<Broker[]> => {
  const first = await brokerService.getBrokers(1, 100, filters, signal)
  const brokersById = new Map(first.brokers.map((broker) => [broker.id, broker]))
  const publishProgress = () => onProgress?.([...brokersById.values()])
  publishProgress()
  const total = Number(first.pagination?.total)
  const reportedPages = Number(first.pagination?.pages)
  const pages = Math.max(
    Number.isFinite(reportedPages) && reportedPages > 0 ? reportedPages : 1,
    Number.isFinite(total) && total > 0 ? Math.ceil(total / 100) : 1
  )
  for (let startPage = 2; startPage <= pages; startPage += 4) {
    await Promise.all(
      Array.from({ length: Math.min(4, pages - startPage + 1) }, (_, index) =>
        brokerService.getBrokers(startPage + index, 100, filters, signal).then((response) => {
          response.brokers.forEach((broker) => brokersById.set(broker.id, broker))
          // Publish after each page returns, not after the slowest page in a batch.
          publishProgress()
        })
      )
    )
  }
  return [...brokersById.values()]
}

const Brokers: React.FC = () => {
  const navigate = useNavigate()
  const [currentPage, setCurrentPage] = useState(1)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [isGlobalSyncModalOpen, setIsGlobalSyncModalOpen] = useState(false)
  const [editingBroker, setEditingBroker] = useState<Broker | null>(null)
  const [deleteConfirmation, setDeleteConfirmation] = useState<{
    isOpen: boolean
    brokerId: number | null
    brokerName: string
  }>({
    isOpen: false,
    brokerId: null,
    brokerName: ''
  })
  const [isSyncingGlobalRights, setIsSyncingGlobalRights] = useState(false)
  
  // Client-side sorting state for count fields
  const [clientSideSort, setClientSideSort] = useState<{
    field: string | null
    order: 'ASC' | 'DESC'
  }>({
    field: null,
    order: 'ASC'
  })

  const [filters, setFilters] = useState<BrokerFilters>({
    sort_by: 'created_at',
    sort_order: 'DESC'
  })
  const [searchTerm, setSearchTerm] = useState('')
  const [debouncedSearchTerm, setDebouncedSearchTerm] = useState('')
  const [showFilters, setShowFilters] = useState(false)
  const [pageSize, setPageSize] = useState(50)
  const queryClient = useQueryClient()
  // Show/hide, order and pin state for the table columns (persisted per browser)
  const columnSettings = useColumnSettings('brokers.table.columns.v1', BROKER_COLUMNS)
  const [telegramDirectoryProgress, setTelegramDirectoryProgress] = useState<{
    filtersKey: string
    brokers: Broker[]
  } | null>(null)
  const telegramFiltersKey = JSON.stringify(filters)

  // Telegram ID is not searchable through the API, so numeric terms also load
  // the broker directory and match telegram_id locally. Text terms never do.
  const numericSearchTerm = /^\d+$/.test(debouncedSearchTerm) ? debouncedSearchTerm : ''
  const numericSearch = Boolean(numericSearchTerm)
  const [apiSearchSettled, setApiSearchSettled] = useState(false)
  const { data: telegramDirectory, isLoading: directoryLoading } = useQuery(
    ['broker-directory', filters],
    ({ signal }) => fetchBrokerPages(
      { ...filters, search: undefined },
      (brokers) => setTelegramDirectoryProgress({ filtersKey: telegramFiltersKey, brokers }),
      signal
    ),
    {
      // Wait for the API search so the full-list load never delays it.
      enabled: numericSearch && apiSearchSettled,
      staleTime: 5 * 60 * 1000,
      cacheTime: 10 * 60 * 1000,
      retry: false,
      refetchOnWindowFocus: false,
    }
  )

  // Debounce search input so only the final term reaches the API.
  React.useEffect(() => {
    if (searchTerm.trim() === '') {
      setCurrentPage(1)
      setDebouncedSearchTerm('')
      return
    }

    const timer = setTimeout(() => {
      setCurrentPage(1)
      setDebouncedSearchTerm(searchTerm.trim())
    }, 350)

    return () => clearTimeout(timer)
  }, [searchTerm])

  // A text search must not queue behind the background Telegram ID download.
  React.useEffect(() => {
    if (!numericSearch) queryClient.cancelQueries(['broker-directory'])
  }, [numericSearch, queryClient])

  // Fetch brokers. Username, full name and email are always searched by the API.
  // Numeric searches use one unpaginated API page (page 1, max size) because the
  // result is merged with local Telegram ID matches and paginated client-side.
  const { data: apiData, isLoading: apiLoading, isFetching: apiFetching, error, refetch: refetchApi } = useQuery(
    ['brokers', numericSearch ? 1 : currentPage, numericSearch ? 50 : pageSize, filters, debouncedSearchTerm],
    ({ signal }) => brokerService.getBrokers(
      numericSearch ? 1 : currentPage,
      numericSearch ? 50 : Math.min(100, Math.max(1, pageSize)),
      { ...filters, search: debouncedSearchTerm.trim() },
      signal
    ),
    {
      keepPreviousData: false,
      // Always hit /api/brokers when the module opens; cached rows only bridge the reload.
      staleTime: 0,
      refetchOnMount: 'always',
      cacheTime: 10 * 60 * 1000,
      refetchOnWindowFocus: false,
      retry: false, // Don't retry on permission errors
      onError: (err: any) => {
        // Silently handle 403 errors - we'll show UI message instead
        if (err?.response?.status === 403) {
          console.warn('Access denied to brokers module')
        } else if (err?.response?.status === 401) {
          toast.error('Session expired. Please log in again.')
        }
      }
    }
  )

  // Rows stay visible while paging, but never carry over from different filters/search.
  const listSignature = JSON.stringify([filters, debouncedSearchTerm, pageSize])
  const lastListRef = React.useRef<{ signature: string; data: typeof apiData } | null>(null)
  if (apiData) lastListRef.current = { signature: listSignature, data: apiData }
  const listData = apiData ?? (lastListRef.current?.signature === listSignature ? lastListRef.current.data : undefined)

  React.useEffect(() => {
    setApiSearchSettled(!apiFetching)
  }, [apiFetching, debouncedSearchTerm])

  // Text terms: API result as-is. Numeric terms: API result plus local Telegram ID matches.
  const brokersData = useMemo(() => {
    const term = debouncedSearchTerm.trim()
    if (!numericSearch) return listData
    const directory = telegramDirectory ?? (
      telegramDirectoryProgress?.filtersKey === telegramFiltersKey
        ? telegramDirectoryProgress.brokers
        : []
    )
    const merged = new Map<number, Broker>()
    ;(listData?.brokers ?? []).forEach((broker) => merged.set(broker.id, broker))
    directory.forEach((broker) => {
      if (broker.telegram_id != null && String(broker.telegram_id).includes(term)) {
        merged.set(broker.id, broker)
      }
    })
    const matches = [...merged.values()]
    const limit = Math.min(100, Math.max(1, pageSize))
    const pages = Math.max(1, Math.ceil(matches.length / limit))
    const page = Math.min(currentPage, pages)
    return {
      brokers: matches.slice((page - 1) * limit, page * limit),
      pagination: { page, limit, total: matches.length, pages },
    }
  }, [listData, telegramDirectory, telegramDirectoryProgress, telegramFiltersKey, numericSearch, debouncedSearchTerm, currentPage, pageSize])
  const hasSearchResults = Boolean(debouncedSearchTerm.trim()) && Boolean(brokersData?.brokers.length)
  const isLoading = hasSearchResults
    ? false
    : numericSearch
      ? apiLoading || directoryLoading
      : apiLoading && !listData
  const refetch = () => {
    queryClient.invalidateQueries(['broker-directory'])
    return refetchApi()
  }

  // Create broker mutation
  const createBrokerMutation = useMutation(
    (brokerData: CreateBrokerData) => brokerService.createBroker(brokerData),
    {
      onSuccess: () => {
        queryClient.invalidateQueries(['brokers'])
        setIsModalOpen(false)
        toast.success('Broker created successfully!')
      },
      onError: (error: any) => {
        console.error('Create broker error:', error)
        if (error.response?.status === 403) {
          toast.error('Access denied: You do not have permission to create brokers. Please contact your administrator.')
        } else if (error.response?.status === 401) {
          toast.error('Authentication required: Please log in again.')
        } else {
          toast.error(error.response?.data?.message || 'Failed to create broker')
        }
      }
    }
  )

  // Update broker mutation
  const updateBrokerMutation = useMutation(
    ({ id, brokerData }: { id: number; brokerData: UpdateBrokerData }) =>
      brokerService.updateBroker(id, brokerData),
    {
      onSuccess: () => {
        queryClient.invalidateQueries(['brokers'])
        setIsModalOpen(false)
        setEditingBroker(null)
        toast.success('Broker updated successfully!')
      },
      onError: (error: any) => {
        console.error('Update broker error:', error)
        if (error.response?.status === 403) {
          toast.error('Access denied: You do not have permission to update brokers. Please contact your administrator.')
        } else if (error.response?.status === 401) {
          toast.error('Authentication required: Please log in again.')
        } else {
          toast.error(error.response?.data?.message || 'Failed to update broker')
        }
      }
    }
  )

  // Delete broker mutation
  const deleteBrokerMutation = useMutation(
    (id: number) => brokerService.deleteBroker(id),
    {
      onSuccess: () => {
        queryClient.invalidateQueries(['brokers'])
        toast.success('Broker deleted successfully!')
      },
      onError: (error: any) => {
        toast.error(error.response?.data?.message || 'Failed to delete broker')
      }
    }
  )

  // Toggle broker status mutation
  const toggleStatusMutation = useMutation(
    (id: number) => brokerService.toggleBrokerStatus(id),
    {
      onSuccess: () => {
        queryClient.invalidateQueries(['brokers'])
        toast.success('Broker status updated successfully!')
      },
      onError: (error: any) => {
        toast.error(error.response?.data?.message || 'Failed to update broker status')
      }
    }
  )

  // Unlock broker mutation
  const unlockBrokerMutation = useMutation(
    (id: number) => brokerService.unlockBroker(id),
    {
      onSuccess: (data) => {
        queryClient.invalidateQueries(['brokers'])
        toast.success(`Broker "${data.username}" unlocked successfully!`)
      },
      onError: (error: any) => {
        toast.error(error.response?.data?.message || 'Failed to unlock broker')
      }
    }
  )

  const handleCreateBroker = () => {
    setEditingBroker(null)
    setIsModalOpen(true)
  }

  const handleRefresh = async () => {
    await refetch()
    toast.success('Brokers list refreshed!')
  }

  const handleEditBroker = (broker: Broker) => {
    setEditingBroker(broker)
    setIsModalOpen(true)
  }

  const handleDeleteBroker = (id: number) => {
    const broker = brokersData?.brokers?.find((b: Broker) => b.id === id)
    setDeleteConfirmation({
      isOpen: true,
      brokerId: id,
      brokerName: broker?.full_name || 'Unknown Broker'
    })
  }

  const confirmDelete = () => {
    if (deleteConfirmation.brokerId) {
      deleteBrokerMutation.mutate(deleteConfirmation.brokerId)
      setDeleteConfirmation({ isOpen: false, brokerId: null, brokerName: '' })
    }
  }

  const cancelDelete = () => {
    setDeleteConfirmation({ isOpen: false, brokerId: null, brokerName: '' })
  }

  const handleToggleStatus = (id: number) => {
    toggleStatusMutation.mutate(id)
  }

  const handleUnlockBroker = (broker: Broker) => {
    unlockBrokerMutation.mutate(broker.id)
  }

  const handleSubmit = async (data: CreateBrokerData | UpdateBrokerData) => {
    if (editingBroker) {
      return await updateBrokerMutation.mutateAsync({ id: editingBroker.id, brokerData: data as UpdateBrokerData })
    } else {
      return await createBrokerMutation.mutateAsync(data as CreateBrokerData)
    }
  }

  const activeFilterCount = [
    filters.is_active,
    filters.has_rights,
    filters.account_range_from,
    filters.account_range_to,
  ].filter((value) => value !== undefined).length

  const handleFilterChange = (newFilters: Partial<BrokerFilters>) => {
    setFilters(prev => ({ ...prev, ...newFilters }))
    setCurrentPage(1) // Reset to first page when filters change
  }

  const handleSearch = (term: string) => {
    setCurrentPage(1)
    setSearchTerm(term)
  }

  const handleSort = (sortBy: string) => {
    // Client-side sorting for fields the backend cannot sort (see BROKER_COLUMNS)
    if (BROKER_CLIENT_SORT_FIELDS.includes(sortBy)) {
      const newSortOrder = clientSideSort.field === sortBy && clientSideSort.order === 'ASC' ? 'DESC' : 'ASC'
      setClientSideSort({ field: sortBy, order: newSortOrder })
      // Clear server-side sort
      setFilters(prev => ({ ...prev, sort_by: undefined, sort_order: undefined }))
    } else {
      // Server-side sorting for other fields
      const newSortOrder = filters.sort_by === sortBy && filters.sort_order === 'ASC' ? 'DESC' : 'ASC'
      handleFilterChange({ sort_by: sortBy, sort_order: newSortOrder })
      // Clear client-side sort
      setClientSideSort({ field: null, order: 'ASC' })
    }
  }

  // Reset to page 1 when pageSize changes
  React.useEffect(() => {
    setCurrentPage(1)
  }, [pageSize])

  const handleGlobalRightsSync = async (rightIds: number[]) => {
    if (!brokersData?.brokers || brokersData.brokers.length === 0) {
      toast.error('No brokers available to sync')
      return
    }

    setIsSyncingGlobalRights(true)
    const totalBrokers = brokersData.brokers.length
    let successCount = 0
    let errorCount = 0
    let addedRightsCount = 0

    try {
      const syncPromises = brokersData.brokers.map(async (broker: Broker) => {
        try {
          // First, get the broker's existing rights
          const existingRights = await brokerRightsService.getBrokerRights(broker.id)
          const existingRightIds = existingRights.map(r => r.id)
          
          // Find rights that need to be added (not already assigned)
          const rightsToAdd = rightIds.filter(rightId => !existingRightIds.includes(rightId))
          
          if (rightsToAdd.length > 0) {
            // Add each new right individually
            await Promise.all(
              rightsToAdd.map(rightId => 
                brokerRightsService.assignRightToBroker(broker.id, rightId)
              )
            )
            addedRightsCount += rightsToAdd.length
          }
          
          successCount++
          return { success: true, brokerId: broker.id, added: rightsToAdd.length }
        } catch (error) {
          errorCount++
          console.error(`Failed to sync rights for broker ${broker.id}:`, error)
          return { success: false, brokerId: broker.id, added: 0 }
        }
      })

      await Promise.all(syncPromises)

      // Refresh broker data to show updated rights
      queryClient.invalidateQueries(['brokers'])

      if (successCount === totalBrokers) {
        toast.success(`✅ Successfully added ${addedRightsCount} new rights to ${totalBrokers} brokers!`)
      } else if (successCount > 0) {
        toast.success(`Added ${addedRightsCount} new rights to ${successCount}/${totalBrokers} brokers. ${errorCount} failed.`, {
          duration: 5000
        })
      } else {
        toast.error(`Failed to sync rights to all brokers. Please try again.`)
      }
    } catch (error) {
      console.error('Global rights sync error:', error)
      toast.error('An unexpected error occurred during sync')
    } finally {
      setIsSyncingGlobalRights(false)
    }
  }

  // Generate dynamic pagination options based on total items
  const totalItems = brokersData?.pagination?.total || 0
  const paginationOptions = useMemo(() => {
    return [10, 25, 50]
  }, [])

  // Apply client-side sorting for count fields
  const sortedBrokers = useMemo(() => {
    if (!brokersData?.brokers) return []
    
    const brokers = [...brokersData.brokers]
    
    // Only apply client-side sort if a client-sorted field is selected
    if (clientSideSort.field) {
      const field = clientSideSort.field
      brokers.sort((a: Broker, b: Broker) => {
        const aValue = brokerClientSortValue(field, a) ?? 0
        const bValue = brokerClientSortValue(field, b) ?? 0
        const cmp =
          typeof aValue === 'string' || typeof bValue === 'string'
            ? String(aValue).localeCompare(String(bValue))
            : aValue - bValue
        return clientSideSort.order === 'ASC' ? cmp : -cmp
      })
    }
    
    return brokers
  }, [brokersData?.brokers, clientSideSort])

  // Check if error is 403 (permission denied)
  if (error) {
    const is403 = (error as any)?.response?.status === 403
    
    if (is403) {
      return (
        <div className={`min-h-screen flex items-center justify-center transition-colors duration-300 ${
          false 
            ? 'bg-gradient-to-br from-blue-900 via-blue-800 to-blue-900' 
            : 'bg-gradient-to-br from-white via-blue-50/30 to-white'
        }`}>
          <div className={`max-w-md w-full mx-4 p-8 rounded-xl border shadow-xl text-center ${
            false 
              ? 'bg-blue-800/80 border-blue-700' 
              : 'bg-white border-slate-300'
          }`}>
            <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-red-100 flex items-center justify-center">
              <svg className="w-8 h-8 text-red-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
              </svg>
            </div>
            <h2 className="text-xl font-bold mb-2 text-slate-900">
              Access Denied
            </h2>
            <p className="mb-6 text-slate-600">
              You don't have permission to view brokers. Please contact your administrator for access.
            </p>
            <button
              onClick={() => window.history.back()}
              className="px-4 py-2 bg-white border border-slate-300 text-slate-700 rounded-lg transition-colors hover:bg-white"
            >
              Go Back
            </button>
          </div>
        </div>
      )
    }
    
    return (
      <div className="text-center py-12">
        <p className="text-red-600">Error loading brokers. Please try again.</p>
      </div>
    )
  }

  return (
    <div className={`min-h-screen transition-colors duration-300 ${
      false 
        ? 'bg-gradient-to-br from-blue-900 via-blue-800 to-blue-900' 
        : 'bg-gradient-to-br from-white via-blue-50/30 to-white'
    }`}>
      {/* Compact Header with Glass Effect */}
      <PageHeaderShell>
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex items-center gap-3">
                <div className="relative">
                  <div className="w-9 h-9 rounded-xl bg-blue-700 flex items-center justify-center">
                    <BuildingOfficeIcon className="w-5 h-5 text-white" />
                  </div>
                </div>
                <div>
                  <h1 className={`text-lg font-bold transition-colors duration-300 ${
                    false 
                      ? 'bg-gradient-to-r from-white to-blue-300 bg-clip-text text-transparent' 
                      : 'bg-gradient-to-r from-blue-900 to-blue-700 bg-clip-text text-transparent'
                  }`}>
                    Broker Management
                  </h1>
                  <p className={`text-xs font-medium transition-colors duration-300 ${
                    'text-slate-500'
                  }`}>
                    Manage brokers and their permissions
                  </p>
                </div>
              </div>

              {/* Header controls: filters + refresh + add */}
              <div className="flex flex-wrap items-center gap-2 lg:flex-nowrap">
                <button
                  onClick={() => setShowFilters(!showFilters)}
                  className="px-3 py-2 bg-white border border-slate-300 text-slate-700 rounded-lg transition-all duration-200 flex items-center gap-2 whitespace-nowrap text-sm shadow-sm hover:bg-slate-50"
                >
                  <FunnelIcon className="w-4 h-4" />
                  <span>Filters</span>
                  {activeFilterCount > 0 && (
                    <span className="min-w-[1.25rem] rounded-full bg-blue-600 px-1.5 text-center text-xs font-semibold leading-5 text-white">
                      {activeFilterCount}
                    </span>
                  )}
                </button>
                <button
                  onClick={handleRefresh}
                  className="px-3 py-2 bg-white border border-slate-300 text-slate-700 rounded-lg transition-all duration-200 flex items-center gap-1.5 whitespace-nowrap shadow-sm text-sm group hover:bg-slate-50"
                  title="Refresh brokers list"
                >
                  <ArrowPathIcon className="w-4 h-4 group-hover:rotate-180 transition-transform duration-300" />
                  <span>Refresh</span>
                </button>
                <PermissionGate module={MODULES.TELEGRAM_BROADCASTS} action="view">
                  <button
                    onClick={() => navigate('/brokers/telegram-broadcasts')}
                    className="px-3 py-2 bg-white border border-slate-300 text-slate-700 rounded-lg transition-all duration-200 flex items-center gap-1.5 whitespace-nowrap shadow-sm text-sm hover:bg-slate-50"
                    title="Send a Telegram message to brokers"
                  >
                    <PaperAirplaneIcon className="w-4 h-4" />
                    <span>Broadcast</span>
                  </button>
                </PermissionGate>
                <PermissionGate module={MODULES.BROKERS} action="create">
                  <button
                    onClick={handleCreateBroker}
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-all duration-200 flex items-center gap-1.5 whitespace-nowrap shadow-sm font-semibold text-sm group"
                  >
                    <PlusIcon className="w-4 h-4 group-hover:rotate-90 transition-transform duration-300" />
                    <span>Add Broker</span>
                  </button>
                </PermissionGate>
              </div>
            </div>
      </PageHeaderShell>

      <BrokerFiltersModal
        isOpen={showFilters}
        filters={filters}
        onClose={() => setShowFilters(false)}
        onApply={(values) => {
          // Explicit keys so cleared filters are removed, not left stale.
          handleFilterChange({
            is_active: values.is_active,
            has_rights: values.has_rights,
            account_range_from: values.account_range_from,
            account_range_to: values.account_range_to,
          })
        }}
      />


      {/* Main Content */}
      <main className="px-2 pt-3 pb-4">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.4 }}
        >
          <BrokerTable
            brokers={sortedBrokers}
            isLoading={isLoading}
            onEdit={handleEditBroker}
            onDelete={handleDeleteBroker}
            onToggleStatus={handleToggleStatus}
            onUnlock={handleUnlockBroker}
            onViewBills={(broker) => navigate(`/brokers/${broker.id}/bills`)}
            onViewExchange={(broker) => navigate(`/brokers/${broker.id}/exchange-data`)}
            onSort={handleSort}
            currentSort={{
              field: clientSideSort.field || filters.sort_by || 'created_at',
              order: clientSideSort.field ? clientSideSort.order : (filters.sort_order || 'DESC')
            }}
            pagination={brokersData?.pagination}
            currentPage={currentPage}
            onPageChange={setCurrentPage}
            visibleColumns={columnSettings.visibleKeys}
            pinnedColumns={columnSettings.pinnedKeys}
            topContent={
              <div className="flex flex-col gap-3">
                {/* Row: search + column manager (left) + show entries + pagination (right) */}
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 w-full sm:w-auto">
                  <div className="relative w-full sm:w-72">
                    <input
                      type="text"
                      placeholder="Search name, email, username or Telegram ID..."
                      value={searchTerm}
                      onChange={(e) => handleSearch(e.target.value)}
                      className="w-full pl-9 pr-9 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-300 focus:border-blue-300 text-sm bg-white text-slate-900 placeholder-slate-400"
                    />
                    <MagnifyingGlassIcon className="w-4 h-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-slate-400" />
                    {searchTerm && (
                      <button
                        onClick={() => handleSearch('')}
                        className="absolute right-3 top-1/2 transform -translate-y-1/2 text-slate-400 hover:text-slate-600"
                      >
                        ×
                      </button>
                    )}
                  </div>
                  <ColumnManager settings={columnSettings} />
                  </div>
                  <div className="flex items-center gap-3 ml-auto">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs text-slate-600">Show</span>
                    <select
                      value={pageSize}
                      onChange={(e) => setPageSize(Number(e.target.value))}
                      className="px-2 py-1 border border-slate-300 rounded-md focus:outline-none focus:ring-1 focus:ring-slate-400 text-xs bg-white text-slate-900"
                    >
                      {paginationOptions.map(option => (
                        <option key={option} value={option}>
                          {option === totalItems ? `All (${option})` : option}
                        </option>
                      ))}
                    </select>
                    <span className="text-xs text-slate-600">entries</span>
                  </div>
                  {brokersData?.pagination && brokersData.pagination.pages > 1 && (
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                        disabled={currentPage === 1}
                        className="px-2 py-1 border border-slate-300 rounded-md transition-all disabled:opacity-50 disabled:cursor-not-allowed hover:bg-white"
                      >
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                        </svg>
                      </button>
                      <span className="text-xs text-slate-700">Page {currentPage} of {brokersData.pagination.pages}</span>
                      <button
                        onClick={() => setCurrentPage(prev => Math.min(brokersData.pagination.pages, prev + 1))}
                        disabled={currentPage === brokersData.pagination.pages}
                        className="px-2 py-1 border border-slate-300 rounded-md transition-all disabled:opacity-50 disabled:cursor-not-allowed hover:bg-white"
                      >
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                        </svg>
                      </button>
                    </div>
                  )}
                  </div>
                </div>
              </div>
            }
          />
        </motion.div>
      </main>

      {/* Broker Modal */}
      {isModalOpen && (
        <BrokerModal
          broker={editingBroker}
          isOpen={isModalOpen}
          onClose={() => {
            setIsModalOpen(false)
            setEditingBroker(null)
          }}
          onSubmit={handleSubmit}
          isLoading={createBrokerMutation.isLoading || updateBrokerMutation.isLoading}
        />
      )}

      {/* Global Rights Sync Modal */}
      <GlobalRightsSyncModal
        isOpen={isGlobalSyncModalOpen}
        onClose={() => setIsGlobalSyncModalOpen(false)}
        onSync={handleGlobalRightsSync}
        isLoading={isSyncingGlobalRights}
      />

      {/* Delete Confirmation Dialog */}
      <ConfirmationDialog
        isOpen={deleteConfirmation.isOpen}
        onClose={cancelDelete}
        onConfirm={confirmDelete}
        title="Delete Broker"
        message={`Are you sure you want to delete the broker "${deleteConfirmation.brokerName}"? This action cannot be undone and will permanently remove all broker data, account mappings, and associated records.`}
        confirmText="Delete Broker"
        cancelText="Cancel"
        type="danger"
        isLoading={deleteBrokerMutation.isLoading}
      />
    </div>
  )
}

export default Brokers

