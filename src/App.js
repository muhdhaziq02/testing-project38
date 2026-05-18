import React, { useEffect, useMemo, useState } from 'react';
import { ThemeProvider } from '@mui/material/styles';
import CssBaseline from '@mui/material/CssBaseline';
import { Alert, Box, CircularProgress, Stack, Typography } from '@mui/material';
import theme from './theme';
import { supabase } from './supabaseClient';
import Login from './components/Login';
import AppShell from './components/AppShell';
import DashboardHome from './components/DashboardHome';
import UserManagement from './components/UserManagement';
import InventoryManagement from './components/InventoryManagement';
import StaffOrders from './components/StaffOrders';
import ForecastingModule from './components/ForecastingModule';
import ProductPriceComparison from './components/ProductPriceComparison';
import ReportManagement from './components/ReportManagement';
import AuthorizedResellerCatalog from './components/AuthorizedResellerCatalog';
import AuthorizedResellerOrders from './components/AuthorizedResellerOrders';
import PersonalInformation from './components/PersonalInformation';
import { getDashboardStats, getProfileById } from './lib/supabaseApi';

const DEFAULT_PAGE_BY_ROLE = {
  admin: 'dashboard',
  staff: 'dashboard',
  authorized_reseller: 'dashboard',
};
const PAGE_STORAGE_KEY = 'smart_inventory_current_page';
const PROFILE_STORAGE_KEY = 'smart_inventory_profile';

function getPagesForRole(role) {
  if (role === 'admin') {
    return ['dashboard', 'profile', 'users'];
  }

  if (role === 'staff') {
    return ['dashboard', 'profile', 'inventory', 'orders', 'forecasting', 'price-comparison', 'reports'];
  }

  if (role === 'authorized_reseller') {
    return ['dashboard', 'profile', 'catalog', 'orders'];
  }

  return ['dashboard'];
}

function getStoredPage() {
  return window.localStorage.getItem(PAGE_STORAGE_KEY) || 'dashboard';
}

function getStoredProfile() {
  try {
    const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (error) {
    return null;
  }
}

function withTimeout(promise, timeoutMs, message) {
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      window.setTimeout(() => reject(new Error(message)), timeoutMs);
    }),
  ]);
}

