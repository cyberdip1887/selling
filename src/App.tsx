import { useCallback, useEffect, useState } from 'react';
import { AccountDetail, type SavedOrder } from './components/AccountDetail';
import { AdminDashboard } from './components/AdminDashboard';
import { BackgroundAudio } from './components/BackgroundAudio';
import { EscrowCheckoutModal } from './components/EscrowCheckoutModal';
import { Footer } from './components/Footer';
import { Header, type ActiveRoute } from './components/Header';
import { HomeCatalog } from './components/HomeCatalog';
import { RulesPage } from './components/RulesPage';
import { SoldOutPage } from './components/SoldOutPage';
import { VerifiedReviewsPage } from './components/VerifiedReviewsPage';
import { WaterBackdrop } from './components/WaterBackdrop';
import { ACCOUNTS } from './data/accounts';
import { DEFAULT_RULES_CONFIG } from './data/defaultRules';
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

  // Live catalog backed by Express server API + real-time SSE updates
  const [accounts, setAccounts] = useState<FreeFireAccount[]>(ACCOUNTS);
  const [reviews, setReviews] = useState<AccountReview[]>([]);
  const [rulesConfig, setRulesConfig] = useState<StoreRulesConfig>(DEFAULT_RULES_CONFIG);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Admin auth token held strictly in memory (never localStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminActor, setAdminActor] = useState<string | null>(null);

  const loadCatalog = useCallback(async (silent = false) => {
    if (!silent) {
      setIsLoading(true);
      setLoadError(null);
    }
    try {
      const [accountsRes, rulesRes] = await Promise.all([
        fetch(`/api/accounts?_t=${Date.now()}`, { cache: 'no-store' }),
        fetch(`/api/rules?_t=${Date.now()}`, { cache: 'no-store' }).catch(() => null),
      ]);
      if (!accountsRes.ok) throw new Error('Server returned an error while fetching listings.');
      const data = (await accountsRes.json()) as {
        accounts?: FreeFireAccount[];
        reviews?: AccountReview[];
      };
      if (Array.isArray(data.accounts)) setAccounts(data.accounts);
      if (Array.isArray(data.reviews)) setReviews(data.reviews);
      if (rulesRes && rulesRes.ok) {
        const rulesData = (await rulesRes.json()) as { rulesConfig?: StoreRulesConfig };
        if (rulesData.rulesConfig) {
          const incoming = rulesData.rulesConfig;
          setRulesConfig((prev) =>
            JSON.stringify(prev) === JSON.stringify(incoming) ? prev : incoming
          );
        }
      }
    } catch (err) {
      if (!silent) {
        setLoadError(
          err instanceof Error ? err.message : 'Could not load accounts from the server.'
        );
      }
    } finally {
      if (!silent) setIsLoading(false);
    }
  }, []);

  const notifyStorefrontTabs = useCallback(() => {
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        const channel = new BroadcastChannel('ff_store_sync');
        channel.postMessage({ type: 'sync', ts: Date.now() });
        channel.close();
      }
    } catch {
      // BroadcastChannel optional
    }
  }, []);

  useEffect(() => {
    void loadCatalog(false);
  }, [loadCatalog]);

  // Real-time instant sync: SSE snapshots + BroadcastChannel cross-tab + focus + 5s visible fallback
  useEffect(() => {
    let source: EventSource | null = null;
    let channel: BroadcastChannel | null = null;

    if (typeof EventSource !== 'undefined') {
      try {
        source = new EventSource('/api/events');
        source.addEventListener('catalog_updated', (event) => {
          try {
            const payload = JSON.parse((event as MessageEvent<string>).data) as {
              accounts?: FreeFireAccount[];
            };
            if (Array.isArray(payload.accounts)) {
              setAccounts(payload.accounts);
              return;
            }
          } catch {
            // Fall back to direct refetch
          }
          void loadCatalog(true);
        });
        source.addEventListener('reviews_updated', (event) => {
          try {
            const payload = JSON.parse((event as MessageEvent<string>).data) as {
              reviews?: AccountReview[];
            };
            if (Array.isArray(payload.reviews)) {
              setReviews(payload.reviews);
              return;
            }
          } catch {
            // Fall back to direct refetch
          }
          void loadCatalog(true);
        });
        source.addEventListener('rules_updated', (event) => {
          try {
            const payload = JSON.parse((event as MessageEvent<string>).data) as {
              rulesConfig?: StoreRulesConfig;
            };
            if (payload.rulesConfig) {
              setRulesConfig(payload.rulesConfig);
              return;
            }
          } catch {
            // Fall back to direct refetch
          }
          void loadCatalog(true);
        });
        source.addEventListener('open', () => {
          void loadCatalog(true);
        });
      } catch {
        // Fallback poll handles reconnects
      }
    }

    if (typeof BroadcastChannel !== 'undefined') {
      try {
        channel = new BroadcastChannel('ff_store_sync');
        channel.onmessage = () => {
          void loadCatalog(true);
        };
      } catch {
        // Optional cross-tab acceleration
      }
    }

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        void loadCatalog(true);
      }
    };
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    const pollTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadCatalog(true);
      }
    }, 5000);

    return () => {
      source?.close();
      channel?.close();
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.clearInterval(pollTimer);
    };
  }, [loadCatalog]);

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

  const handleAuthChange = useCallback((newToken: string | null, newActor: string | null) => {
    setAdminToken(newToken);
    setAdminActor(newActor);
  }, []);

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
          isLoading={isLoading}
          error={loadError}
          onRetry={() => void loadCatalog(false)}
          onSelectAccount={(id) => navigateToAccount(id, false)}
          onQuickPurchase={(id) => navigateToAccount(id, true)}
          onNavigateSoldOut={navigateToSoldOut}
          onReviewSubmitted={handleReviewSubmitted}
        />
      )}

      {route === 'reviews' && (
        <VerifiedReviewsPage
          reviews={reviews}
          onBackToCatalog={navigateToCatalog}
          onReviewSubmitted={handleReviewSubmitted}
        />
      )}

      {route === 'rules' && (
        <RulesPage rulesConfig={rulesConfig} onBackToCatalog={navigateToCatalog} />
      )}

      {route === 'sold-out' && (
        <SoldOutPage
          accounts={accounts}
          reviews={reviews}
          onBackToCatalog={navigateToCatalog}
          onSelectAccount={(id) => navigateToAccount(id, false)}
          onReviewSubmitted={handleReviewSubmitted}
        />
      )}

      {route === 'detail' && selectedAccount && (
        <AccountDetail
          account={selectedAccount}
          reviews={reviews}
          savedOrder={currentOrder}
          onBack={navigateToCatalog}
          onOpenCheckout={() => setCheckoutOpen(true)}
          onReviewSubmitted={handleReviewSubmitted}
        />
      )}

      {route === 'admin' && (
        <AdminDashboard
          accounts={accounts}
          reviews={reviews}
          rulesConfig={rulesConfig}
          initialAccountId={selectedAccountId}
          token={adminToken}
          actor={adminActor}
          onAuthChange={handleAuthChange}
          onAccountUpdated={(updated) => {
            handleAccountUpdated(updated);
            notifyStorefrontTabs();
          }}
          onRulesUpdated={(updated) => {
            setRulesConfig(updated);
            notifyStorefrontTabs();
          }}
          onCatalogChanged={() => {
            void loadCatalog(true);
            notifyStorefrontTabs();
          }}
          onBackToCatalog={navigateToCatalog}
        />
      )}

      <Footer
        onNavigateCatalog={navigateToCatalog}
        onNavigateDetail={() => navigateToAccount(selectedAccount?.id || accounts[0]?.id || '')}
        onNavigateHandoff={() => navigateToSection('handoff')}
        onNavigateAdmin={() => navigateToAdmin()}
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
