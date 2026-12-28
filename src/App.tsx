import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { AccountDetail, type SavedOrder } from './components/AccountDetail';
import { AdminDashboard } from './components/AdminDashboard';
import { BackgroundAudio } from './components/BackgroundAudio';
import { EscrowCheckoutModal } from './components/EscrowCheckoutModal';
import { Footer } from './components/Footer';
import { Header, type ActiveRoute } from './components/Header';
import { HomeCatalog } from './components/HomeCatalog';
import { PageReloadSkeleton } from './components/PageSkeleton';
import { RulesPage } from './components/RulesPage';
import { SoldOutPage } from './components/SoldOutPage';
import { VerifiedReviewsPage } from './components/VerifiedReviewsPage';
import { WaterBackdrop } from './components/WaterBackdrop';
import { ACCOUNTS } from './data/accounts';
import { DEFAULT_RULES_CONFIG } from './data/defaultRules';
import { auth, isUserAdmin } from './lib/firebase';
import {
  subscribeAccounts,
  subscribePublishedReviews,
  subscribeRulesConfig,
} from './lib/storeDb';
import type { AccountReview, FreeFireAccount, StoreRulesConfig } from './shared/types';

const ORDERS_STORAGE_KEY = 'ff_store_escrow_orders';

function parseLocation(): {
  route: ActiveRoute;
  accountId: string;
  section: 'reviews' | 'escrow' | 'handoff' | null;
} {
  const pathname = window.location.pathname.replace(/\/+$/, '') || '/';
  const hash = window.location.hash.replace(/^#/, '');

  if (pathname === '/admin' || pathname.startsWith('/admin/') || hash.startsWith('/admin')) {
    return { route: 'admin', accountId: ACCOUNTS[0].id, section: null };
  }
  if (pathname === '/sold-out' || pathname.startsWith('/sold-out/') || hash.startsWith('/sold-out')) {
    return { route: 'sold-out', accountId: ACCOUNTS[0].id, section: null };
  }
  if (pathname === '/reviews' || pathname.startsWith('/reviews/') || hash === '/reviews' || hash === 'reviews') {
    return { route: 'reviews', accountId: ACCOUNTS[0].id, section: null };
  }
  if (pathname === '/rules' || pathname.startsWith('/rules/') || hash === '/rules' || hash === 'rules') {
    return { route: 'rules', accountId: ACCOUNTS[0].id, section: null };
  }
  if (pathname.startsWith('/account/')) {
    const id = pathname.replace('/account/', '').split('/')[0]?.trim();
    return { route: 'detail', accountId: id || ACCOUNTS[0].id, section: null };
  }
  if (hash.startsWith('/account/')) {
    const [pathPart, sectionPart] = hash.split('#');
    const id = pathPart.replace('/account/', '').trim();
    const section =
      sectionPart === 'reviews'
        ? 'reviews'
        : sectionPart === 'whatsapp-handoff'
          ? 'handoff'
          : null;
    return { route: 'detail', accountId: id || ACCOUNTS[0].id, section };
  }
  if (hash === '/handoff' || hash === 'handoff') {
    return { route: 'catalog', accountId: ACCOUNTS[0].id, section: 'handoff' };
  }
  return { route: 'catalog', accountId: ACCOUNTS[0].id, section: null };
}

function loadSavedOrders(): Record<string, SavedOrder> {
  try {
    const raw = window.localStorage.getItem(ORDERS_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, SavedOrder>) : {};
  } catch {
    return {};
  }
}

export default function App() {
  const initial = parseLocation();
  const [route, setRoute] = useState<ActiveRoute>(initial.route);
  const [selectedAccountId, setSelectedAccountId] = useState<string>(initial.accountId);
  const [activeSection, setActiveSection] = useState<'reviews' | 'escrow' | 'handoff' | null>(
    initial.section
  );
  const [pendingScrollId, setPendingScrollId] = useState<string | null>(null);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [savedOrders, setSavedOrders] = useState<Record<string, SavedOrder>>(loadSavedOrders);

  // Permanent real-time Firebase Firestore store state
  const [accounts, setAccounts] = useState<FreeFireAccount[]>(ACCOUNTS);
  const [reviews, setReviews] = useState<AccountReview[]>([]);
  const [rulesConfig, setRulesConfig] = useState<StoreRulesConfig>(DEFAULT_RULES_CONFIG);
  const [isLoading, setIsLoading] = useState(true);
  const [bootSkeleton, setBootSkeleton] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setBootSkeleton(false);
    }, 650);
    return () => window.clearTimeout(timer);
  }, []);

  // Layer 1: Firebase Owner Auth state (strictly verified owner email)
  // Layer 2: adminToken is held in React memory ONLY after private Admin Password verification
  const [authReady, setAuthReady] = useState(false);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminActor, setAdminActor] = useState<string | null>(null);
  const [signedInEmail, setSignedInEmail] = useState<string | null>(null);
  const [ownerAllowed, setOwnerAllowed] = useState(false);
  const [ownerEmailVerified, setOwnerEmailVerified] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      try {
        if (!user) {
          setAdminToken(null);
          setAdminActor(null);
          setSignedInEmail(null);
          setOwnerAllowed(false);
          setOwnerEmailVerified(false);
          return;
        }
        setSignedInEmail(user.email || null);
        setOwnerEmailVerified(Boolean(user.emailVerified));
        const allowed = await isUserAdmin(user);
        setOwnerAllowed(allowed);
        if (!allowed) {
          setAdminToken(null);
          setAdminActor(null);
        }
      } catch (err) {
        console.error('Auth state verification failed:', err);
        setOwnerAllowed(false);
        setAdminToken(null);
        setAdminActor(null);
      } finally {
        setAuthReady(true);
      }
    });
    return unsubscribe;
  }, []);

  // Live Firestore subscriptions for permanent storefront data
  useEffect(() => {
    setIsLoading(true);
    setLoadError(null);
    let unsubAccounts: (() => void) | undefined;
    let unsubReviews: (() => void) | undefined;
    let unsubRules: (() => void) | undefined;

    try {
      unsubAccounts = subscribeAccounts(
        false,
        (nextAccounts) => {
          setAccounts(nextAccounts);
          setIsLoading(false);
          setLoadError(null);
        },
        () => {
          // Cloud store not yet initialized by admin — keep defaults until first admin login initializes it
          setIsLoading(false);
        },
        (err) => {
          setLoadError(
            err instanceof Error ? err.message : 'Could not load accounts from cloud storage.'
          );
          setIsLoading(false);
        }
      );
      unsubReviews = subscribePublishedReviews((nextReviews) => {
        setReviews(nextReviews);
      });
      unsubRules = subscribeRulesConfig((nextRules) => {
        setRulesConfig(nextRules);
      });
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Could not connect to permanent cloud storage.'
      );
      setIsLoading(false);
    }

    return () => {
      unsubAccounts?.();
      unsubReviews?.();
      unsubRules?.();
    };
  }, [retryKey]);

  const selectedAccount = accounts.find((acc) => acc.id === selectedAccountId) ?? accounts[0];
  const currentOrder = selectedAccount ? (savedOrders[selectedAccount.id] ?? null) : null;

  useEffect(() => {
    const handleLocationChange = () => {
      const next = parseLocation();
      setRoute(next.route);
      if (next.accountId) setSelectedAccountId(next.accountId);
      setActiveSection(next.section);
    };
    window.addEventListener('popstate', handleLocationChange);
    window.addEventListener('hashchange', handleLocationChange);
    return () => {
      window.removeEventListener('popstate', handleLocationChange);
      window.removeEventListener('hashchange', handleLocationChange);
    };
  }, []);

  useEffect(() => {
    if (route === 'admin') {
      document.title = 'Admin Portal — Deep and Musu X FF Store';
    } else if (route === 'sold-out') {
      document.title = 'Sold Out IDs — Deep and Musu X FF Store';
    } else if (route === 'reviews') {
      document.title = 'Verified Reviews — Deep and Musu X FF Store';
    } else if (route === 'rules') {
      document.title = 'Rules & Regulations — DIP & MUSU X FF Store';
    } else if (route === 'catalog') {
      document.title = 'Deep and Musu X FF Store — Verified Free Fire Account Marketplace';
    } else if (selectedAccount) {
      document.title = `${selectedAccount.title} — Deep and Musu X FF Store`;
    }
  }, [route, selectedAccount]);

  useEffect(() => {
    if (!pendingScrollId) return;
    const timer = window.setTimeout(() => {
      const el = document.getElementById(pendingScrollId);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      setPendingScrollId(null);
    }, 80);
    return () => window.clearTimeout(timer);
  }, [route, pendingScrollId, selectedAccountId]);

  const pushPath = (nextPath: string) => {
    if (window.location.pathname + window.location.hash !== nextPath) {
      window.history.pushState(null, '', nextPath);
    }
  };

  const navigateToCatalog = useCallback(() => {
    setRoute('catalog');
    setActiveSection(null);
    setCheckoutOpen(false);
    pushPath('/');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const navigateToSection = useCallback(
    (section: 'reviews' | 'escrow' | 'handoff') => {
      setCheckoutOpen(false);
      setActiveSection(section);
      if (route === 'detail') {
        const target = section === 'reviews' ? 'reviews' : 'whatsapp-handoff';
        setPendingScrollId(target);
      } else {
        setRoute('catalog');
        pushPath(`/#${section === 'reviews' ? 'reviews' : 'handoff'}`);
        setPendingScrollId(section === 'reviews' ? 'reviews' : 'handoff');
      }
    },
    [route]
  );

  const navigateToAccount = useCallback(
    (accountId: string, openModal = false) => {
      const target = accounts.find((a) => a.id === accountId);
      setSelectedAccountId(accountId);
      setRoute('detail');
      setActiveSection(null);
      pushPath(`/account/${accountId}`);
      setCheckoutOpen(openModal && target?.status !== 'Sold');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [accounts]
  );

  const navigateToReviews = useCallback(() => {
    setRoute('reviews');
    setActiveSection(null);
    setCheckoutOpen(false);
    pushPath('/reviews');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const navigateToRules = useCallback(() => {
    setRoute('rules');
    setActiveSection(null);
    setCheckoutOpen(false);
    pushPath('/rules');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const navigateToSoldOut = useCallback(() => {
    setRoute('sold-out');
    setActiveSection(null);
    setCheckoutOpen(false);
    pushPath('/sold-out');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const navigateToAdmin = useCallback((accountId?: string) => {
    if (accountId) setSelectedAccountId(accountId);
    setRoute('admin');
    setActiveSection(null);
    setCheckoutOpen(false);
    pushPath('/admin');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const soldOutCount = accounts.filter((acc) => acc.status === 'Sold').length;

  const handleConfirmOrder = useCallback(
    (order: SavedOrder) => {
      if (!selectedAccount) return;
      setSavedOrders((prev) => {
        const next = { ...prev, [selectedAccount.id]: order };
        try {
          window.localStorage.setItem(ORDERS_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // Ignore storage quota errors cleanly.
        }
        return next;
      });
      setCheckoutOpen(false);
      setActiveSection('handoff');
      setPendingScrollId('whatsapp-handoff');
    },
    [selectedAccount]
  );

  const handleAccountUpdated = useCallback((updated: FreeFireAccount) => {
    setAccounts((prev) => {
      const exists = prev.some((acc) => acc.id === updated.id);
      if (!exists) return [updated, ...prev];
      return prev.map((acc) => (acc.id === updated.id ? updated : acc));
    });
  }, []);

  const handleReviewSubmitted = useCallback((newReview: AccountReview) => {
    setReviews((prev) => {
      if (prev.some((r) => r.id === newReview.id)) return prev;
      return [newReview, ...prev];
    });
  }, []);

  const handleAuthChange = useCallback(
    (newToken: string | null, newActor: string | null, shouldSignOut = false) => {
      setAdminToken(newToken);
      setAdminActor(newActor);
      if (shouldSignOut && auth.currentUser) {
        setOwnerAllowed(false);
        void signOut(auth);
      }
    },
    []
  );

  return (
    <div className="min-h-screen flex flex-col gaming-canvas text-text-primary font-body relative">
      <WaterBackdrop />
      <div className="relative z-10 min-h-screen flex flex-col">
        <Header
          activeRoute={route}
          activeSection={activeSection}
          adminAuthenticated={Boolean(adminToken)}
          soldOutCount={soldOutCount}
          onNavigateCatalog={navigateToCatalog}
          onNavigateReviews={navigateToReviews}
          onNavigateRules={navigateToRules}
          onNavigateSection={navigateToSection}
          onNavigateSoldOut={navigateToSoldOut}
          onNavigateAdmin={() => navigateToAdmin()}
        />

        {route === 'catalog' && (
          <HomeCatalog
            accounts={accounts}
            reviews={reviews}
            isLoading={isLoading || bootSkeleton}
            error={loadError}
            onRetry={() => {
              setBootSkeleton(true);
              window.setTimeout(() => setBootSkeleton(false), 650);
              setRetryKey((k) => k + 1);
            }}
            onSelectAccount={(id) => navigateToAccount(id, false)}
            onQuickPurchase={(id) => navigateToAccount(id, true)}
            onNavigateSoldOut={navigateToSoldOut}
            onReviewSubmitted={handleReviewSubmitted}
          />
        )}

        {route === 'reviews' && (
          bootSkeleton ? (
            <PageReloadSkeleton />
          ) : (
            <VerifiedReviewsPage
              reviews={reviews}
              onBackToCatalog={navigateToCatalog}
              onReviewSubmitted={handleReviewSubmitted}
            />
          )
        )}

        {route === 'rules' && (
          bootSkeleton ? (
            <PageReloadSkeleton />
          ) : (
            <RulesPage rulesConfig={rulesConfig} onBackToCatalog={navigateToCatalog} />
          )
        )}

        {route === 'sold-out' && (
          bootSkeleton ? (
            <PageReloadSkeleton />
          ) : (
            <SoldOutPage
              accounts={accounts}
              reviews={reviews}
              onBackToCatalog={navigateToCatalog}
              onSelectAccount={(id) => navigateToAccount(id, false)}
              onReviewSubmitted={handleReviewSubmitted}
            />
          )
        )}

        {route === 'detail' && selectedAccount && (
          bootSkeleton ? (
            <PageReloadSkeleton />
          ) : (
            <AccountDetail
              account={selectedAccount}
              reviews={reviews}
              savedOrder={currentOrder}
              onBack={navigateToCatalog}
              onOpenCheckout={() => setCheckoutOpen(true)}
              onReviewSubmitted={handleReviewSubmitted}
            />
          )
        )}

        {route === 'admin' && (
          <AdminDashboard
            accounts={accounts}
            reviews={reviews}
            rulesConfig={rulesConfig}
            initialAccountId={selectedAccountId}
            authReady={authReady}
            signedInEmail={signedInEmail}
            ownerAllowed={ownerAllowed}
            ownerEmailVerified={ownerEmailVerified}
            onOwnerVerifiedChange={(allowed, email, verified) => {
              setOwnerAllowed(allowed);
              setSignedInEmail(email);
              setOwnerEmailVerified(verified);
            }}
            token={adminToken}
            actor={adminActor}
            onAuthChange={handleAuthChange}
            onAccountUpdated={handleAccountUpdated}
            onRulesUpdated={(updated) => setRulesConfig(updated)}
            onCatalogChanged={() => setRetryKey((k) => k + 1)}
            onBackToCatalog={navigateToCatalog}
          />
        )}

        <Footer
          onNavigateCatalog={navigateToCatalog}
          onNavigateDetail={() => navigateToAccount(selectedAccount?.id || accounts[0]?.id || '')}
          onNavigateHandoff={() => navigateToSection('handoff')}
        />

        {checkoutOpen && route === 'detail' && selectedAccount && (selectedAccount.status !== 'Sold' || currentOrder) && (
          <EscrowCheckoutModal
            account={selectedAccount}
            existingOrder={currentOrder}
            onClose={() => {
              setCheckoutOpen(false);
              if (currentOrder) {
                setActiveSection('handoff');
                setPendingScrollId('whatsapp-handoff');
              }
            }}
            onConfirmOrder={handleConfirmOrder}
          />
        )}
      </div>
      <BackgroundAudio />
    </div>
  );
}
