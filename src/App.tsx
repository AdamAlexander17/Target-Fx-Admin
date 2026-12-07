
import { lazy, Suspense, useEffect } from 'react'
import { Routes, Route } from 'react-router-dom'
import { Toaster, toast } from 'react-hot-toast'
import { motion, AnimatePresence } from 'framer-motion'
import Layout from './components/Layout'
import ProtectedRoute from './components/ProtectedRoute'
import { PermissionGate } from './components/PermissionGate'
import { PermissionProvider } from './contexts/PermissionContext'
import { usePermissions } from './contexts/PermissionContext'
import { MODULES, PERMISSIONS } from './utils/permissions'

// Route-level splitting keeps the login/initial application bundle small and
// downloads each module only when the user opens it.
const Login = lazy(() => import('./pages/Login'))
const Users = lazy(() => import('./pages/Users'))
const Roles = lazy(() => import('./pages/Roles'))
const Brokers = lazy(() => import('./pages/Brokers'))
const BrokerProfiles = lazy(() => import('./pages/BrokerProfiles'))
const Groups = lazy(() => import('./pages/Groups'))
const Rules = lazy(() => import('./pages/Rules'))
const Settings = lazy(() => import('./pages/Settings'))
const AuditLogs = lazy(() => import('./pages/AuditLogs'))
const Logs = lazy(() => import('./pages/Logs'))
const ApiMetrics = lazy(() => import('./pages/ApiMetrics'))
const ModalTest = lazy(() => import('./components/ModalTest'))
const Dashboard = lazy(() => import('./pages/Dashboard'))
const CreateBroker = lazy(() => import('./pages/CreateBroker'))
const BrokerBills = lazy(() => import('./pages/BrokerBills'))
const BrokerExchange = lazy(() => import('./pages/BrokerExchange'))
const SettlementWeeks = lazy(() => import('./pages/SettlementWeeks'))
const Tutorials = lazy(() => import('./pages/Tutorials'))
const BrokerActivity = lazy(() => import('./pages/BrokerActivity'))
const TelegramBroadcasts = lazy(() => import('./pages/TelegramBroadcasts'))

const RouteLoading = () => (
    <div className="flex min-h-[50vh] items-center justify-center" role="status" aria-label="Loading module">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-200 border-t-blue-600" />
    </div>
)

const AccessDenied = ({ title }: { title: string }) => {
    useEffect(() => {
        toast.error(`You do not have permission to access ${title}.`, { id: `access-denied-${title}` })
    }, [title])

    return (
        <div className="flex min-h-[60vh] items-center justify-center px-4">
            <div className="w-full max-w-xl rounded-2xl border border-slate-300 bg-white p-8 text-center shadow-sm">
                <h2 className="text-xl font-bold text-slate-900">You do not have permission</h2>
                <p className="mt-2 text-sm text-slate-500">You do not have permission to access the {title} page.</p>
            </div>
        </div>
    )
}

const ModuleRoute = ({ module, title, children }: { module: string; title: string; children: React.ReactNode }) => {
    const { isLoading, user } = usePermissions()
    // Only show the full-page spinner on the very first permissions load.
    // After we have a user, subsequent background refetches keep the page
    // (including its header) mounted so navigation feels seamless.
    if (isLoading && !user) {
        return (
            <div className="flex min-h-[60vh] items-center justify-center">
                <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
            </div>
        )
    }
    return (
        <PermissionGate module={module} action="view" fallback={<AccessDenied title={title} />}>
            {children}
        </PermissionGate>
    )
}



// After login, warm the module chunks so opening a module does not wait on a
// chunk download. Module data is requested by each page when it opens.
const Warmup = () => {
    const { user } = usePermissions()

    useEffect(() => {
        if (!user) return
        const run = () => {
            void import('./pages/Brokers')
            void import('./pages/Users')
            void import('./pages/Groups')
            void import('./pages/Roles')
            void import('./pages/BrokerProfiles')
            void import('./pages/Dashboard')
        }
        const w = window as any
        const handle = w.requestIdleCallback ? w.requestIdleCallback(run, { timeout: 2000 }) : setTimeout(run, 300)
        return () => {
            if (w.cancelIdleCallback) w.cancelIdleCallback(handle)
            else clearTimeout(handle)
        }
    }, [user])

    return null
}

