import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Ban,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  EyeOff,
  History,
  KeyRound,
  Layers,
  Loader2,
  LogOut,
  MessageSquareText,
  RefreshCw,
  RotateCcw,
  ScrollText,
  ShieldCheck,
  Star,
  Trash2,
} from 'lucide-react';
import { formatCountdown, getSoldOutRemainingMs, getSoldTimestampMs } from '../shared/soldStatus';
import type {
  AccountReview,
  AdminStatusResponse,
  AuditLogEntry,
  FreeFireAccount,
  StoreRulesConfig,
} from '../shared/types';
import { AdminAccountEditor } from './AdminAccountEditor';
import { AdminRulesEditor } from './AdminRulesEditor';

interface AdminDashboardProps {
  accounts: FreeFireAccount[];
  reviews: AccountReview[];
  rulesConfig: StoreRulesConfig;
  initialAccountId: string;
  token: string | null;
  actor: string | null;
  onAuthChange: (token: string | null, actor: string | null) => void;
  onAccountUpdated: (updated: FreeFireAccount) => void;
  onRulesUpdated: (updated: StoreRulesConfig) => void;
  onCatalogChanged: () => void;
  onBackToCatalog: () => void;
}

type AdminTab = 'manage' | 'sold-out' | 'rules' | 'feedback' | 'audit';

