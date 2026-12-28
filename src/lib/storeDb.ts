import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type Unsubscribe,
} from 'firebase/firestore';
import { ACCOUNTS } from '../data/accounts';
import { DEFAULT_RULES_CONFIG } from '../data/defaultRules';
import type {
  AccountReview,
  AccountStatus,
  AccountTier,
  AuditLogEntry,
  BuyerOrder,
  FreeFireAccount,
  StoreRulesConfig,
} from '../shared/types';
import { OperationType, auth, db, handleFirestoreError } from './firebase';

export const FSMEDIA_PREFIX = 'fsmedia:';
const MAX_MEDIA_BYTES = 850_000; // safely below Firestore 1MB document limit

export function formatCloudError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error || '');
  try {
    const parsed = JSON.parse(raw) as { error?: string; path?: string | null; operationType?: string };
    if (parsed && typeof parsed.error === 'string') {
      const target = parsed.path ? ` (${parsed.operationType || 'write'} ${parsed.path})` : '';
      return `${parsed.error}${target}`;
    }
  } catch {
    // Plain error message
  }
  return raw || 'Unknown cloud storage error';
}

const mediaCache = new Map<string, string>();
const inflightMedia = new Map<string, Promise<string>>();

export function isFirestoreMediaRef(src?: string | null): boolean {
  return Boolean(src && src.startsWith(FSMEDIA_PREFIX));
}

export function extractMediaId(src: string): string {
  return src.slice(FSMEDIA_PREFIX.length);
}

export function getCachedMediaUrl(src?: string | null): string {
  if (!src) return '';
  if (!isFirestoreMediaRef(src)) return src;
  return mediaCache.get(extractMediaId(src)) || '';
}

export async function resolveMediaUrl(src?: string | null): Promise<string> {
  if (!src) return '';
  if (!isFirestoreMediaRef(src)) return src;
  const mediaId = extractMediaId(src);
  const cached = mediaCache.get(mediaId);
  if (cached) return cached;

  const existingPromise = inflightMedia.get(mediaId);
  if (existingPromise) return existingPromise;

  const promise = (async () => {
    try {
      const snap = await getDoc(doc(db, 'media', mediaId));
      if (snap.exists()) {
        const data = snap.data() as { dataUrl?: string };
        if (typeof data.dataUrl === 'string' && data.dataUrl.startsWith('data:image/')) {
          mediaCache.set(mediaId, data.dataUrl);
          return data.dataUrl;
        }
      }
      return '';
    } catch (error) {
      console.error('Failed to load cloud screenshot:', mediaId, error);
      return '';
    } finally {
      inflightMedia.delete(mediaId);
    }
  })();

  inflightMedia.set(mediaId, promise);
  return promise;
}

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function slugifyAccountId(input: string): string {
  const base = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return base || `ff-${Date.now()}`;
}

export function computeNextAutoIdNo(accounts: FreeFireAccount[]): string {
  let maxNum = 0;
  for (const acc of accounts) {
    const match = /#?\s*ID[-\s]*(\d+)/i.exec(acc.seller?.sellerId || '');
    if (match) {
      const parsed = Number.parseInt(match[1], 10);
      if (!Number.isNaN(parsed) && parsed > maxNum) {
        maxNum = parsed;
      }
    }
  }
  const nextNum = maxNum > 0 ? maxNum + 1 : accounts.length + 1;
  return `#ID-${String(Math.max(1, nextNum)).padStart(2, '0')}`;
}

export function normalizeWhatsappDigits(raw: string): string {
  const digits = raw.replace(/[^0-9]/g, '');
  if (!digits) return '918695119855';
  return digits.length === 10 ? `91${digits}` : digits;
}

function tsToIso(value: unknown): string | undefined {
  if (!value) return undefined;
  if (typeof value === 'string') return value;
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (typeof value === 'object' && 'toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  return undefined;
}

function stripUndefined<T>(obj: T): T {
  if (Array.isArray(obj)) {
    return obj.map((v) => stripUndefined(v)) as unknown as T;
  }
  if (obj && typeof obj === 'object' && !(obj instanceof Timestamp)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return obj;
}

// ------------------------------------------------------------------
// Image Compression & Permanent Cloud Media Upload (/media/{mediaId})
// ------------------------------------------------------------------
function loadImageFromDataUrl(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode this screenshot image.'));
    img.src = dataUrl;
  });
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.readAsDataURL(file);
  });
}

