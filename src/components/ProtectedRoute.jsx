import { useEffect, useRef, useState } from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '@/lib/AuthContext';
import UserNotRegisteredError from '@/components/UserNotRegisteredError';

const DefaultFallback = () => (
  <div className="fixed inset-0 flex items-center justify-center">
    <div className="w-8 h-8 border-4 border-slate-200 border-t-slate-800 rounded-full animate-spin"></div>
  </div>
);

const isAdmin = (u) => u?.role === 'admin';
const isCoachOrParent = (u) => u?.user_type === 'coach' || u?.user_type === 'parent';
const isSubscribed = (u) => u?.subscription_status === 'active' || u?.subscription_status === 'trialing';

// Where a signed-in user may go. These checks only shape navigation; the
// matching rules are enforced server-side by entity access rules and functions.
//   any         — any signed-in user
//   member      — finished setup (players, coaches, parents)
//   subscriber  — players with an active or trialing subscription (paid features)
//   coachParent — coach or parent accounts
//   admin       — app admins
function redirectFor(access, user) {
  if (access === 'any' || isAdmin(user)) return null;
  if (!user?.onboarded) return '/setup';
  if (access === 'admin') return '/';
  if (access === 'coachParent') return isCoachOrParent(user) ? null : '/';
  if (isCoachOrParent(user)) return '/roster';
  if (access === 'subscriber' && !isSubscribed(user)) return '/pricing';
  return null;
}

// Back from Stripe checkout, the payment webhook can land a few seconds after
// the user does. Re-check the account for a short while before sending them
// to the pricing page.
function AwaitSubscription({ fallback }) {
  const { checkUserAuth } = useAuth();
  const refresh = useRef(checkUserAuth);
  refresh.current = checkUserAuth;
  const [gaveUp, setGaveUp] = useState(false);
  useEffect(() => {
    let tries = 0;
    const timer = setInterval(() => {
      tries += 1;
      if (tries > 10) {
        clearInterval(timer);
        setGaveUp(true);
        return;
      }
      refresh.current({ silent: true });
    }, 3000);
    return () => clearInterval(timer);
  }, []);
  if (gaveUp) return <Navigate to="/pricing?checkout=pending" replace />;
  return fallback;
}

export default function ProtectedRoute({ fallback = <DefaultFallback />, unauthenticatedElement, access = 'any' }) {
  const { user, isAuthenticated, isLoadingAuth, authChecked, authError, checkUserAuth } = useAuth();

  useEffect(() => {
    if (!authChecked && !isLoadingAuth) {
      checkUserAuth();
    }
  }, [authChecked, isLoadingAuth, checkUserAuth]);

  if (isLoadingAuth || !authChecked) {
    return fallback;
  }

  if (authError) {
    if (authError.type === 'user_not_registered') {
      return <UserNotRegisteredError />;
    }
    return unauthenticatedElement;
  }

  if (!isAuthenticated) {
    return unauthenticatedElement;
  }

  const redirect = redirectFor(access, user);
  if (redirect === '/pricing' && new URLSearchParams(window.location.search).get('checkout') === 'success') {
    return <AwaitSubscription fallback={fallback} />;
  }
  if (redirect) return <Navigate to={redirect} replace />;

  return <Outlet />;
}