function App() {
    return (
        <PermissionProvider>
            <Warmup />
            <AnimatePresence mode="wait">
                <Suspense fallback={<RouteLoading />}>
                <Routes>
                    <Route path="/login" element={<Login />} />
                    <Route path="/*" element={
                        <ProtectedRoute>
                            <Layout>
                                <motion.div
                                    initial={{ opacity: 0, y: 20 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={{ opacity: 0, y: -20 }}
                                    transition={{ duration: 0.3 }}
                                    className="min-h-full"
                                >
                                    <Routes>
                                        <Route path="/" element={<ModuleRoute module={MODULES.DASHBOARD} title="Dashboard"><Dashboard /></ModuleRoute>} />
                                        <Route path="/users" element={<ModuleRoute module={MODULES.USERS} title="Users"><Users /></ModuleRoute>} />
                                        <Route path="/roles" element={<ModuleRoute module={MODULES.ROLES} title="Roles"><Roles /></ModuleRoute>} />
                                        <Route path="/brokers" element={<ModuleRoute module={MODULES.BROKERS} title="Brokers"><Brokers /></ModuleRoute>} />
                                        <Route path="/broker-profiles" element={<ModuleRoute module={MODULES.BROKER_PROFILES} title="Broker Profiles"><BrokerProfiles /></ModuleRoute>} />
                                        <Route path="/groups" element={<ModuleRoute module={MODULES.GROUPS} title="Groups"><Groups /></ModuleRoute>} />
                                        <Route path="/rules" element={<ModuleRoute module={MODULES.RULES} title="Rules"><Rules /></ModuleRoute>} />
                                        <Route path="/audit-logs" element={<ModuleRoute module={MODULES.AUDIT_LOGS} title="Audit Logs"><AuditLogs /></ModuleRoute>} />
                                        <Route path="/logs" element={<ModuleRoute module={MODULES.LOGS} title="Logs"><Logs /></ModuleRoute>} />
                                        <Route path="/api-metrics" element={<ApiMetrics />} />

                                        <Route path="/settings" element={<ModuleRoute module={MODULES.PROFILE} title="Settings"><Settings /></ModuleRoute>} />
                                        <Route path="/modal-test" element={<ModalTest />} />
                                        <Route path="/create-broker" element={<PermissionGate permission={PERMISSIONS.BROKERS_CREATE} fallback={<AccessDenied title="Create Broker" />}><CreateBroker /></PermissionGate>} />
                                        <Route path="/brokers/:brokerId/bills" element={<ModuleRoute module={MODULES.BROKERS} title="Bills"><BrokerBills /></ModuleRoute>} />
                                        <Route path="/brokers/:brokerId/exchange-data" element={<ModuleRoute module={MODULES.BROKERS} title="Exchange Data"><BrokerExchange /></ModuleRoute>} />
                                        <Route path="/settlement-weeks" element={<ModuleRoute module={MODULES.SETTLEMENT_WEEKS} title="Settlement Weeks"><SettlementWeeks /></ModuleRoute>} />
                                        <Route path="/brokers/telegram-broadcasts" element={<ModuleRoute module={MODULES.TELEGRAM_BROADCASTS} title="Telegram Broadcasts"><TelegramBroadcasts /></ModuleRoute>} />
                                        <Route path="/broker-activity" element={<ModuleRoute module={MODULES.BROKER_ACTIVITY} title="Brokers Activity"><BrokerActivity /></ModuleRoute>} />
                                        <Route path="/tutorials" element={<ModuleRoute module={MODULES.TUTORIALS} title="Tutorials"><Tutorials /></ModuleRoute>} />
                                    </Routes>
                                </motion.div>
                            </Layout>
                        </ProtectedRoute>
                    } />
                </Routes>
                </Suspense>
            </AnimatePresence>

            <Toaster
                position="top-right"
                toastOptions={{
                    duration: 4000,
                    style: {
                        background: '#ffffff',
                        color: '#0f172a',
                        borderRadius: '10px',
                        border: '1px solid #e2e8f0',
                        boxShadow: '0 4px 16px rgba(0, 0, 0, 0.08)',
                        fontSize: '14px',
                        fontWeight: '500',
                    },
                    success: {
                        iconTheme: {
                            primary: '#1d4ed8',
                            secondary: '#fff',
                        },
                    },
                    error: {
                        iconTheme: {
                            primary: '#ef4444',
                            secondary: '#fff',
                        },
                    },
                }}
            />
        </PermissionProvider>
    )
}

export default App

