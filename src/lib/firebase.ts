import { initializeApp } from 'firebase/app';
import { GoogleAuthProvider, getAuth, type User } from 'firebase/auth';
import { doc, getDoc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
auth.useDeviceLanguage();
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const OWNER_ADMIN_EMAIL = 'soumya721429@gmail.com';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function isOwnerAdminEmail(email?: string | null): boolean {
  return (email || '').trim().toLowerCase() === OWNER_ADMIN_EMAIL.toLowerCase();
}

export async function isUserAdmin(user: User | null): Promise<boolean> {
  if (!user) return false;
  let tokenEmail = '';
  let tokenVerified = Boolean(user.emailVerified);
  let identityEmails: string[] = [];

  try {
    const tokenResult = await user.getIdTokenResult();
    if (typeof tokenResult.claims.email === 'string') {
      tokenEmail = tokenResult.claims.email;
    }
    if (typeof tokenResult.claims.email_verified === 'boolean') {
      tokenVerified = tokenResult.claims.email_verified;
    }
    const firebaseClaim = tokenResult.claims.firebase as
      | { identities?: { email?: unknown } }
      | undefined;
    if (Array.isArray(firebaseClaim?.identities?.email)) {
      identityEmails = firebaseClaim.identities.email.filter(
        (e): e is string => typeof e === 'string'
      );
    }
  } catch {
    // Fall back to user object properties if token claims cannot be read offline
  }

  if (!tokenVerified) return false;

  const googleProviderInfo = user.providerData?.find((p) => p.providerId === 'google.com');
  const candidateEmails = [tokenEmail, user.email || '', googleProviderInfo?.email || '', ...identityEmails];
  return candidateEmails.some((e) => isOwnerAdminEmail(e));
}

export function getFirebaseAuthErrorMessage(
  err: unknown,
  method: 'google' | 'password' = 'google'
): {
  message: string;
  showDirectLinkHint: boolean;
} {
  const code =
    err && typeof err === 'object' && 'code' in err && typeof (err as { code?: unknown }).code === 'string'
      ? (err as { code: string }).code
      : '';
  const rawMessage = err instanceof Error ? err.message : String(err || '');
  const isInIframe = typeof window !== 'undefined' && window.self !== window.top;
  const host = typeof window !== 'undefined' ? window.location.hostname : '';

  switch (code) {
    case 'auth/popup-closed-by-user':
      return {
        message: 'Sign-in popup was closed before completing login. Please try again.',
        showDirectLinkHint: false,
      };
    case 'auth/cancelled-popup-request':
      return {
        message: 'Another sign-in popup was already open. Close extra popups and click Sign in again.',
        showDirectLinkHint: false,
      };
    case 'auth/popup-blocked':
      return {
        message: isInIframe
          ? 'Popups are blocked inside this preview frame. Copy the Admin link below and open it directly in a normal browser tab to sign in.'
          : 'Your browser blocked the Google sign-in popup. Please allow popups for this site and click Sign in again.',
        showDirectLinkHint: true,
      };
    case 'auth/unauthorized-domain':
      return {
        message: `Domain "${host}" is not authorized in Firebase Authentication. Add this domain under Authorized domains in Firebase Console or open the Admin link from your authorized store URL.`,
        showDirectLinkHint: true,
      };
    case 'auth/operation-not-allowed':
      return {
        message:
          method === 'password'
            ? 'Email/Password sign-in is disabled in Firebase Console. Enable it under Authentication → Sign-in method, or use "Continue with Owner Google Account" below (both still require your private Admin Password).'
            : 'Google Sign-In is disabled in Firebase Authentication. Enable the Google provider in Firebase Console.',
        showDirectLinkHint: false,
      };
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return {
        message: 'Incorrect Gmail password or no Email/Password account exists for this Gmail yet. You can also sign in with Google above and unlock using your private Admin Password.',
        showDirectLinkHint: false,
      };
    case 'auth/invalid-email':
      return {
        message: 'Please enter the authorized store owner Gmail address.',
        showDirectLinkHint: false,
      };
    case 'auth/too-many-requests':
      return {
        message: 'Too many failed attempts. Please wait a few minutes and try again.',
        showDirectLinkHint: false,
      };
    case 'auth/network-request-failed':
      return {
        message: 'Network error while reaching Firebase Sign-In. Check your internet connection and retry.',
        showDirectLinkHint: false,
      };
    case 'auth/web-storage-unsupported':
      return {
        message: 'Browser storage or cookies are blocked. Enable cookies or copy the Admin link below and open it in a normal browser tab.',
        showDirectLinkHint: true,
      };
    case 'auth/internal-error':
      return {
        message: isInIframe
          ? 'Google sign-in hit an embedded frame error (often caused by blocked third-party cookies). Copy the Admin link below and open it directly in Chrome/Safari.'
          : 'Google sign-in hit an internal browser error. Check that cookies are enabled and try again.',
        showDirectLinkHint: true,
      };
    default: {
      const detail = code || (rawMessage ? rawMessage.slice(0, 120) : 'unknown error');
      return {
        message: `${method === 'password' ? 'Email/Password' : 'Google'} sign-in failed (${detail}). ${
          isInIframe && method === 'google'
            ? 'If popups or cookies are blocked in this preview frame, copy the Admin link below and open it in a normal browser tab.'
            : 'Please verify your credentials and try again.'
        }`,
        showDirectLinkHint: method === 'google',
      };
    }
  }
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();