export function AdminDashboard({
  accounts,
  reviews,
  rulesConfig,
  initialAccountId,
  token,
  actor,
  onAuthChange,
  onAccountUpdated,
  onRulesUpdated,
  onCatalogChanged,
  onBackToCatalog,
}: AdminDashboardProps) {
  const [adminStatus, setAdminStatus] = useState<AdminStatusResponse | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [authError, setAuthError] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [tab, setTab] = useState<AdminTab>('manage');
  const [adminAccounts, setAdminAccounts] = useState<FreeFireAccount[]>(accounts);
  const [adminReviews, setAdminReviews] = useState<AccountReview[]>(reviews);
  const [reviewsLoading, setReviewsLoading] = useState(false);
  const [reviewNotice, setReviewNotice] = useState<string | null>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [busyReviewId, setBusyReviewId] = useState<string | null>(null);
  const [confirmDeleteReviewId, setConfirmDeleteReviewId] = useState<string | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [soldNotice, setSoldNotice] = useState<string | null>(null);
  const [soldError, setSoldError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [copiedLink, setCopiedLink] = useState<'customer' | 'admin' | null>(null);
  const [selectedId, setSelectedId] = useState<string>(initialAccountId || accounts[0]?.id || '');

  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [rollingBackId, setRollingBackId] = useState<string | null>(null);

  const soldOutAccounts = adminAccounts
    .filter((acc) => acc.status === 'Sold')
    .sort((a, b) => (getSoldTimestampMs(b) ?? 0) - (getSoldTimestampMs(a) ?? 0));

  useEffect(() => {
    if (soldOutAccounts.length === 0) return;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [soldOutAccounts.length]);

  useEffect(() => {
    if (initialAccountId && accounts.some((a) => a.id === initialAccountId)) {
      setSelectedId(initialAccountId);
    }
  }, [initialAccountId, accounts]);

  const fetchAdminStatus = useCallback(
    async (silent = false) => {
      if (!silent) {
        setStatusLoading(true);
      }
      try {
        const headers: Record<string, string> = {};
        if (token) headers.Authorization = `Bearer ${token}`;
        const res = await fetch('/api/admin/status', { headers, cache: 'no-store' });
        if (!res.ok) throw new Error('Unable to check admin status.');
        const data = (await res.json()) as AdminStatusResponse;
        setAdminStatus(data);
        if (!data.authenticated && token) {
          onAuthChange(null, null);
        }
      } catch {
        if (!silent) {
          setAuthError('Could not connect to admin authentication service.');
        }
      } finally {
        if (!silent) {
          setStatusLoading(false);
        }
      }
    },
    [token, onAuthChange]
  );

  useEffect(() => {
    void fetchAdminStatus(Boolean(adminStatus));
  }, [fetchAdminStatus]); // eslint-disable-line react-hooks/exhaustive-deps

  const fetchAuditLogs = useCallback(async () => {
    if (!token) return;
    setAuditLoading(true);
    setAuditError(null);
    try {
      const res = await fetch('/api/admin/audit', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      if (res.status === 401) {
        onAuthChange(null, null);
        return;
      }
      if (!res.ok) throw new Error('Failed to load audit logs.');
      const data = (await res.json()) as { auditLogs: AuditLogEntry[] };
      setAuditLogs(data.auditLogs || []);
    } catch {
      // Quiet fallback handled by empty state
    } finally {
      setAuditLoading(false);
    }
  }, [token, onAuthChange]);

  useEffect(() => {
    if (!token) {
      setAdminAccounts(accounts);
      setAdminReviews(reviews);
    }
  }, [token, accounts, reviews]);

  const fetchAdminAccounts = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(`/api/accounts?includeArchived=true&_t=${Date.now()}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      if (!res.ok) return;
      const data = (await res.json()) as { accounts?: FreeFireAccount[] };
      if (Array.isArray(data.accounts)) setAdminAccounts(data.accounts);
    } catch {
      // Quiet fallback keeps existing list
    }
  }, [token]);

  const fetchAdminReviews = useCallback(async () => {
    if (!token) return;
    setReviewsLoading(true);
    try {
      const res = await fetch(`/api/admin/reviews?_t=${Date.now()}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      if (res.status === 401) {
        onAuthChange(null, null);
        return;
      }
      if (!res.ok) return;
      const data = (await res.json()) as { reviews?: AccountReview[] };
      if (Array.isArray(data.reviews)) setAdminReviews(data.reviews);
    } catch {
      // Quiet fallback
    } finally {
      setReviewsLoading(false);
    }
  }, [token, onAuthChange]);

  useEffect(() => {
    if (token) {
      void fetchAdminAccounts();
      void fetchAdminReviews();
    }
  }, [token, fetchAdminAccounts, fetchAdminReviews]);

  useEffect(() => {
    if (token && tab === 'audit') {
      void fetchAuditLogs();
    }
    if (token && tab === 'feedback') {
      void fetchAdminReviews();
    }
  }, [token, tab, fetchAuditLogs, fetchAdminReviews]);

  const handleRefreshAll = useCallback(async () => {
    await fetchAdminAccounts();
    onCatalogChanged();
  }, [fetchAdminAccounts, onCatalogChanged]);

  const handleCopyStoreLink = async (kind: 'customer' | 'admin') => {
    const origin = window.location.origin;
    const url = kind === 'admin' ? `${origin}/admin` : `${origin}/`;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(url);
      }
    } catch {
      // Still show visual feedback
    }
    setCopiedLink(kind);
    window.setTimeout(() => setCopiedLink(null), 1800);
  };

  const handleRestoreSoldAccount = async (acc: FreeFireAccount) => {
    if (!token) return;
    setRestoringId(acc.id);
    setSoldNotice(null);
    setSoldError(null);
    try {
      const res = await fetch(`/api/admin/accounts/${encodeURIComponent(acc.id)}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          fullEdit: true,
          approvedFields: ['status'],
          updates: { status: 'Available' },
        }),
      });
      if (res.status === 401) {
        onAuthChange(null, null);
        return;
      }
      const data = (await res.json()) as { account?: FreeFireAccount; error?: string };
      if (!res.ok || !data.account) {
        setSoldError(data.error || `Could not restore "${acc.title}" to Available.`);
        return;
      }
      setAdminAccounts((prev) =>
        prev.map((item) => (item.id === acc.id ? data.account! : item))
      );
      onAccountUpdated(data.account);
      onCatalogChanged();
      setSoldNotice(`"${acc.title}" is back AVAILABLE live in Browse IDs!`);
    } catch {
      setSoldError('Network error while restoring account.');
    } finally {
      setRestoringId(null);
    }
  };

  const handleToggleReviewStatus = async (review: AccountReview) => {
    if (!token) return;
    const nextStatus = review.status === 'hidden' ? 'published' : 'hidden';
    setBusyReviewId(review.id);
    setReviewNotice(null);
    setReviewError(null);
    try {
      const res = await fetch(`/api/admin/reviews/${encodeURIComponent(review.id)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (res.status === 401) {
        onAuthChange(null, null);
        return;
      }
      const data = (await res.json()) as { review?: AccountReview; error?: string };
      if (!res.ok) {
        setReviewError(data.error || 'Could not update feedback status.');
        return;
      }
      setAdminReviews((prev) =>
        prev.map((item) => (item.id === review.id ? { ...item, status: nextStatus } : item))
      );
      onCatalogChanged();
      setReviewNotice(
        nextStatus === 'hidden'
          ? `Feedback from "${review.handle}" hidden from the buyer page.`
          : `Feedback from "${review.handle}" is now visible live.`
      );
    } catch {
      setReviewError('Network error while updating feedback.');
    } finally {
      setBusyReviewId(null);
    }
  };

  const handleDeleteReview = async (review: AccountReview) => {
    if (!token) return;
    setBusyReviewId(review.id);
    setReviewNotice(null);
    setReviewError(null);
    try {
      const res = await fetch(`/api/admin/reviews/${encodeURIComponent(review.id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        onAuthChange(null, null);
        return;
      }
      const data = (await res.json()) as { deletedId?: string; error?: string };
      if (!res.ok) {
        setReviewError(data.error || 'Could not delete feedback.');
        return;
      }
      setConfirmDeleteReviewId(null);
      setAdminReviews((prev) => prev.filter((item) => item.id !== review.id));
      onCatalogChanged();
      setReviewNotice(`Feedback from "${review.handle}" permanently removed live.`);
    } catch {
      setReviewError('Network error while removing feedback.');
    } finally {
      setBusyReviewId(null);
    }
  };

  const handleAuthSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setAuthError('');
    const trimmed = passcodeInput.trim();
    if (!trimmed) {
      setAuthError('Please enter a passcode.');
      return;
    }

    const endpoint = adminStatus?.needsBootstrap ? '/api/admin/bootstrap' : '/api/admin/login';
    setAuthSubmitting(true);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: trimmed }),
      });
      const data = (await res.json()) as { token?: string; actor?: string; error?: string };
      if (!res.ok || !data.token) {
        setAuthError(data.error || 'Authentication failed.');
        return;
      }
      setPasscodeInput('');
      onAuthChange(data.token, data.actor || 'Store Admin');
      setAdminStatus((prev) =>
        prev ? { ...prev, needsBootstrap: false, configured: true, authenticated: true } : prev
      );
    } catch {
      setAuthError('Network error while contacting the server.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleRollback = async (logId: string) => {
    if (!token) return;
    setRollingBackId(logId);
    setAuditError(null);
    try {
      const res = await fetch(`/api/admin/rollback/${encodeURIComponent(logId)}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        onAuthChange(null, null);
        return;
      }
      const data = (await res.json()) as { account?: FreeFireAccount | null; error?: string };
      if (!res.ok) {
        setAuditError(data.error || 'Rollback failed.');
        return;
      }
      if (data.account) {
        onAccountUpdated(data.account);
      }
      await handleRefreshAll();
      await fetchAuditLogs();
    } catch {
      setAuditError('Network error during rollback.');
    } finally {
      setRollingBackId(null);
    }
  };

  if (statusLoading && !adminStatus) {
    return (
      <main className="flex-1 max-w-[1440px] mx-auto w-full px-4 md:px-8 py-12 flex items-center justify-center">
        <div className="flex items-center gap-3 text-cyan font-label">
          <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
          <span>Checking Admin status...</span>
        </div>
      </main>
    );
  }

  // Unauthenticated gate (with secure first-run setup when ADMIN_ACCESS_CODE is unset)
  if (!token) {
    return (
      <main className="flex-1 max-w-[1440px] mx-auto w-full px-4 md:px-8 py-12 flex flex-col items-center justify-center">
        <div className="w-full max-w-md rounded-2xl bg-card border border-cyan/35 p-7 shadow-[0_20px_60px_rgba(0,0,0,0.55)] flex flex-col gap-5">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-cyan to-purple text-bg-main flex items-center justify-center shrink-0">
              <KeyRound className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="font-headline text-headline-sm text-text-primary">
                {adminStatus?.needsBootstrap ? 'Set Up Admin Passcode' : 'Admin Sign In'}
              </h1>
              <p className="font-body text-body-sm text-text-secondary">
                {adminStatus?.needsBootstrap
                  ? 'First-run setup: claim your secure admin passcode.'
                  : 'Enter your admin passcode to manage listings and photos.'}
              </p>
            </div>
          </div>

          <form onSubmit={handleAuthSubmit} className="flex flex-col gap-4">
            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-md text-text-secondary">
                {adminStatus?.needsBootstrap ? 'New Admin Passcode (min 6 chars)' : 'Admin Passcode'}
              </span>
              <input
                type="password"
                value={passcodeInput}
                onChange={(e) => setPasscodeInput(e.target.value)}
                autoComplete={adminStatus?.needsBootstrap ? 'new-password' : 'current-password'}
                placeholder="Enter passcode..."
                className="w-full h-11 px-3.5 rounded-lg bg-bg-secondary border border-cyan/30 text-text-primary placeholder:text-text-secondary/70 font-body text-body-md focus:border-cyan focus:ring-1 focus:ring-cyan focus:outline-none"
              />
            </label>

            {authError && (
              <div className="rounded-lg bg-danger/15 border border-danger/45 px-3 py-2 text-dark-error font-body text-body-sm">
                {authError}
              </div>
            )}

            <button
              type="submit"
              disabled={authSubmitting}
              className="btn-winter-3d w-full py-3 rounded-xl font-label text-label-lg font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {authSubmitting ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              )}
              <span>{adminStatus?.needsBootstrap ? 'Claim Admin Access' : 'Unlock Admin Panel'}</span>
            </button>
          </form>

          <button
            type="button"
            onClick={onBackToCatalog}
            className="inline-flex items-center justify-center gap-1.5 text-text-secondary hover:text-cyan transition-colors font-body text-body-sm cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Back to Marketplace Catalog</span>
          </button>
        </div>
      </main>
    );
  }

  const customerLink = typeof window !== 'undefined' ? `${window.location.origin}/` : '/';
  const adminLink = typeof window !== 'undefined' ? `${window.location.origin}/admin` : '/admin';

  return (
    <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 md:px-8 py-6 flex flex-col gap-6">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2 text-cyan font-label text-label-sm">
            <ShieldCheck className="w-4 h-4 text-success" aria-hidden="true" />
            <span>ADMIN-ONLY PORTAL · {actor || 'Store Admin'}</span>
          </div>
          <h1 className="font-headline text-headline-lg text-text-primary">
            Store Account Manager
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('manage')}
            className={
              tab === 'manage'
                ? 'px-3.5 py-2 rounded-lg bg-cyan text-bg-main font-label text-label-md font-bold inline-flex items-center gap-1.5 cursor-pointer'
                : 'px-3.5 py-2 rounded-lg bg-card border border-cyan/25 text-text-secondary hover:text-text-primary font-label text-label-md inline-flex items-center gap-1.5 cursor-pointer'
            }
          >
            <Layers className="w-4 h-4" aria-hidden="true" />
            <span>Manage &amp; Add IDs</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSoldNotice(null);
              setSoldError(null);
              setTab('sold-out');
            }}
            className={
              tab === 'sold-out'
                ? 'px-3.5 py-2 rounded-lg bg-danger text-white font-label text-label-md font-bold inline-flex items-center gap-1.5 cursor-pointer'
                : 'px-3.5 py-2 rounded-lg bg-card border border-danger/35 text-text-secondary hover:text-dark-error font-label text-label-md inline-flex items-center gap-1.5 cursor-pointer'
            }
          >
            <Ban className="w-4 h-4" aria-hidden="true" />
            <span>Sold Out ({soldOutAccounts.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('rules')}
            className={
              tab === 'rules'
                ? 'px-3.5 py-2 rounded-lg bg-emerald-500 text-bg-main font-label text-label-md font-bold inline-flex items-center gap-1.5 cursor-pointer'
                : 'px-3.5 py-2 rounded-lg bg-card border border-emerald-400/35 text-text-secondary hover:text-emerald-300 font-label text-label-md inline-flex items-center gap-1.5 cursor-pointer'
            }
          >
            <ScrollText className="w-4 h-4" aria-hidden="true" />
            <span>Rules &amp; Links</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setReviewNotice(null);
              setReviewError(null);
              setTab('feedback');
            }}
            className={
              tab === 'feedback'
                ? 'px-3.5 py-2 rounded-lg bg-purple text-text-primary font-label text-label-md font-bold inline-flex items-center gap-1.5 cursor-pointer'
                : 'px-3.5 py-2 rounded-lg bg-card border border-cyan/25 text-text-secondary hover:text-text-primary font-label text-label-md inline-flex items-center gap-1.5 cursor-pointer'
            }
          >
            <MessageSquareText className="w-4 h-4" aria-hidden="true" />
            <span>Feedback ({adminReviews.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('audit')}
            className={
              tab === 'audit'
                ? 'px-3.5 py-2 rounded-lg bg-purple text-text-primary font-label text-label-md font-bold inline-flex items-center gap-1.5 cursor-pointer'
                : 'px-3.5 py-2 rounded-lg bg-card border border-cyan/25 text-text-secondary hover:text-text-primary font-label text-label-md inline-flex items-center gap-1.5 cursor-pointer'
            }
          >
            <History className="w-4 h-4" aria-hidden="true" />
            <span>Audit Log</span>
          </button>
          <button
            type="button"
            onClick={onBackToCatalog}
            className="px-3.5 py-2 rounded-lg bg-bg-section border border-cyan/25 text-text-secondary hover:text-cyan font-label text-label-md inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>View Store</span>
          </button>
          <button
            type="button"
            onClick={() => onAuthChange(null, null)}
            className="px-3.5 py-2 rounded-lg bg-bg-section border border-danger/35 text-text-secondary hover:text-dark-error font-label text-label-md inline-flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            <span>Lock</span>
          </button>
        </div>
      </div>

      {/* Separate Shareable Links Bar */}
      <div className="rounded-xl bg-bg-section border border-cyan/25 p-4 grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="rounded-lg bg-bg-secondary border border-success/30 px-3.5 py-2.5 flex items-center justify-between gap-2 min-w-0">
          <div className="min-w-0">
            <span className="font-label text-label-sm text-success block">
              Customer Store Link (Share with Buyers)
            </span>
            <span className="font-mono text-mono-sm text-text-primary block truncate">
              {customerLink}
            </span>
          </div>
          <button
            type="button"
            onClick={() => void handleCopyStoreLink('customer')}
            className="px-2.5 py-1.5 rounded-lg bg-card border border-success/40 text-success hover:bg-success/15 font-label text-label-sm inline-flex items-center gap-1 shrink-0 cursor-pointer"
          >
            {copiedLink === 'customer' ? (
              <>
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>

        <div className="rounded-lg bg-bg-secondary border border-purple/40 px-3.5 py-2.5 flex items-center justify-between gap-2 min-w-0">
          <div className="min-w-0">
            <span className="font-label text-label-sm text-purple block">
              Private Admin Link (Keep for Yourself)
            </span>
            <span className="font-mono text-mono-sm text-text-primary block truncate">
              {adminLink}
            </span>
          </div>
          <button
            type="button"
            onClick={() => void handleCopyStoreLink('admin')}
            className="px-2.5 py-1.5 rounded-lg bg-card border border-purple/50 text-purple hover:bg-purple/15 font-label text-label-sm inline-flex items-center gap-1 shrink-0 cursor-pointer"
          >
            {copiedLink === 'admin' ? (
              <>
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>
      </div>

      {tab === 'manage' && token && (
        <AdminAccountEditor
          token={token}
          accounts={adminAccounts}
          initialAccountId={selectedId}
          onRefreshAll={handleRefreshAll}
          onAuthExpired={() => onAuthChange(null, null)}
        />
      )}

      {tab === 'rules' && token && (
        <AdminRulesEditor
          token={token}
          rulesConfig={rulesConfig}
          onRulesSaved={onRulesUpdated}
          onAuthExpired={() => onAuthChange(null, null)}
        />
      )}

      {tab === 'sold-out' && (
        <section className="rounded-2xl bg-card border border-danger/35 p-6 flex flex-col gap-4 shadow-xl">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-headline text-headline-sm text-text-primary">
                Sold Out IDs — Restore to Available
              </h2>
              <p className="font-body text-body-sm text-text-secondary">
                Click &ldquo;Make Available Again&rdquo; on any sold ID to put it back live in Browse IDs immediately.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleRefreshAll()}
              className="px-3 py-1.5 rounded-lg bg-bg-secondary border border-cyan/25 text-text-secondary hover:text-cyan font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Refresh</span>
            </button>
          </div>

          {soldNotice && (
            <div className="rounded-lg bg-success/15 border border-success/45 px-3.5 py-2.5 flex items-center gap-2 text-success font-body text-body-sm">
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{soldNotice}</span>
            </div>
          )}

          {soldError && (
            <div className="rounded-lg bg-danger/15 border border-danger/45 px-3.5 py-2.5 text-dark-error font-body text-body-sm">
              {soldError}
            </div>
          )}

          {soldOutAccounts.length === 0 ? (
            <p className="font-body text-body-md text-text-secondary py-8 text-center">
              No accounts are currently marked Sold Out.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {soldOutAccounts.map((acc) => {
                const remainingMs = getSoldOutRemainingMs(acc, nowMs);
                const isRestoring = restoringId === acc.id;
                return (
                  <article
                    key={acc.id}
                    className="rounded-xl bg-bg-secondary border border-danger/35 overflow-hidden flex flex-col justify-between"
                  >
                    <div className="relative aspect-video bg-bg-main overflow-hidden border-b border-danger/25">
                      <img
                        src={acc.imageUrl}
                        alt={acc.title}
                        className="w-full h-full object-cover grayscale-[55%] brightness-[0.65]"
                      />
                      <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded bg-danger text-white font-label text-label-sm font-bold shadow">
                        SOLD OUT
                      </span>
                      <span className="absolute bottom-2.5 left-2.5 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-bg-main/90 border border-warning/50 text-warning font-mono text-[11px] font-bold tabular-nums">
                        <Clock className="w-3 h-3" aria-hidden="true" />
                        <span>
                          {remainingMs > 0
                            ? `Browse: ${formatCountdown(remainingMs)}`
                            : 'Only in Sold Out page'}
                        </span>
                      </span>
                    </div>
                    <div className="p-4 flex flex-col gap-1">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-title text-title-md text-text-primary truncate">
                          {acc.title}
                        </h3>
                        <span className="font-mono text-mono-sm text-cyan shrink-0">
                          ${acc.price}
                        </span>
                      </div>
                      <p className="font-mono text-[12px] text-text-secondary">
                        UID #{acc.uid} · LVL {acc.level}
                      </p>
                    </div>
                    <div className="px-4 py-3 border-t border-cyan/15 bg-card/60 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedId(acc.id);
                          setTab('manage');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-bg-secondary border border-cyan/30 text-text-secondary hover:text-cyan font-label text-label-sm cursor-pointer"
                      >
                        Edit Details
                      </button>
                      <button
                        type="button"
                        disabled={isRestoring}
                        onClick={() => void handleRestoreSoldAccount(acc)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-success text-bg-main hover:brightness-110 font-label text-label-sm font-bold cursor-pointer disabled:opacity-60"
                      >
                        {isRestoring ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        <span>{isRestoring ? 'Restoring...' : 'Make Available Again'}</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {tab === 'feedback' && (
        <section className="rounded-2xl bg-card border border-cyan/30 p-6 flex flex-col gap-4 shadow-xl">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-headline text-headline-sm text-text-primary">
                Customer Feedback &amp; Proof Moderation
              </h2>
              <p className="font-body text-body-sm text-text-secondary">
                Hide, publish, or permanently delete any feedback. Changes update live on the buyer page instantly.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void fetchAdminReviews()}
              className="px-3 py-1.5 rounded-lg bg-bg-secondary border border-cyan/25 text-text-secondary hover:text-cyan font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Refresh</span>
            </button>
          </div>

          {reviewNotice && (
            <div className="rounded-lg bg-success/15 border border-success/45 px-3.5 py-2.5 flex items-center gap-2 text-success font-body text-body-sm">
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{reviewNotice}</span>
            </div>
          )}

          {reviewError && (
            <div className="rounded-lg bg-danger/15 border border-danger/45 px-3.5 py-2.5 text-dark-error font-body text-body-sm">
              {reviewError}
            </div>
          )}

          {reviewsLoading && (
            <div className="flex items-center gap-2 text-cyan font-body text-body-sm py-4">
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              <span>Loading feedback...</span>
            </div>
          )}

          {!reviewsLoading && adminReviews.length === 0 && (
            <p className="font-body text-body-md text-text-secondary py-8 text-center">
              No customer feedback submissions yet.
            </p>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {adminReviews.map((review) => {
              const isBusy = busyReviewId === review.id;
              const isHidden = review.status === 'hidden';
              const isConfirmingDelete = confirmDeleteReviewId === review.id;
              return (
                <article
                  key={review.id}
                  className={`rounded-xl border overflow-hidden flex flex-col justify-between ${
                    isHidden
                      ? 'bg-bg-secondary/50 border-text-secondary/30 opacity-80'
                      : 'bg-bg-secondary border-cyan/25'
                  }`}
                >
                  {review.screenshotUrl && (
                    <img
                      src={review.screenshotUrl}
                      alt={`Proof by ${review.handle}`}
                      className="w-full aspect-video object-cover border-b border-cyan/20"
                    />
                  )}
                  <div className="p-4 flex flex-col gap-2 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-title text-title-md text-text-primary truncate">
                        {review.handle}
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-bold border ${
                            isHidden
                              ? 'bg-warning/15 border-warning/40 text-warning'
                              : 'bg-success/15 border-success/40 text-success'
                          }`}
                        >
                          {isHidden ? 'HIDDEN' : 'LIVE'}
                        </span>
                        <span className="inline-flex items-center gap-0.5 text-warning font-mono text-mono-sm">
                          <Star className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                          {review.rating || 5}
                        </span>
                      </div>
                    </div>
                    <p className="font-body text-body-sm text-text-secondary flex-1">
                      {review.comment}
                    </p>
                    <span className="font-mono text-[11px] text-cyan/80 truncate">
                      {review.purchaseNote}
                    </span>
                  </div>
                  <div className="px-4 py-2.5 border-t border-cyan/15 bg-card/60 flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleToggleReviewStatus(review)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-bg-secondary border border-cyan/30 text-text-primary hover:border-cyan font-label text-label-sm cursor-pointer disabled:opacity-60"
                    >
                      {isHidden ? (
                        <>
                          <Eye className="w-3.5 h-3.5 text-success" aria-hidden="true" />
                          <span>Publish</span>
                        </>
                      ) : (
                        <>
                          <EyeOff className="w-3.5 h-3.5 text-warning" aria-hidden="true" />
                          <span>Hide</span>
                        </>
                      )}
                    </button>
                    {isConfirmingDelete ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDeleteReview(review)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-danger text-white font-label text-label-sm font-bold cursor-pointer disabled:opacity-60"
                        >
                          {isBusy && <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />}
                          <span>Confirm Remove</span>
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setConfirmDeleteReviewId(null)}
                          className="px-2 py-1 rounded bg-bg-secondary border border-cyan/25 text-text-secondary font-label text-label-sm cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setConfirmDeleteReviewId(review.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-bg-secondary border border-danger/35 text-dark-error hover:bg-danger/15 font-label text-label-sm cursor-pointer disabled:opacity-60"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Remove</span>
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {tab === 'audit' && (
        <section className="rounded-2xl bg-card border border-cyan/30 p-6 flex flex-col gap-4 shadow-xl">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-headline text-headline-sm text-text-primary">
                Update Audit Log &amp; Rollback
              </h2>
              <p className="font-body text-body-sm text-text-secondary">
                Every account update, creation, and deletion is recorded with full snapshots.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void fetchAuditLogs()}
              className="px-3 py-1.5 rounded-lg bg-bg-secondary border border-cyan/25 text-text-secondary hover:text-cyan font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Refresh</span>
            </button>
          </div>

          {auditError && (
            <div className="rounded-lg bg-danger/15 border border-danger/45 px-3 py-2 text-dark-error font-body text-body-sm">
              {auditError}
            </div>
          )}

          {auditLoading && (
            <div className="flex items-center gap-2 text-cyan font-body text-body-sm py-6">
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              <span>Loading audit history...</span>
            </div>
          )}

          {!auditLoading && auditLogs.length === 0 && (
            <p className="font-body text-body-md text-text-secondary py-8 text-center">
              No updates recorded yet.
            </p>
          )}

          {!auditLoading && auditLogs.length > 0 && (
            <div className="flex flex-col gap-3">
              {auditLogs.map((entry) => (
                <article
                  key={entry.id}
                  className="rounded-xl bg-bg-secondary border border-cyan/20 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="flex flex-col gap-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-title text-title-md text-text-primary">
                        {entry.accountTitle}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-purple/20 border border-purple/40 text-purple font-mono text-[11px]">
                        {entry.action}
                      </span>
                      <span className="font-mono text-mono-sm text-text-secondary">
                        {new Date(entry.timestamp).toLocaleString()}
                      </span>
                    </div>
                    <p className="font-body text-body-sm text-text-secondary">
                      Fields: <span className="text-cyan">{entry.approvedFields.join(', ')}</span> ·
                      By {entry.actor}
                    </p>
                  </div>

                  {entry.action !== 'rollback' && !entry.rolledBackBy && (
                    <button
                      type="button"
                      disabled={rollingBackId === entry.id}
                      onClick={() => void handleRollback(entry.id)}
                      className="px-3.5 py-2 rounded-lg bg-card-elevated border border-warning/50 text-warning hover:bg-warning/15 font-label text-label-sm inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {rollingBackId === entry.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>Rollback</span>
                    </button>
                  )}
                  {entry.rolledBackBy && (
                    <span className="font-mono text-mono-sm text-text-secondary whitespace-nowrap">
                      Rolled back
                    </span>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      )}
    </main>
  );
}
