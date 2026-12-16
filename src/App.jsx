import { lazy, Suspense } from 'react';
import { Toaster } from "@/components/ui/toaster"
import { Toaster as SonnerToaster } from "@/components/ui/sonner"
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClientInstance } from '@/lib/query-client'
import { BrowserRouter as Router, Route, Routes, Navigate, useLocation } from 'react-router-dom';
import PageNotFound from './lib/PageNotFound';
import { AuthProvider, useAuth } from '@/lib/AuthContext';
import ProtectedRoute from '@/components/ProtectedRoute';
import UserNotRegisteredError from '@/components/UserNotRegisteredError';
import ScrollToTop from './components/ScrollToTop';
import Layout from '@/components/Layout';
import CoachLayout from '@/components/CoachLayout';
import Dashboard from '@/pages/Dashboard';
import Setup from '@/pages/Setup';
const DailyFocus = lazy(() => import('@/pages/DailyFocus'));
const Goals = lazy(() => import('@/pages/Goals'));
const LogRound = lazy(() => import('@/pages/LogRound'));
const Rounds = lazy(() => import('@/pages/Rounds'));
const RoundDetail = lazy(() => import('@/pages/RoundDetail'));
const MentalGym = lazy(() => import('@/pages/MentalGym'));
const Journal = lazy(() => import('@/pages/Journal'));
const Coaching = lazy(() => import('@/pages/Coaching'));
const Booking = lazy(() => import('@/pages/Booking'));
const InviteCoachParent = lazy(() => import('@/pages/InviteCoachParent'));
const Roster = lazy(() => import('@/pages/parent-coach/Roster'));
const PlayerDashboard = lazy(() => import('@/pages/parent-coach/PlayerDashboard'));
const GymEditor = lazy(() => import('@/pages/admin/GymEditor'));
import Pricing from '@/pages/Pricing';
import Login from '@/pages/Login';
import Register from '@/pages/Register';
const ForgotPassword = lazy(() => import('@/pages/ForgotPassword'));
const ResetPassword = lazy(() => import('@/pages/ResetPassword'));
const Support = lazy(() => import('@/pages/Support'));
const AccountSettings = lazy(() => import('@/pages/AccountSettings'));
const Billing = lazy(() => import('@/pages/Billing'));
const PrivacyPolicy = lazy(() => import('@/pages/PrivacyPolicy'));
const TermsOfService = lazy(() => import('@/pages/TermsOfService'));

const RouteFallback = () => (
  <div className="fixed inset-0 flex items-center justify-center">
    <div className="w-8 h-8 border-4 border-slate-200 border-t-slate-800 rounded-full animate-spin"></div>
  </div>
);

const AUTH_ROUTES = ['/login', '/register', '/forgot-password', '/reset-password'];

const AuthenticatedApp = () => {
  const { isLoadingAuth, isLoadingPublicSettings, authError, navigateToLogin } = useAuth();
  const location = useLocation();
  const isAuthRoute = AUTH_ROUTES.some(route => location.pathname.startsWith(route));

  // Show loading spinner while checking app public settings or auth
  if (isLoadingPublicSettings || isLoadingAuth) {
    return (
      <div className="fixed inset-0 flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-slate-200 border-t-slate-800 rounded-full animate-spin"></div>
      </div>
    );
  }

  // Handle authentication errors — but allow access to auth pages (login, register, etc.)
  if (authError && !isAuthRoute) {
    if (authError.type === 'user_not_registered') {
      return <UserNotRegisteredError />;
    } else if (authError.type === 'auth_required') {
      // Redirect to login automatically
      navigateToLogin();
      return null;
    }
  }

  // Render the main app
  return (
    <Suspense fallback={<RouteFallback />}>
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/setup" element={<Setup />} />
      <Route path="/pricing" element={<Pricing />} />
      <Route path="/privacy" element={<PrivacyPolicy />} />
      <Route path="/terms" element={<TermsOfService />} />
      {/* Support, Settings & Billing — accessible to all authenticated users */}
      <Route element={<ProtectedRoute unauthenticatedElement={<Navigate to="/login" replace />} />}>
        <Route path="/support" element={<Support />} />
        <Route path="/settings" element={<AccountSettings />} />
        <Route path="/billing" element={<Billing />} />
      </Route>
      {/* Paid player features — active or trialing subscription required */}
      <Route element={<ProtectedRoute access="subscriber" unauthenticatedElement={<Navigate to="/login" replace />} />}>
        <Route element={<Layout />}>
          <Route path="/" element={<Dashboard />} />
          <Route path="/focus" element={<DailyFocus />} />
          <Route path="/goals" element={<Goals />} />
          <Route path="/log-round" element={<LogRound />} />
          <Route path="/rounds" element={<Rounds />} />
          <Route path="/round/:roundId" element={<RoundDetail />} />
          <Route path="/mental-gym" element={<MentalGym />} />
          <Route path="/journal" element={<Journal />} />
          <Route path="/invite" element={<InviteCoachParent />} />
        </Route>
      </Route>
      {/* Coaching sessions are a separate one-time purchase */}
      <Route element={<ProtectedRoute access="member" unauthenticatedElement={<Navigate to="/login" replace />} />}>
        <Route element={<Layout />}>
          <Route path="/coaching" element={<Coaching />} />
          <Route path="/booking" element={<Booking />} />
        </Route>
      </Route>
      {/* Coach / Parent routes */}
      <Route element={<ProtectedRoute access="coachParent" unauthenticatedElement={<Navigate to="/login" replace />} />}>
        <Route element={<CoachLayout />}>
          <Route path="/roster" element={<Roster />} />
          <Route path="/player/:playerId" element={<PlayerDashboard />} />
        </Route>
      </Route>
      {/* Admin-only routes */}
      <Route element={<ProtectedRoute access="admin" unauthenticatedElement={<Navigate to="/login" replace />} />}>
        <Route element={<Layout />}>
          <Route path="/gym-editor" element={<GymEditor />} />
        </Route>
      </Route>
      <Route path="*" element={<PageNotFound />} />
    </Routes>
    </Suspense>
  );
};


function App() {

  return (
    <AuthProvider>
      <QueryClientProvider client={queryClientInstance}>
        <Router>
          <ScrollToTop />
          <AuthenticatedApp />
        </Router>
        <Toaster />
        {/* Pages show messages with sonner's toast(); this renders them. */}
        <SonnerToaster position="top-center" richColors closeButton />
      </QueryClientProvider>
    </AuthProvider>
  )
}

export default App