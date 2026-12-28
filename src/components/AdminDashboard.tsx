import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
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
  Lock,
  LogOut,
  MailCheck,
  MessageSquareText,
  RefreshCw,
  RotateCcw,
  ScrollText,
  ShieldCheck,
  Star,
  Trash2,
} from 'lucide-react';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  OWNER_ADMIN_EMAIL,
  auth,
  getFirebaseAuthErrorMessage,
  googleProvider,
  isOwnerAdminEmail,
  isUserAdmin,
} from '../lib/firebase';
import {
  deleteReviewInCloud,
  fetchAuditLogsAdmin,
  fetchOwnerSecurityHash,
  formatCloudError,
  initializeCloudStoreIfNeeded,
  rollbackAuditLogInCloud,
  saveOwnerSecurityHash,
  subscribeAccounts,
  subscribeAllReviewsAdmin,
  updateAccountInCloud,
  updateReviewStatusInCloud,
} from '../lib/storeDb';
import { formatCountdown, getSoldOutRemainingMs, getSoldTimestampMs } from '../shared/soldStatus';
import type {
  AccountReview,
  AuditLogEntry,
  FreeFireAccount,
  StoreRulesConfig,
} from '../shared/types';
import { AdminAccountEditor } from './AdminAccountEditor';
import { AdminRulesEditor } from './AdminRulesEditor';
import { SmartImg } from './SmartImg';