function App() {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [bootstrapped, setBootstrapped] = useState(false);
  const [authError, setAuthError] = useState('');
  const [currentPage, setCurrentPage] = useState(getStoredPage);
  const [stats, setStats] = useState({
    totalUsers: 0,
    totalPendingUsers: 0,
    totalProducts: 0,
    lowStockItems: 0,
    totalOrders: 0,
    pendingOrders: 0,
    approvedOrders: 0,
    totalOrderValue: 0,
  });

  const loadProfile = async (currentSession) => {
    if (!currentSession?.user?.id) {
      setSession(null);
      setProfile(null);
      return { ok: false, reason: 'no-session' };
    }

    const nextProfile = await withTimeout(
      getProfileById(currentSession.user.id),
      2500,
      'Supabase took too long to return your profile. Please refresh and try again.',
    );

    if (!nextProfile) {
      setSession(null);
      setProfile(null);
      setAuthError('Unable to find your profile. Please contact the admin.');
      return { ok: false, reason: 'missing-profile' };
    }

    if (nextProfile.role !== 'admin' && !nextProfile.is_verified) {
      setSession(null);
      setProfile(null);
      setAuthError(
        nextProfile.role === 'staff'
          ? 'Your staff account is waiting for admin approval.'
          : 'Your account is not active right now. Please contact the admin.',
      );
      return { ok: false, reason: 'not-verified' };
    }

    setSession(currentSession);
    setProfile(nextProfile);
    window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(nextProfile));
    setCurrentPage((previousPage) => {
      const allowedPages = getPagesForRole(nextProfile.role);
      const storedPage = getStoredPage();

      if (allowedPages.includes(previousPage)) {
        return previousPage;
      }

      if (allowedPages.includes(storedPage)) {
        return storedPage;
      }

      return DEFAULT_PAGE_BY_ROLE[nextProfile.role] || 'dashboard';
    });
    setAuthError('');
    return { ok: true, reason: 'authenticated' };
  };

  useEffect(() => {
    let isMounted = true;

    const bootstrap = async () => {
      try {
        setLoading(true);
        const {
          data: { session: initialSession },
        } = await supabase.auth.getSession();

        if (isMounted) {
          const cachedProfile = getStoredProfile();

          if (
            initialSession?.user?.id &&
            cachedProfile?.id === initialSession.user.id &&
            cachedProfile?.role
          ) {
            setSession(initialSession);
            setProfile(cachedProfile);
            setCurrentPage((previousPage) => {
              const allowedPages = getPagesForRole(cachedProfile.role);
              const storedPage = getStoredPage();

              if (allowedPages.includes(previousPage)) {
                return previousPage;
              }

              if (allowedPages.includes(storedPage)) {
                return storedPage;
              }

              return DEFAULT_PAGE_BY_ROLE[cachedProfile.role] || 'dashboard';
            });
            setLoading(false);
          }

          await loadProfile(initialSession);
        }
      } catch (error) {
        if (isMounted) {
          setSession(null);
          setProfile(null);
          setAuthError(error.message || 'Failed to restore your session.');
        }
      } finally {
        if (isMounted) {
          setLoading(false);
          setBootstrapped(true);
        }
      }
    };

    bootstrap();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, nextSession) => {
      if (!isMounted) {
        return;
      }

      if (event === 'INITIAL_SESSION') {
        return;
      }

      if (event === 'SIGNED_OUT') {
        setSession(null);
        setProfile(null);
        setCurrentPage('dashboard');
        window.localStorage.removeItem(PAGE_STORAGE_KEY);
        window.localStorage.removeItem(PROFILE_STORAGE_KEY);
        setAuthError('');
        setLoading(false);
        return;
      }

      if (event === 'TOKEN_REFRESHED') {
        setSession(nextSession);
        return;
      }

      try {
        const isSameUser = nextSession?.user?.id && nextSession.user.id === session?.user?.id;

        if (!bootstrapped || !isSameUser) {
          setLoading(true);
        }

        const result = await loadProfile(nextSession);

        if (result && !result.ok && nextSession) {
          window.setTimeout(() => {
            supabase.auth.signOut();
          }, 0);
        }
      } catch (error) {
        setSession(null);
        setProfile(null);
        setAuthError(error.message || 'Authentication error.');
      } finally {
        if (!bootstrapped || nextSession?.user?.id !== session?.user?.id) {
          setLoading(false);
        }
      }
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, [bootstrapped, session?.user?.id]);

  useEffect(() => {
    if (!loading) {
      return undefined;
    }

    const timeoutId = window.setTimeout(() => {
      setLoading(false);
      setSession(null);
      setProfile(null);
      setAuthError('The app took too long to load your session. Please sign in again.');
    }, 12000);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [loading]);

  useEffect(() => {
    const loadStats = async () => {
      if (!profile?.id || !profile?.role) {
        return;
      }

      const nextStats = await getDashboardStats(profile.role, profile.id);
      setStats(nextStats);
    };

    loadStats();
  }, [profile]);

  useEffect(() => {
    if (!profile?.role) {
      return;
    }

    const allowedPages = getPagesForRole(profile.role);
    if (allowedPages.includes(currentPage)) {
      window.localStorage.setItem(PAGE_STORAGE_KEY, currentPage);
    }
  }, [currentPage, profile]);

  const pages = useMemo(() => {
    if (!profile?.role) {
      return [];
    }

    if (profile.role === 'admin') {
      return [
        { id: 'dashboard', label: 'Dashboard', icon: 'dashboard' },
        { id: 'profile', label: 'My Information', icon: 'profile' },
        { id: 'users', label: 'User Management', icon: 'people' },
      ];
    }

    if (profile.role === 'staff') {
      return [
        { id: 'dashboard', label: 'Dashboard', icon: 'dashboard' },
        { id: 'profile', label: 'My Information', icon: 'profile' },
        { id: 'inventory', label: 'Inventory', icon: 'inventory' },
        { id: 'orders', label: 'Authorized Reseller Orders', icon: 'orders' },
        { id: 'forecasting', label: 'Forecasting', icon: 'forecasting' },
        { id: 'price-comparison', label: 'Price Comparison', icon: 'forecasting' },
        { id: 'reports', label: 'Reports', icon: 'reports' },
      ];
    }

    return [
      { id: 'dashboard', label: 'Dashboard', icon: 'dashboard' },
      { id: 'profile', label: 'My Information', icon: 'profile' },
      { id: 'catalog', label: 'Place Order', icon: 'inventory' },
      { id: 'orders', label: 'My Orders', icon: 'orders' },
    ];
  }, [profile]);

  const refreshProfile = async () => {
    if (!session?.user?.id) {
      return;
    }
    const nextProfile = await getProfileById(session.user.id);
    setProfile(nextProfile);
  };

  const refreshStats = async () => {
    if (!profile?.id || !profile?.role) {
      return;
    }
    const nextStats = await getDashboardStats(profile.role, profile.id);
    setStats(nextStats);
  };

  const renderPage = () => {
    if (!profile) {
      return null;
    }

    if (currentPage === 'dashboard') {
      return <DashboardHome profile={profile} stats={stats} setCurrentPage={setCurrentPage} />;
    }

    if (currentPage === 'profile') {
      return <PersonalInformation profile={profile} />;
    }

    if (profile.role === 'admin' && currentPage === 'users') {
      return <UserManagement onUsersChanged={refreshStats} />;
    }

    if (profile.role === 'staff' && currentPage === 'inventory') {
      return <InventoryManagement profile={profile} onInventoryChanged={refreshStats} />;
    }

    if (profile.role === 'staff' && currentPage === 'orders') {
      return <StaffOrders profile={profile} onOrdersChanged={refreshStats} />;
    }

    if (profile.role === 'staff' && currentPage === 'forecasting') {
      return <ForecastingModule profile={profile} onOpenPriceComparison={() => setCurrentPage('price-comparison')} />;
    }

    if (profile.role === 'staff' && currentPage === 'price-comparison') {
      return <ProductPriceComparison />;
    }

    if (profile.role === 'staff' && currentPage === 'reports') {
      return <ReportManagement />;
    }

    if (profile.role === 'authorized_reseller' && currentPage === 'catalog') {
      return <AuthorizedResellerCatalog profile={profile} onOrdersChanged={refreshStats} />;
    }

    if (profile.role === 'authorized_reseller' && currentPage === 'orders') {
      return <AuthorizedResellerOrders profile={profile} onOrdersChanged={refreshStats} />;
    }

    return <DashboardHome profile={profile} stats={stats} setCurrentPage={setCurrentPage} />;
  };

  if (loading) {
    return (
      <ThemeProvider theme={theme}>
        <CssBaseline />
        <Stack minHeight="100vh" alignItems="center" justifyContent="center" spacing={2}>
          <CircularProgress />
          <Typography color="text.secondary">Loading Smart Inventory System...</Typography>
        </Stack>
      </ThemeProvider>
    );
  }

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      {!session || !profile ? (
        <Login globalError={authError} setGlobalError={setAuthError} onRegistered={refreshProfile} />
      ) : (
        <AppShell
          currentPage={currentPage}
          setCurrentPage={setCurrentPage}
          pages={pages}
          profile={profile}
          onLogout={() => supabase.auth.signOut()}
        >
          <Box sx={{ mb: 3 }}>
            <Alert severity="info" sx={{ display: profile.role === 'admin' ? 'none' : 'flex' }}>
              Signed in as {profile.role}. Verified access is active for {profile.full_name}.
            </Alert>
          </Box>
          {renderPage()}
        </AppShell>
      )}
    </ThemeProvider>
  );
}

export default App;