async function compressToFirestoreDataUrl(
  sourceDataUrl: string
): Promise<{ dataUrl: string; mimeType: 'image/jpeg' | 'image/webp'; width: number; height: number; sizeBytes: number }> {
  const img = await loadImageFromDataUrl(sourceDataUrl);
  const origW = img.naturalWidth || img.width || 1280;
  const origH = img.naturalHeight || img.height || 720;

  const maxDims = [1280, 1080, 960, 800, 640];
  const qualities = [0.82, 0.72, 0.62, 0.5];

  for (const maxDim of maxDims) {
    let width = origW;
    let height = origH;
    if (width > maxDim || height > maxDim) {
      const ratio = Math.min(maxDim / width, maxDim / height);
      width = Math.max(1, Math.round(width * ratio));
      height = Math.max(1, Math.round(height * ratio));
    }
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable for image compression.');
    ctx.drawImage(img, 0, 0, width, height);

    for (const q of qualities) {
      const webpUrl = canvas.toDataURL('image/webp', q);
      if (webpUrl.startsWith('data:image/webp;base64,') && webpUrl.length <= MAX_MEDIA_BYTES) {
        return {
          dataUrl: webpUrl,
          mimeType: 'image/webp',
          width,
          height,
          sizeBytes: webpUrl.length,
        };
      }
      const jpegUrl = canvas.toDataURL('image/jpeg', q);
      if (jpegUrl.length <= MAX_MEDIA_BYTES) {
        return {
          dataUrl: jpegUrl,
          mimeType: 'image/jpeg',
          width,
          height,
          sizeBytes: jpegUrl.length,
        };
      }
    }
  }
  throw new Error('Image is still too large after compression. Please crop the screenshot slightly.');
}