interface AdminDashboardProps {
  accounts: FreeFireAccount[];
  reviews: AccountReview[];
  rulesConfig: StoreRulesConfig;
  initialAccountId: string;
  authReady: boolean;
  signedInEmail: string | null;
  ownerAllowed: boolean;
  ownerEmailVerified: boolean;
  onOwnerVerifiedChange: (allowed: boolean, email: string | null, verified: boolean) => void;
  token: string | null;
  actor: string | null;
  onAuthChange: (token: string | null, actor: string | null, shouldSignOut?: boolean) => void;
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
  authReady,
  signedInEmail,
  ownerAllowed,
  ownerEmailVerified,
  onOwnerVerifiedChange,
  token,
  actor,
  onAuthChange,
  onAccountUpdated,
  onRulesUpdated,
  onCatalogChanged,
  onBackToCatalog,
}: AdminDashboardProps) {
  const [authError, setAuthError] = useState('');
  const [authNotice, setAuthNotice] = useState('');
  const [showDirectLinkHint, setShowDirectLinkHint] = useState(false);
  const [cloudInitError, setCloudInitError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  // Layer 1 optional Email/Password login state
  const [showEmailLogin, setShowEmailLogin] = useState(false);
  const [gmailPassword, setGmailPassword] = useState('');
  const [sendingVerification, setSendingVerification] = useState(false);

  // Layer 2 private admin password state
  const [passwordCheckLoading, setPasswordCheckLoading] = useState(false);
  const [passwordMode, setPasswordMode] = useState<'verify' | 'setup' | 'env'>('verify');
  const [adminPassword, setAdminPassword] = useState('');
  const [confirmAdminPassword, setConfirmAdminPassword] = useState('');
  const [showPasswordText, setShowPasswordText] = useState(false);
  const [passwordSubmitting, setPasswordSubmitting] = useState(false);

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

  // Layer 2 check: once owner Gmail is verified, check whether a private Admin Password exists
  useEffect(() => {
    if (!ownerAllowed || token) return;
    let cancelled = false;
    const checkPasswordStatus = async () => {
      setPasswordCheckLoading(true);
      setAuthError('');
      try {
        const currentUser = auth.currentUser;
        if (!currentUser) return;
        const idToken = await currentUser.getIdToken();
        const res = await fetch('/api/admin/owner/status', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${idToken}`,
            'Content-Type': 'application/json',
          },
        });
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(body.error || 'Could not verify owner security status.');
        }
        const status = (await res.json()) as {
          hasEnvPasscode: boolean;
          hasServerCredential: boolean;
        };
        if (cancelled) return;
        if (status.hasEnvPasscode) {
          setPasswordMode('env');
          return;
        }
        if (status.hasServerCredential) {
          setPasswordMode('verify');
          return;
        }
        // Check permanent Firestore backup for saved hash (survives server restarts!)
        const savedCred = await fetchOwnerSecurityHash();
        if (cancelled) return;
        if (savedCred) {
          const syncRes = await fetch('/api/admin/owner/sync-credential', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${idToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(savedCred),
          });
          if (syncRes.ok) {
            setPasswordMode('verify');
            return;
          }
        }
        setPasswordMode('setup');
      } catch (err) {
        if (!cancelled) {
          setAuthError(
            err instanceof Error ? err.message : 'Could not check admin password status.'
          );
          setPasswordMode('verify');
        }
      } finally {
        if (!cancelled) setPasswordCheckLoading(false);
      }
    };
    void checkPasswordStatus();
    return () => {
      cancelled = true;
    };
  }, [ownerAllowed, token]);

  // One-time safe cloud store initialization + live Firestore subscriptions for Admin
  useEffect(() => {
    if (!token || !ownerAllowed) {
      setAdminAccounts(accounts);
      setAdminReviews(reviews);
      return;
    }

    let unsubAcc: (() => void) | undefined;
    let unsubRev: (() => void) | undefined;

    setCloudInitError(null);
    void initializeCloudStoreIfNeeded().catch((err) => {
      console.error('Cloud store init check failed:', err);
      const u = auth.currentUser;
      setCloudInitError(
        `Initial cloud sync failed: ${formatCloudError(err)} | UID: ${u?.uid || 'none'} | Signed in: ${u?.email || 'none'} (verified: ${u?.emailVerified ? 'yes' : 'no'}) | DB: ${firebaseConfig.firestoreDatabaseId}. Click Retry Sync to finish setting up cloud storage.`
      );
    });

    setReviewsLoading(true);
    unsubAcc = subscribeAccounts(
      true,
      (nextAccounts) => {
        setAdminAccounts(nextAccounts);
      },
      () => {
        setAdminAccounts(accounts);
      },
      () => {
        setAdminAccounts(accounts);
      }
    );
    unsubRev = subscribeAllReviewsAdmin(
      (nextReviews) => {
        setAdminReviews(nextReviews);
        setReviewsLoading(false);
      },
      () => {
        setReviewsLoading(false);
      }
    );

    return () => {
      unsubAcc?.();
      unsubRev?.();
    };
  }, [token, ownerAllowed]); // eslint-disable-line react-hooks/exhaustive-deps

  const fetchAuditLogs = useCallback(async () => {
    if (!token) return;
    setAuditLoading(true);
    setAuditError(null);
    try {
      const logs = await fetchAuditLogsAdmin();
      setAuditLogs(logs);
    } catch (err) {
      setAuditError(`Could not load audit history from cloud storage: ${formatCloudError(err)}`);
    } finally {
      setAuditLoading(false);
    }
  }, [token]);

  const fetchAdminReviews = useCallback(async () => {
    // Live onSnapshot keeps reviews updated in real time
    setReviewsLoading(false);
  }, []);

  useEffect(() => {
    if (token && tab === 'audit') {
      void fetchAuditLogs();
    }
  }, [token, tab, fetchAuditLogs]);

  const handleRefreshAll = useCallback(async () => {
    onCatalogChanged();
  }, [onCatalogChanged]);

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
      const next: FreeFireAccount = { ...acc, status: 'Available' };
      delete next.soldAt;
      const saved = await updateAccountInCloud(acc, next, ['status'], actor || 'Store Admin');
      onAccountUpdated(saved);
      setSoldNotice(`"${acc.title}" is back AVAILABLE permanently in Browse IDs!`);
    } catch (err) {
      setSoldError(`Could not restore account in cloud storage: ${formatCloudError(err)}`);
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
      await updateReviewStatusInCloud(review.id, nextStatus);
      setReviewNotice(
        nextStatus === 'hidden'
          ? `Feedback from "${review.handle}" hidden from the buyer page.`
          : `Feedback from "${review.handle}" is now visible permanently.`
      );
    } catch (err) {
      setReviewError(`Could not update feedback status in cloud storage: ${formatCloudError(err)}`);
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
      await deleteReviewInCloud(review.id);
      setConfirmDeleteReviewId(null);
      setReviewNotice(`Feedback from "${review.handle}" permanently removed.`);
    } catch (err) {
      setReviewError(`Could not delete feedback from cloud storage: ${formatCloudError(err)}`);
    } finally {
      setBusyReviewId(null);
    }
  };

  const handleGoogleSignIn = async () => {
    setAuthError('');
    setAuthNotice('');
    setShowDirectLinkHint(false);
    setAuthSubmitting(true);
    try {
      if (auth.currentUser) {
        try {
          await auth.currentUser.getIdToken(true);
        } catch {
          // Ignore refresh error and proceed to popup sign-in below
        }
        const alreadyAllowed = await isUserAdmin(auth.currentUser);
        if (alreadyAllowed) {
          onOwnerVerifiedChange(
            true,
            auth.currentUser.email || OWNER_ADMIN_EMAIL,
            Boolean(auth.currentUser.emailVerified)
          );
          return;
        }
      }

      const cred = await signInWithPopup(auth, googleProvider);
      try {
        await cred.user.getIdToken(true);
      } catch {
        // Proceed with credential
      }
      if (!isOwnerAdminEmail(cred.user.email)) {
        const deniedEmail = cred.user.email || 'this account';
        await signOut(auth);
        onOwnerVerifiedChange(false, null, false);
        setAuthError(
          `Access denied for ${deniedEmail}. Only the authorized store owner Gmail (${OWNER_ADMIN_EMAIL}) is allowed.`
        );
        return;
      }
      const allowed = await isUserAdmin(cred.user);
      if (!allowed) {
        onOwnerVerifiedChange(false, cred.user.email || OWNER_ADMIN_EMAIL, Boolean(cred.user.emailVerified));
        setAuthError('Your Gmail address needs to be verified before continuing.');
        return;
      }
      onOwnerVerifiedChange(true, cred.user.email || OWNER_ADMIN_EMAIL, true);
    } catch (err) {
      console.error('Google admin sign-in error:', err);
      const formatted = getFirebaseAuthErrorMessage(err, 'google');
      setAuthError(formatted.message);
      setShowDirectLinkHint(formatted.showDirectLinkHint);
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleEmailPasswordSignIn = async (event: FormEvent) => {
    event.preventDefault();
    setAuthError('');
    setAuthNotice('');
    setShowDirectLinkHint(false);
    if (!gmailPassword) {
      setAuthError('Enter your Gmail account password.');
      return;
    }
    setAuthSubmitting(true);
    try {
      const cred = await signInWithEmailAndPassword(auth, OWNER_ADMIN_EMAIL, gmailPassword);
      setGmailPassword('');
      try {
        await cred.user.getIdToken(true);
      } catch {
        // Proceed
      }
      if (!isOwnerAdminEmail(cred.user.email)) {
        await signOut(auth);
        onOwnerVerifiedChange(false, null, false);
        setAuthError(`Access denied. Only ${OWNER_ADMIN_EMAIL} is allowed.`);
        return;
      }
      if (!cred.user.emailVerified) {
        onOwnerVerifiedChange(false, cred.user.email || OWNER_ADMIN_EMAIL, false);
        setAuthNotice('Email signed in! Please click "Send Verification Email" and confirm your inbox before unlocking Admin.');
        return;
      }
      const allowed = await isUserAdmin(cred.user);
      onOwnerVerifiedChange(allowed, cred.user.email || OWNER_ADMIN_EMAIL, true);
    } catch (err) {
      console.error('Email/password owner sign-in error:', err);
      const formatted = getFirebaseAuthErrorMessage(err, 'password');
      setAuthError(formatted.message);
      setShowDirectLinkHint(formatted.showDirectLinkHint);
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleSendVerificationEmail = async () => {
    if (!auth.currentUser) return;
    setSendingVerification(true);
    setAuthError('');
    setAuthNotice('');
    try {
      await sendEmailVerification(auth.currentUser);
      setAuthNotice(`Verification email sent to ${auth.currentUser.email}. Open your inbox, click the link, then click "I Verified — Refresh".`);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Could not send verification email.');
    } finally {
      setSendingVerification(false);
    }
  };

  const handleRefreshVerification = async () => {
    if (!auth.currentUser) return;
    setAuthSubmitting(true);
    setAuthError('');
    try {
      await auth.currentUser.reload();
      await auth.currentUser.getIdToken(true);
      const allowed = await isUserAdmin(auth.currentUser);
      onOwnerVerifiedChange(
        allowed,
        auth.currentUser.email || OWNER_ADMIN_EMAIL,
        Boolean(auth.currentUser.emailVerified)
      );
      if (!allowed) {
        setAuthError('Email is still not verified. Please click the verification link in your Gmail inbox first.');
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Could not refresh verification status.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handlePrivatePasswordSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setAuthError('');
    setAuthNotice('');
    const currentUser = auth.currentUser;
    if (!currentUser) {
      onOwnerVerifiedChange(false, null, false);
      setAuthError('Owner session expired. Please sign in again.');
      return;
    }

    if (passwordMode === 'setup') {
      if (adminPassword.length < 6) {
        setAuthError('Choose a private admin password with at least 6 characters.');
        return;
      }
      if (adminPassword !== confirmAdminPassword) {
        setAuthError('Passwords do not match. Please type the same password twice.');
        return;
      }
    } else if (!adminPassword) {
      setAuthError('Please enter your private admin password.');
      return;
    }

    setPasswordSubmitting(true);
    try {
      const idToken = await currentUser.getIdToken(true);
      const endpoint =
        passwordMode === 'setup' ? '/api/admin/owner/setup' : '/api/admin/owner/verify';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ passcode: adminPassword }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        token?: string;
        actor?: string;
        credential?: { salt: string; hash: string };
      };
      if (!res.ok || !data.token) {
        if (res.status === 404) {
          setPasswordMode('setup');
        }
        setAuthError(data.error || 'Incorrect admin password.');
        return;
      }

      if (passwordMode === 'setup' && data.credential) {
        try {
          await saveOwnerSecurityHash(data.credential.salt, data.credential.hash);
        } catch (saveErr) {
          console.warn('Password saved for this session, cloud backup failed:', saveErr);
          setCloudInitError(
            `Admin password is active now, but cloud backup failed: ${formatCloudError(saveErr)}. Click Retry Sync after publishing Firestore rules.`
          );
        }
      }

      setAdminPassword('');
      setConfirmAdminPassword('');
      onAuthChange(data.token, data.actor || currentUser.email || OWNER_ADMIN_EMAIL);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Failed to verify admin password.');
    } finally {
      setPasswordSubmitting(false);
    }
  };

  const handleSignOutAll = async () => {
    setAuthError('');
    setAuthNotice('');
    setShowDirectLinkHint(false);
    setAdminPassword('');
    setConfirmAdminPassword('');
    setGmailPassword('');
    try {
      await signOut(auth);
      onOwnerVerifiedChange(false, null, false);
      onAuthChange(null, null, true);
    } catch (err) {
      console.error('Sign out error:', err);
    }
  };

  const handleRetryCloudInit = async () => {
    setCloudInitError(null);
    try {
      await initializeCloudStoreIfNeeded();
      onCatalogChanged();
    } catch (err) {
      console.error('Cloud store retry failed:', err);
      const u = auth.currentUser;
      setCloudInitError(
        `Cloud storage sync failed: ${formatCloudError(err)} | UID: ${u?.uid || 'none'} | Signed in: ${u?.email || 'none'} (verified: ${u?.emailVerified ? 'yes' : 'no'}) | DB: ${firebaseConfig.firestoreDatabaseId}. Please confirm Firestore rules are published and retry.`
      );
    }
  };

  const handleRollback = async (logId: string) => {
    if (!token) return;
    const targetLog = auditLogs.find((l) => l.id === logId);
    if (!targetLog) return;
    setRollingBackId(logId);
    setAuditError(null);
    try {
      await rollbackAuditLogInCloud(targetLog, adminAccounts, actor || 'Store Admin');
      await fetchAuditLogs();
    } catch (err) {
      setAuditError(`Rollback failed in cloud storage: ${formatCloudError(err)}`);
    } finally {
      setRollingBackId(null);
    }
  };

  if (!authReady) {
    return (
      <main className="flex-1 max-w-[1440px] mx-auto w-full px-4 md:px-8 py-12 flex items-center justify-center">
        <div className="flex items-center gap-3 text-cyan font-label">
          <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
          <span>Checking Admin access...</span>
        </div>
      </main>
    );
  }

  // LAYER 1: Owner Gmail Verification Gate (only soumya721429@gmail.com is allowed)
  if (!ownerAllowed) {
    const isWrongEmail = Boolean(signedInEmail && !isOwnerAdminEmail(signedInEmail));
    const needsVerification = Boolean(signedInEmail && isOwnerAdminEmail(signedInEmail) && !ownerEmailVerified);

    return (
      <main className="flex-1 max-w-[1440px] mx-auto w-full px-4 md:px-8 py-12 flex flex-col items-center justify-center">
        <div className="w-full max-w-md rounded-2xl bg-card border border-cyan/35 p-7 shadow-[0_20px_60px_rgba(0,0,0,0.55)] flex flex-col gap-5">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-cyan to-purple text-bg-main flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="font-headline text-headline-sm text-text-primary">
                Owner-Only Admin Login
              </h1>
              <p className="font-body text-body-sm text-text-secondary">
                Step 1 of 2 · Only the owner Gmail plus your private Admin Password can unlock this portal.
              </p>
            </div>
          </div>

          <div className="rounded-lg bg-bg-secondary border border-cyan/20 px-3.5 py-2.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <span className="font-label text-[11px] text-cyan block">AUTHORIZED OWNER GMAIL</span>
              <span className="font-mono text-mono-sm text-text-primary block truncate">
                {OWNER_ADMIN_EMAIL}
              </span>
            </div>
            <Lock className="w-4 h-4 text-cyan shrink-0" aria-hidden="true" />
          </div>

          {isWrongEmail && (
            <div className="rounded-lg bg-warning/15 border border-warning/45 px-3 py-2 text-warning font-body text-body-sm flex flex-col gap-2">
              <span>
                Currently signed in as <strong>{signedInEmail}</strong>. Access is strictly blocked for all other Gmail accounts.
              </span>
              <button
                type="button"
                onClick={() => void handleSignOutAll()}
                className="self-start inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-bg-secondary border border-warning/50 text-warning hover:bg-warning/15 font-label text-label-sm cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Sign out &amp; switch account</span>
              </button>
            </div>
          )}

          {needsVerification && (
            <div className="rounded-lg bg-warning/15 border border-warning/45 px-3 py-2.5 text-warning font-body text-body-sm flex flex-col gap-2.5">
              <span>
                Please verify <strong>{signedInEmail}</strong> before accessing the Admin Portal.
              </span>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={sendingVerification}
                  onClick={() => void handleSendVerificationEmail()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-warning text-bg-main font-label text-label-sm font-bold cursor-pointer disabled:opacity-60"
                >
                  <MailCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{sendingVerification ? 'Sending...' : 'Send Verification Email'}</span>
                </button>
                <button
                  type="button"
                  disabled={authSubmitting}
                  onClick={() => void handleRefreshVerification()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-bg-secondary border border-warning/50 text-warning font-label text-label-sm cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>I Verified — Refresh</span>
                </button>
              </div>
            </div>
          )}

          {authNotice && (
            <div className="rounded-lg bg-success/15 border border-success/45 px-3 py-2 text-success font-body text-body-sm">
              {authNotice}
            </div>
          )}

          {authError && (
            <div className="rounded-lg bg-danger/15 border border-danger/45 px-3 py-2.5 text-dark-error font-body text-body-sm flex flex-col gap-2">
              <span className="break-words">{authError}</span>
              {showDirectLinkHint && (
                <button
                  type="button"
                  onClick={() => void handleCopyStoreLink('admin')}
                  className="self-start inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-card border border-cyan/40 text-cyan hover:bg-cyan/15 font-label text-label-sm cursor-pointer"
                >
                  {copiedLink === 'admin' ? (
                    <>
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Admin link copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Copy Admin link</span>
                    </>
                  )}
                </button>
              )}
            </div>
          )}

          <button
            type="button"
            disabled={authSubmitting}
            onClick={() => void handleGoogleSignIn()}
            className="btn-winter-3d w-full py-3 rounded-xl font-label text-label-lg font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {authSubmitting ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
            )}
            <span>{authSubmitting ? 'Verifying owner...' : 'Continue with Owner Google Account'}</span>
          </button>

          <div className="border-t border-cyan/15 pt-3 flex flex-col gap-3">
            <button
              type="button"
              onClick={() => {
                setShowEmailLogin((v) => !v);
                setAuthError('');
              }}
              className="text-center font-label text-label-sm text-text-secondary hover:text-cyan transition-colors cursor-pointer"
            >
              {showEmailLogin ? 'Hide Gmail + Password option' : 'Or sign in with Owner Gmail & Password'}
            </button>

            {showEmailLogin && (
              <form onSubmit={(e) => void handleEmailPasswordSignIn(e)} className="flex flex-col gap-2.5">
                <input
                  type="email"
                  value={OWNER_ADMIN_EMAIL}
                  readOnly
                  aria-label="Owner Gmail"
                  className="w-full h-10 px-3 rounded-lg bg-bg-secondary/70 border border-cyan/20 text-text-secondary font-mono text-mono-sm cursor-not-allowed"
                />
                <input
                  type="password"
                  value={gmailPassword}
                  onChange={(e) => setGmailPassword(e.target.value)}
                  placeholder="Enter Firebase Gmail password"
                  autoComplete="current-password"
                  className="w-full h-10 px-3 rounded-lg bg-bg-secondary border border-cyan/30 text-text-primary placeholder:text-text-secondary/60 font-body text-body-sm focus:border-cyan focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={authSubmitting}
                  className="w-full py-2.5 rounded-lg bg-purple/25 border border-purple/55 text-text-primary hover:bg-purple/35 font-label text-label-md font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {authSubmitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <KeyRound className="w-4 h-4" aria-hidden="true" />
                  )}
                  <span>Sign in with Gmail &amp; Password</span>
                </button>
              </form>
            )}
          </div>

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

  // LAYER 2: Private Admin Password Gate (required even when owner Gmail is already signed in!)
  if (!token) {
    return (
      <main className="flex-1 max-w-[1440px] mx-auto w-full px-4 md:px-8 py-12 flex flex-col items-center justify-center">
        <div className="w-full max-w-md rounded-2xl bg-card border border-purple/45 p-7 shadow-[0_20px_60px_rgba(0,0,0,0.55)] flex flex-col gap-5">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-purple to-cyan text-bg-main flex items-center justify-center shrink-0">
              <KeyRound className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="font-headline text-headline-sm text-text-primary">
                {passwordMode === 'setup'
                  ? 'Set Private Admin Password'
                  : 'Enter Private Admin Password'}
              </h1>
              <p className="font-body text-body-sm text-text-secondary">
                Step 2 of 2 · Owner Gmail verified ({signedInEmail || OWNER_ADMIN_EMAIL}).
              </p>
            </div>
          </div>

          {passwordCheckLoading ? (
            <div className="flex items-center justify-center gap-2.5 py-6 text-cyan font-label text-label-md">
              <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
              <span>Checking security lock...</span>
            </div>
          ) : (
            <form onSubmit={(e) => void handlePrivatePasswordSubmit(e)} className="flex flex-col gap-3.5">
              {passwordMode === 'setup' && (
                <div className="rounded-lg bg-cyan/10 border border-cyan/30 px-3 py-2 text-text-secondary font-body text-[12px]">
                  Your previous temporary password needs to be saved once to permanent cloud storage. Set your private password below — it will stay locked permanently across refreshes and restarts.
                </div>
              )}

              {authError && (
                <div className="rounded-lg bg-danger/15 border border-danger/45 px-3 py-2 text-dark-error font-body text-body-sm">
                  {authError}
                </div>
              )}

              <div className="flex flex-col gap-1.5">
                <label className="font-label text-label-sm text-cyan" htmlFor="private-admin-password">
                  {passwordMode === 'setup' ? 'Create Private Admin Password' : 'Private Admin Password'}
                </label>
                <div className="relative">
                  <input
                    id="private-admin-password"
                    type={showPasswordText ? 'text' : 'password'}
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    placeholder={
                      passwordMode === 'setup'
                        ? 'Minimum 6 characters'
                        : 'Enter your private admin password'
                    }
                    autoComplete={passwordMode === 'setup' ? 'new-password' : 'current-password'}
                    autoFocus
                    className="w-full h-11 pl-3 pr-10 rounded-lg bg-bg-secondary border border-cyan/35 text-text-primary placeholder:text-text-secondary/60 font-body text-body-sm focus:border-cyan focus:outline-none"
                  />
                  <button
                    type="button"
                    aria-label={showPasswordText ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPasswordText((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-text-secondary hover:text-cyan cursor-pointer"
                  >
                    {showPasswordText ? (
                      <EyeOff className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Eye className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              {passwordMode === 'setup' && (
                <div className="flex flex-col gap-1.5">
                  <label className="font-label text-label-sm text-cyan" htmlFor="confirm-admin-password">
                    Confirm Private Admin Password
                  </label>
                  <input
                    id="confirm-admin-password"
                    type={showPasswordText ? 'text' : 'password'}
                    value={confirmAdminPassword}
                    onChange={(e) => setConfirmAdminPassword(e.target.value)}
                    placeholder="Re-enter your private password"
                    autoComplete="new-password"
                    className="w-full h-11 px-3 rounded-lg bg-bg-secondary border border-cyan/35 text-text-primary placeholder:text-text-secondary/60 font-body text-body-sm focus:border-cyan focus:outline-none"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={passwordSubmitting}
                className="btn-winter-3d w-full py-3 rounded-xl font-label text-label-lg font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 mt-1"
              >
                {passwordSubmitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Lock className="w-4 h-4" aria-hidden="true" />
                )}
                <span>
                  {passwordSubmitting
                    ? 'Unlocking...'
                    : passwordMode === 'setup'
                      ? 'Save Password & Unlock Admin'
                      : 'Unlock Admin Portal'}
                </span>
              </button>
            </form>
          )}

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-cyan/15">
            <button
              type="button"
              onClick={onBackToCatalog}
              className="inline-flex items-center gap-1.5 text-text-secondary hover:text-cyan transition-colors font-body text-body-sm cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Back to Store</span>
            </button>
            <button
              type="button"
              onClick={() => void handleSignOutAll()}
              className="inline-flex items-center gap-1.5 text-text-secondary hover:text-dark-error transition-colors font-label text-label-sm cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          </div>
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
            onClick={() => onAuthChange(null, null, false)}
            className="px-3.5 py-2 rounded-lg bg-bg-section border border-purple/40 text-text-secondary hover:text-purple font-label text-label-md inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Lock className="w-4 h-4" aria-hidden="true" />
            <span>Lock</span>
          </button>
          <button
            type="button"
            onClick={() => void handleSignOutAll()}
            className="px-3.5 py-2 rounded-lg bg-bg-section border border-danger/35 text-text-secondary hover:text-dark-error font-label text-label-md inline-flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {cloudInitError && (
        <div className="rounded-xl bg-warning/15 border border-warning/45 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-warning font-body text-body-sm">
          <span>{cloudInitError}</span>
          <button
            type="button"
            onClick={() => void handleRetryCloudInit()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-card border border-warning/50 text-warning hover:bg-warning/15 font-label text-label-sm cursor-pointer shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Retry Sync</span>
          </button>
        </div>
      )}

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
          actor={actor || 'Store Admin'}
          accounts={adminAccounts}
          initialAccountId={selectedId}
          onAccountUpdated={(saved) => {
            setAdminAccounts((prev) => {
              const exists = prev.some((a) => a.id === saved.id);
              return exists ? prev.map((a) => (a.id === saved.id ? saved : a)) : [saved, ...prev];
            });
            onAccountUpdated(saved);
          }}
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
                      <SmartImg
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
                    <SmartImg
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