export async function uploadMediaToCloud(
  input: File | string,
  kind: 'account' | 'review'
): Promise<string> {
  const mediaId = makeId(kind === 'account' ? 'img' : 'proof');
  const path = `media/${mediaId}`;

  if (kind === 'account') {
    if (!auth.currentUser) {
      handleFirestoreError(
        new Error('Admin session expired. Please sign in with the owner Google account again.'),
        OperationType.CREATE,
        path
      );
    }
    try {
      await auth.currentUser.getIdToken(true);
    } catch {
      // Proceed so Firestore reports any actual auth error
    }
  }

  const rawDataUrl = typeof input === 'string' ? input : await readFileAsDataUrl(input);
  const compressed = await compressToFirestoreDataUrl(rawDataUrl);

  try {
    await setDoc(doc(db, 'media', mediaId), {
      id: mediaId,
      dataUrl: compressed.dataUrl,
      mimeType: compressed.mimeType,
      kind,
      sizeBytes: compressed.sizeBytes,
      width: compressed.width,
      height: compressed.height,
      createdAt: serverTimestamp(),
    });
    mediaCache.set(mediaId, compressed.dataUrl);
    return `${FSMEDIA_PREFIX}${mediaId}`;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchOwnerSecurityHash(): Promise<{ salt: string; hash: string } | null> {
  try {
    const snap = await getDoc(doc(db, 'adminSecurity', 'owner'));
    if (!snap.exists()) return null;
    const data = snap.data() as { salt?: unknown; hash?: unknown };
    if (typeof data.salt === 'string' && typeof data.hash === 'string') {
      return { salt: data.salt, hash: data.hash };
    }
    return null;
  } catch (error) {
    console.warn('Could not read owner security hash from cloud:', error);
    return null;
  }
}

export async function saveOwnerSecurityHash(salt: string, hash: string): Promise<void> {
  if (!auth.currentUser) {
    handleFirestoreError(
      new Error('Owner sign-in required to save admin security settings.'),
      OperationType.WRITE,
      'adminSecurity/owner'
    );
  }
  try {
    await auth.currentUser.getIdToken(true);
  } catch {
    // Proceed and let Firestore report any auth error
  }
  try {
    await setDoc(doc(db, 'adminSecurity', 'owner'), {
      salt,
      hash,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'adminSecurity/owner');
  }
}

// ------------------------------------------------------------------
// Converters
// ------------------------------------------------------------------
function mapAccountDoc(docId: string, data: DocumentData): FreeFireAccount & { sortOrder?: number } {
  return {
    ...(data as FreeFireAccount),
    id: data.id || docId,
    additionalImages: Array.isArray(data.additionalImages) ? data.additionalImages : [],
    tags: Array.isArray(data.tags) ? data.tags : [],
    status: (data.status as AccountStatus) || 'Available',
    updatedAt: tsToIso(data.updatedAt),
    soldAt: typeof data.soldAt === 'string' ? data.soldAt : tsToIso(data.soldAt),
    sortOrder: typeof data.sortOrder === 'number' ? data.sortOrder : undefined,
  };
}

function sanitizeSafeImageRef(raw?: string | null): string {
  const val = (raw || '').trim().slice(0, 500);
  if (!val) return '';
  if (
    /^fsmedia:[a-zA-Z0-9_-]+$/.test(val) ||
    /^https:\/\/.*/.test(val) ||
    /^\/[a-zA-Z0-9_./%-]+$/.test(val)
  ) {
    return val;
  }
  return '';
}

function sanitizeAccountForFirestore(account: FreeFireAccount, sortOrder?: number): Record<string, unknown> {
  const cleanedUid = (account.uid || '').replace(/[^0-9]/g, '').slice(0, 30);
  const safeUid = cleanedUid.length >= 4 ? cleanedUid : cleanedUid.padEnd(4, '0');
  const safeAdditionalImages = (account.additionalImages || [])
    .map((u) => sanitizeSafeImageRef(u))
    .filter((u) => u.length > 0)
    .slice(0, 20);
  const safeTags = (account.tags || [])
    .filter((t): t is string => typeof t === 'string' && t.length > 0)
    .map((t) => t.slice(0, 60))
    .slice(0, 30);

  const base: Record<string, unknown> = {
    id: account.id,
    title: (account.title || 'Untitled ID').trim().slice(0, 100) || 'Untitled ID',
    uid: safeUid,
    server: (account.server || 'IND').trim().slice(0, 20) || 'IND',
    tier: (account.tier || 'Heroic') as AccountTier,
    tierBadgeStyle: account.tierBadgeStyle === 'tertiary' ? 'tertiary' : 'primary',
    level: Math.max(1, Math.min(120, Number(account.level) || 1)),
    price: Math.max(0, Math.min(1_000_000, Number(account.price) || 0)),
    status: (account.status || 'Available') as AccountStatus,
    shortDescription: (account.shortDescription || '').slice(0, 1000),
    kdRatio: (account.kdRatio || '').slice(0, 60),
    headshotRate: (account.headshotRate || '').slice(0, 60),
    matchesPlayed: (account.matchesPlayed || '').slice(0, 60),
    totalBooyahs: (account.totalBooyahs || '').slice(0, 60),
    bindType: (account.bindType || '').slice(0, 80),
    bindTransferNote: (account.bindTransferNote || '').slice(0, 400),
    imageUrl: sanitizeSafeImageRef(account.imageUrl),
    additionalImages: safeAdditionalImages,
    imageAlt: (account.imageAlt || `${account.title} screenshot`).slice(0, 200),
    fallbackGradient: (account.fallbackGradient || 'from-cyan/20 via-bg-card to-purple/20').slice(0, 120),
    tags: safeTags,
    vaultHighlights: stripUndefined({
      bundle: (account.vaultHighlights?.bundle || '').slice(0, 120),
      ogItem: (account.vaultHighlights?.ogItem || '').slice(0, 120),
      evoGuns: (account.vaultHighlights?.evoGuns || '').slice(0, 120),
      diamonds: (account.vaultHighlights?.diamonds || '').slice(0, 80),
      ...(account.vaultHighlights?.bundleLabel ? { bundleLabel: account.vaultHighlights.bundleLabel.slice(0, 60) } : {}),
      ...(account.vaultHighlights?.ogItemLabel ? { ogItemLabel: account.vaultHighlights.ogItemLabel.slice(0, 60) } : {}),
      ...(account.vaultHighlights?.evoGunsLabel ? { evoGunsLabel: account.vaultHighlights.evoGunsLabel.slice(0, 60) } : {}),
      ...(account.vaultHighlights?.diamondsLabel ? { diamondsLabel: account.vaultHighlights.diamondsLabel.slice(0, 60) } : {}),
    }),
    armory: {
      evoTitle: (account.armory?.evoTitle || 'Evo Guns & Weapons').slice(0, 120),
      evoDetails: (account.armory?.evoDetails || '').slice(0, 1500),
      bundlesTitle: (account.armory?.bundlesTitle || 'Bundles & Rare Outfits').slice(0, 120),
      bundlesDetails: (account.armory?.bundlesDetails || '').slice(0, 1500),
      credibilityTitle: (account.armory?.credibilityTitle || 'Guild & Bio Info').slice(0, 120),
      credibilityDetails: (account.armory?.credibilityDetails || '').slice(0, 1500),
    },
    seller: {
      name: (account.seller?.name || 'Dip').slice(0, 60) || 'Dip',
      phoneDisplay: (account.seller?.phoneDisplay || '8695119855').slice(0, 30) || '8695119855',
      phoneDigits: normalizeWhatsappDigits(account.seller?.phoneDigits || account.seller?.phoneDisplay || '918695119855').slice(0, 20),
      sellerId: (account.seller?.sellerId || '#ID-01').slice(0, 40) || '#ID-01',
      replyTime: (account.seller?.replyTime || '~3 MIN REPLY').slice(0, 40),
      defaultOrderRef: (account.seller?.defaultOrderRef || '#BV-88412').slice(0, 40),
    },
    updatedAt: serverTimestamp(),
  };

  if (account.profileStatsOverride) {
    const p = account.profileStatsOverride;
    base.profileStatsOverride = stripUndefined({
      cardStat1Label: (p.cardStat1Label || '').slice(0, 40),
      cardStat1Value: (p.cardStat1Value || '').slice(0, 60),
      cardStat2Label: (p.cardStat2Label || '').slice(0, 40),
      cardStat2Value: (p.cardStat2Value || '').slice(0, 60),
      detailStat3Label: (p.detailStat3Label || '').slice(0, 40),
      detailStat3Value: (p.detailStat3Value || '').slice(0, 60),
      detailStat4Label: (p.detailStat4Label || '').slice(0, 40),
      detailStat4Value: (p.detailStat4Value || '').slice(0, 60),
      detailStat5Label: (p.detailStat5Label || '').slice(0, 40),
      detailStat5Value: (p.detailStat5Value || '').slice(0, 60),
      detailStat6Label: (p.detailStat6Label || '').slice(0, 40),
      detailStat6Value: (p.detailStat6Value || '').slice(0, 60),
    });
  }
  if (account.status === 'Sold') {
    base.soldAt = (account.soldAt || new Date().toISOString()).slice(0, 60);
  }
  if (account.lastAnalyzedAt) {
    base.lastAnalyzedAt = account.lastAnalyzedAt.slice(0, 60);
  }
  if (typeof sortOrder === 'number' && Number.isFinite(sortOrder)) {
    base.sortOrder = sortOrder;
  }
  return base;
}

function mapReviewDoc(docId: string, data: DocumentData): AccountReview {
  return {
    id: data.id || docId,
    handle: String(data.handle || ''),
    badge: String(data.badge || 'Buyer Review'),
    comment: String(data.comment || ''),
    purchaseNote: String(data.purchaseNote || 'Direct Store Feedback'),
    rating: typeof data.rating === 'number' ? data.rating : 5,
    screenshotUrl: typeof data.screenshotUrl === 'string' && data.screenshotUrl ? data.screenshotUrl : undefined,
    accountTag: typeof data.accountTag === 'string' && data.accountTag ? data.accountTag : undefined,
    verifiedOrderRef:
      typeof data.verifiedOrderRef === 'string' && data.verifiedOrderRef ? data.verifiedOrderRef : undefined,
    status: data.status === 'hidden' ? 'hidden' : 'published',
    isStoreSeed: Boolean(data.isStoreSeed),
    createdAt: tsToIso(data.createdAt),
  };
}

function mapRulesDoc(data: DocumentData): StoreRulesConfig {
  return {
    ...DEFAULT_RULES_CONFIG,
    ...(data as Partial<StoreRulesConfig>),
    updatedAt: tsToIso(data.updatedAt),
  };
}

function mapOrderDoc(docId: string, data: DocumentData): BuyerOrder {
  return {
    id: data.id || docId,
    orderRef: String(data.orderRef || ''),
    accountId: String(data.accountId || ''),
    accountTitle: String(data.accountTitle || ''),
    accountUid: String(data.accountUid || ''),
    price: Number(data.price) || 0,
    paymentMethod: String(data.paymentMethod || ''),
    buyerHandle: typeof data.buyerHandle === 'string' ? data.buyerHandle : undefined,
    status: data.status === 'completed' ? 'completed' : 'reserved',
    createdAt: tsToIso(data.createdAt) || new Date().toISOString(),
  };
}

function mapAuditDoc(docId: string, data: DocumentData): AuditLogEntry {
  return {
    id: data.id || docId,
    timestamp: String(data.timestamp || tsToIso(data.createdAt) || new Date().toISOString()),
    accountId: String(data.accountId || ''),
    accountTitle: String(data.accountTitle || ''),
    action: (data.action as AuditLogEntry['action']) || 'manual_update',
    actor: String(data.actor || 'Store Admin'),
    approvedFields: Array.isArray(data.approvedFields) ? data.approvedFields : [],
    analysisId: typeof data.analysisId === 'string' ? data.analysisId : undefined,
    rolledBackBy: typeof data.rolledBackBy === 'string' ? data.rolledBackBy : undefined,
    before: (data.before as FreeFireAccount | null) ?? null,
    after: (data.after as FreeFireAccount | null) ?? null,
  };
}

function sanitizeAuditSnapshot(account: FreeFireAccount | null): Record<string, unknown> | null {
  if (!account) return null;
  return stripUndefined({
    ...account,
    additionalImages: (account.additionalImages || []).slice(0, 20),
    tags: (account.tags || []).slice(0, 30),
  }) as Record<string, unknown>;
}

// ------------------------------------------------------------------
// One-time Cloud Initialization (never overwrites existing data!)
// ------------------------------------------------------------------
export async function checkStoreMetaInitialized(): Promise<boolean> {
  try {
    const snap = await getDoc(doc(db, 'settings', 'meta'));
    return snap.exists() && Boolean(snap.data()?.initialized);
  } catch {
    return false;
  }
}

let initInFlight: Promise<boolean> | null = null;

export async function initializeCloudStoreIfNeeded(): Promise<boolean> {
  if (initInFlight) return initInFlight;
  initInFlight = (async () => {
    const metaRef = doc(db, 'settings', 'meta');
    if (auth.currentUser) {
      try {
        await auth.currentUser.getIdToken(true);
      } catch {
        // Proceed and let Firestore surface any actual auth error
      }
    }

    let alreadyInitialized = false;
    try {
      const metaSnap = await getDoc(metaRef);
      alreadyInitialized = metaSnap.exists() && Boolean(metaSnap.data()?.initialized);
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, 'settings/meta');
    }
    if (alreadyInitialized) {
      return false; // Already initialized — never overwrite user data!
    }

    for (let idx = 0; idx < ACCOUNTS.length; idx++) {
      const acc = ACCOUNTS[idx];
      const path = `accounts/${acc.id}`;
      const accRef = doc(db, 'accounts', acc.id);
      try {
        // Never overwrite an existing account (preserves Sold Out status & admin edits!)
        const existingSnap = await getDoc(accRef);
        if (!existingSnap.exists()) {
          await setDoc(accRef, sanitizeAccountForFirestore(acc, idx));
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, path);
      }
    }

    const rulesRef = doc(db, 'settings', 'rules');
    try {
      const rulesSnap = await getDoc(rulesRef);
      if (!rulesSnap.exists()) {
        await setDoc(rulesRef, {
          ...stripUndefined(DEFAULT_RULES_CONFIG),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'settings/rules');
    }

    try {
      await setDoc(metaRef, {
        initialized: true,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'settings/meta');
    }

    return true;
  })().finally(() => {
    initInFlight = null;
  });
  return initInFlight;
}

// ------------------------------------------------------------------
// Real-time Subscriptions (Public Storefront & Admin)
// ------------------------------------------------------------------
export function subscribeAccounts(
  includeArchived: boolean,
  onData: (accounts: FreeFireAccount[]) => void,
  onMetaEmpty?: () => void,
  onError?: (error: unknown) => void
): Unsubscribe {
  const q = query(collection(db, 'accounts'), limit(100));
  return onSnapshot(
    q,
    (snapshot) => {
      if (snapshot.empty) {
        onMetaEmpty?.();
        return;
      }
      const mapped = snapshot.docs
        .map((d) => mapAccountDoc(d.id, d.data()))
        .sort((a, b) => {
          const sa = a.sortOrder ?? 9999;
          const sb = b.sortOrder ?? 9999;
          if (sa !== sb) return sa - sb;
          return (b.updatedAt || '').localeCompare(a.updatedAt || '');
        });
      onData(includeArchived ? mapped : mapped.filter((a) => a.status !== 'Archived'));
    },
    (error) => {
      console.error('Firestore accounts subscription error:', error);
      if (onError) {
        onError(error);
      }
    }
  );
}

export function subscribePublishedReviews(
  onData: (reviews: AccountReview[]) => void,
  onError?: (error: unknown) => void
): Unsubscribe {
  const q = query(collection(db, 'reviews'), where('status', '==', 'published'), limit(100));
  return onSnapshot(
    q,
    (snapshot) => {
      const mapped = snapshot.docs
        .map((d) => mapReviewDoc(d.id, d.data()))
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      onData(mapped);
    },
    (error) => {
      console.error('Firestore reviews subscription error:', error);
      if (onError) {
        onError(error);
      }
    }
  );
}

export function subscribeAllReviewsAdmin(
  onData: (reviews: AccountReview[]) => void,
  onError?: (error: unknown) => void
): Unsubscribe {
  const q = query(collection(db, 'reviews'), limit(100));
  return onSnapshot(
    q,
    (snapshot) => {
      const mapped = snapshot.docs
        .map((d) => mapReviewDoc(d.id, d.data()))
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      onData(mapped);
    },
    (error) => {
      console.error('Firestore admin reviews subscription error:', error);
      if (onError) {
        onError(error);
      }
    }
  );
}

export function subscribeRulesConfig(
  onData: (config: StoreRulesConfig) => void,
  onError?: (error: unknown) => void
): Unsubscribe {
  const ref = doc(db, 'settings', 'rules');
  return onSnapshot(
    ref,
    (snap) => {
      if (snap.exists()) {
        onData(mapRulesDoc(snap.data()));
      }
    },
    (error) => {
      console.error('Firestore rules subscription error:', error);
      if (onError) {
        onError(error);
      }
    }
  );
}

// ------------------------------------------------------------------
// Accounts Mutations (Admin Only, Permanent Cloud Write + Audit Log)
// ------------------------------------------------------------------
export async function createAccountInCloud(
  account: FreeFireAccount,
  actor: string,
  replaceTarget?: { account: FreeFireAccount; mode: 'archive' | 'sold' | 'delete' }
): Promise<FreeFireAccount> {
  const path = `accounts/${account.id}`;
  if (!auth.currentUser) {
    handleFirestoreError(
      new Error('Admin session expired. Please sign in with the owner Google account again.'),
      OperationType.CREATE,
      path
    );
  }
  try {
    await auth.currentUser.getIdToken(true);
  } catch {
    // Proceed and let Firestore report any actual auth error
  }

  const newSortOrder = -Date.now();
  try {
    await setDoc(doc(db, 'accounts', account.id), sanitizeAccountForFirestore(account, newSortOrder));
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  if (replaceTarget) {
    const targetId = replaceTarget.account.id;
    const targetRef = doc(db, 'accounts', targetId);
    try {
      if (replaceTarget.mode === 'delete') {
        await deleteDoc(targetRef);
      } else {
        let preservedSortOrder: number | undefined;
        try {
          const snap = await getDoc(targetRef);
          const remoteSort = snap.data()?.sortOrder;
          if (typeof remoteSort === 'number' && Number.isFinite(remoteSort)) {
            preservedSortOrder = remoteSort;
          }
        } catch {
          // Ignore pre-read error
        }
        const nextStatus: AccountStatus = replaceTarget.mode === 'sold' ? 'Sold' : 'Archived';
        const updatedOld: FreeFireAccount = {
          ...replaceTarget.account,
          status: nextStatus,
          ...(nextStatus === 'Sold' ? { soldAt: new Date().toISOString() } : {}),
        };
        await setDoc(targetRef, sanitizeAccountForFirestore(updatedOld, preservedSortOrder));
      }
    } catch (replaceErr) {
      console.warn('New account published, but replacing old account failed:', replaceErr);
    }

    try {
      const replaceLogId = makeId('log');
      const nextStatus: AccountStatus = replaceTarget.mode === 'sold' ? 'Sold' : 'Archived';
      await setDoc(doc(db, 'auditLogs', replaceLogId), {
        id: replaceLogId,
        timestamp: new Date().toISOString(),
        accountId: targetId,
        accountTitle: replaceTarget.account.title.slice(0, 100),
        action: replaceTarget.mode === 'delete' ? 'account_delete' : 'account_replace',
        actor: (actor || 'Store Admin').slice(0, 100),
        approvedFields:
          replaceTarget.mode === 'delete' ? ['replaced_by_' + account.id] : ['status'],
        before: sanitizeAuditSnapshot(replaceTarget.account),
        after:
          replaceTarget.mode === 'delete'
            ? null
            : sanitizeAuditSnapshot({
                ...replaceTarget.account,
                status: nextStatus,
                ...(nextStatus === 'Sold' ? { soldAt: new Date().toISOString() } : {}),
              }),
        createdAt: serverTimestamp(),
      });
    } catch (auditErr) {
      console.warn('Replace audit log write failed:', auditErr);
    }
  }

  try {
    const logId = makeId('log');
    await setDoc(doc(db, 'auditLogs', logId), {
      id: logId,
      timestamp: new Date().toISOString(),
      accountId: account.id,
      accountTitle: account.title.slice(0, 100),
      action: 'account_create',
      actor: (actor || 'Store Admin').slice(0, 100),
      approvedFields: ['created'],
      before: null,
      after: sanitizeAuditSnapshot(account),
      createdAt: serverTimestamp(),
    });
  } catch (auditErr) {
    console.warn('Account created permanently, but audit log write failed:', auditErr);
  }

  return {
    ...account,
    updatedAt: new Date().toISOString(),
    sortOrder: newSortOrder,
  } as FreeFireAccount;
}

export async function updateAccountInCloud(
  before: FreeFireAccount,
  next: FreeFireAccount,
  approvedFields: string[],
  actor: string
): Promise<FreeFireAccount> {
  const path = `accounts/${before.id}`;
  const logId = makeId('log');
  if (!auth.currentUser) {
    handleFirestoreError(
      new Error('Admin session expired. Please sign in with Google again.'),
      OperationType.UPDATE,
      path
    );
  }
  try {
    await auth.currentUser.getIdToken(true);
  } catch {
    // Proceed and let Firestore report any actual auth error
  }

  const accRef = doc(db, 'accounts', before.id);
  let exists = false;
  let existingSortOrder =
    typeof (before as FreeFireAccount & { sortOrder?: number }).sortOrder === 'number'
      ? (before as FreeFireAccount & { sortOrder?: number }).sortOrder
      : undefined;

  try {
    const snap = await getDoc(accRef);
    exists = snap.exists();
    if (exists) {
      const remoteSortOrder = snap.data()?.sortOrder;
      if (typeof remoteSortOrder === 'number' && Number.isFinite(remoteSortOrder)) {
        existingSortOrder = remoteSortOrder;
      }
    } else if (existingSortOrder === undefined) {
      const seedIdx = ACCOUNTS.findIndex((a) => a.id === before.id);
      if (seedIdx >= 0) existingSortOrder = seedIdx;
    }
  } catch {
    // Fall back to direct write if pre-read fails
  }

  const accountPayload = sanitizeAccountForFirestore({ ...next, id: before.id }, existingSortOrder);

  try {
    await setDoc(accRef, accountPayload);
  } catch (error) {
    handleFirestoreError(error, exists ? OperationType.UPDATE : OperationType.CREATE, path);
  }

  try {
    await setDoc(doc(db, 'auditLogs', logId), {
      id: logId,
      timestamp: new Date().toISOString(),
      accountId: before.id,
      accountTitle: next.title.slice(0, 100),
      action: 'manual_update',
      actor: (actor || 'Store Admin').slice(0, 100),
      approvedFields: approvedFields.filter((f) => typeof f === 'string').slice(0, 40),
      before: sanitizeAuditSnapshot(before),
      after: sanitizeAuditSnapshot(next),
      createdAt: serverTimestamp(),
    });
  } catch (auditErr) {
    console.warn('Account saved permanently, but audit log write failed:', auditErr);
  }

  return {
    ...next,
    id: before.id,
    updatedAt: new Date().toISOString(),
    ...(typeof existingSortOrder === 'number' ? { sortOrder: existingSortOrder } : {}),
  } as FreeFireAccount;
}

async function ensureAdminAuthReady(op: OperationType, path: string): Promise<void> {
  if (!auth.currentUser) {
    handleFirestoreError(
      new Error('Admin session expired. Please sign in with the owner Google account again.'),
      op,
      path
    );
  }
  try {
    await auth.currentUser.getIdToken(true);
  } catch {
    // Proceed and let Firestore report any actual auth error
  }
}

export async function deleteAccountInCloud(
  account: FreeFireAccount,
  actor: string
): Promise<void> {
  const path = `accounts/${account.id}`;
  await ensureAdminAuthReady(OperationType.DELETE, path);

  try {
    await deleteDoc(doc(db, 'accounts', account.id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }

  try {
    const logId = makeId('log');
    await setDoc(doc(db, 'auditLogs', logId), {
      id: logId,
      timestamp: new Date().toISOString(),
      accountId: account.id,
      accountTitle: (account.title || 'Untitled').slice(0, 100),
      action: 'account_delete',
      actor: (actor || 'Store Admin').slice(0, 100),
      approvedFields: ['deleted'],
      before: sanitizeAuditSnapshot(account),
      after: null,
      createdAt: serverTimestamp(),
    });
  } catch (auditErr) {
    console.warn('Account deleted permanently, but audit log write failed:', auditErr);
  }
}

export async function fetchAuditLogsAdmin(): Promise<AuditLogEntry[]> {
  try {
    const snap = await getDocs(query(collection(db, 'auditLogs'), limit(100)));
    return snap.docs
      .map((d) => mapAuditDoc(d.id, d.data()))
      .sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'auditLogs');
  }
}

export async function rollbackAuditLogInCloud(
  targetLog: AuditLogEntry,
  currentAccounts: FreeFireAccount[],
  actor: string
): Promise<void> {
  const logId = makeId('log');
  const existing = currentAccounts.find((a) => a.id === targetLog.accountId) ?? null;
  try {
    const batch = writeBatch(db);
    let afterSnapshot: FreeFireAccount | null = null;
    if (targetLog.action === 'account_create' && !targetLog.before) {
      batch.delete(doc(db, 'accounts', targetLog.accountId));
      afterSnapshot = null;
    } else if (targetLog.before) {
      afterSnapshot = { ...targetLog.before, updatedAt: new Date().toISOString() };
      batch.set(doc(db, 'accounts', targetLog.accountId), sanitizeAccountForFirestore(afterSnapshot));
    } else {
      throw new Error('This audit entry does not have a rollback snapshot.');
    }

    batch.update(doc(db, 'auditLogs', targetLog.id), {
      rolledBackBy: logId,
    });
    batch.set(doc(db, 'auditLogs', logId), {
      id: logId,
      timestamp: new Date().toISOString(),
      accountId: targetLog.accountId,
      accountTitle: (afterSnapshot?.title || targetLog.accountTitle).slice(0, 100),
      action: 'rollback',
      actor: actor.slice(0, 100),
      approvedFields: ['rollback'],
      before: sanitizeAuditSnapshot(existing),
      after: sanitizeAuditSnapshot(afterSnapshot),
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `auditLogs/${targetLog.id}`);
  }
}

// ------------------------------------------------------------------
// Reviews Mutations (Permanent! Never auto-deleted!)
// ------------------------------------------------------------------
export async function submitReviewToCloud(input: {
  handle: string;
  rating: number;
  comment: string;
  orderRef?: string;
  screenshotFile?: File | null;
  screenshotDataUrl?: string | null;
}): Promise<AccountReview> {
  let screenshotUrl: string | undefined;
  if (input.screenshotFile) {
    screenshotUrl = await uploadMediaToCloud(input.screenshotFile, 'review');
  } else if (input.screenshotDataUrl) {
    screenshotUrl = await uploadMediaToCloud(input.screenshotDataUrl, 'review');
  }

  const reviewId = makeId('rev');
  const cleanHandle = input.handle.trim().slice(0, 60);
  const cleanComment = input.comment.trim().slice(0, 600);
  const cleanOrderRef = (input.orderRef || '').trim().slice(0, 40);
  const cleanRating = Math.max(1, Math.min(5, Math.round(input.rating || 5)));

  const payload: Record<string, unknown> = {
    id: reviewId,
    handle: cleanHandle,
    badge: screenshotUrl ? 'Proof Attached' : 'Buyer Review',
    comment: cleanComment,
    purchaseNote: cleanOrderRef ? `Order Ref: ${cleanOrderRef}` : 'Direct Store Feedback',
    rating: cleanRating,
    status: 'published',
    isStoreSeed: false,
    createdAt: serverTimestamp(),
  };
  if (screenshotUrl) payload.screenshotUrl = screenshotUrl;
  if (cleanOrderRef) payload.verifiedOrderRef = cleanOrderRef;

  try {
    await setDoc(doc(db, 'reviews', reviewId), payload);
    return {
      id: reviewId,
      handle: cleanHandle,
      badge: screenshotUrl ? 'Proof Attached' : 'Buyer Review',
      comment: cleanComment,
      purchaseNote: cleanOrderRef ? `Order Ref: ${cleanOrderRef}` : 'Direct Store Feedback',
      rating: cleanRating,
      screenshotUrl,
      verifiedOrderRef: cleanOrderRef || undefined,
      status: 'published',
      isStoreSeed: false,
      createdAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `reviews/${reviewId}`);
  }
}

export async function updateReviewStatusInCloud(
  reviewId: string,
  nextStatus: 'published' | 'hidden'
): Promise<void> {
  const path = `reviews/${reviewId}`;
  await ensureAdminAuthReady(OperationType.UPDATE, path);
  try {
    await updateDoc(doc(db, 'reviews', reviewId), { status: nextStatus });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteReviewInCloud(reviewId: string): Promise<void> {
  const path = `reviews/${reviewId}`;
  await ensureAdminAuthReady(OperationType.DELETE, path);
  try {
    await deleteDoc(doc(db, 'reviews', reviewId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ------------------------------------------------------------------
// Orders (Buyer Create, Admin Read/Update)
// ------------------------------------------------------------------
export async function createOrderInCloud(
  account: FreeFireAccount,
  paymentMethod: string,
  buyerHandle?: string
): Promise<BuyerOrder> {
  const orderId = makeId('ord');
  const orderRef = `#BV-${Math.floor(10000 + Math.random() * 89999)}`;
  const cleanMethod = (paymentMethod || 'UPI Instant').slice(0, 60);
  const cleanHandle = (buyerHandle || '').trim().slice(0, 80);

  const payload: Record<string, unknown> = {
    id: orderId,
    orderRef,
    accountId: account.id,
    accountTitle: account.title.slice(0, 100),
    accountUid: account.uid.slice(0, 30),
    price: Math.max(0, Number(account.price) || 0),
    paymentMethod: cleanMethod,
    status: 'reserved',
    createdAt: serverTimestamp(),
  };
  if (cleanHandle) payload.buyerHandle = cleanHandle;

  try {
    await setDoc(doc(db, 'orders', orderId), payload);
    return {
      id: orderId,
      orderRef,
      accountId: account.id,
      accountTitle: account.title,
      accountUid: account.uid,
      price: account.price,
      paymentMethod: cleanMethod,
      buyerHandle: cleanHandle || undefined,
      status: 'reserved',
      createdAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `orders/${orderId}`);
  }
}

export async function fetchOrdersAdmin(): Promise<BuyerOrder[]> {
  try {
    const snap = await getDocs(query(collection(db, 'orders'), limit(100)));
    return snap.docs
      .map((d) => mapOrderDoc(d.id, d.data()))
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'orders');
  }
}

export async function updateOrderStatusInCloud(
  orderId: string,
  status: 'reserved' | 'completed'
): Promise<void> {
  const path = `orders/${orderId}`;
  await ensureAdminAuthReady(OperationType.UPDATE, path);
  try {
    await updateDoc(doc(db, 'orders', orderId), { status });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ------------------------------------------------------------------
// Rules & Links Settings (Permanent!)
// ------------------------------------------------------------------
export async function saveRulesConfigInCloud(config: StoreRulesConfig): Promise<StoreRulesConfig> {
  await ensureAdminAuthReady(OperationType.WRITE, 'settings/rules');
  const payload = {
    storeBrand: (config.storeBrand || 'Deep & Musu X FF Store').slice(0, 80),
    welcomeTitle: (config.welcomeTitle || 'Store Rules').slice(0, 160),
    welcomeSubtitle: (config.welcomeSubtitle || '').slice(0, 400),
    noticeBanner: (config.noticeBanner || '').slice(0, 160),
    adminPhones: stripUndefined((config.adminPhones || []).slice(0, 10)),
    socialLinks: stripUndefined((config.socialLinks || []).slice(0, 20)),
    sellerRules: stripUndefined((config.sellerRules || []).slice(0, 30)),
    buyerRules: stripUndefined((config.buyerRules || []).slice(0, 30)),
    safetyNotices: stripUndefined((config.safetyNotices || []).slice(0, 12)),
    closingTitle: (config.closingTitle || '').slice(0, 120),
    closingSubtitle: (config.closingSubtitle || '').slice(0, 240),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'settings', 'rules'), payload);
    return {
      ...config,
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'settings/rules');
  }
}
