import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ACCOUNTS } from './src/data/accounts.ts';
import { DEFAULT_RULES_CONFIG } from './src/data/defaultRules.ts';
import type {
  AccountReview,
  AccountStatus,
  AccountTier,
  AuditLogEntry,
  BuyerOrder,
  FreeFireAccount,
  RuleColorTheme,
  SocialLinkType,
  StoreRulesConfig,
} from './src/shared/types.ts';

const PORT = Number(process.env.PORT) || 3000;
const ROOT_DIR = path.resolve(process.cwd());
const DATA_DIR = path.join(ROOT_DIR, 'data');
const STORE_PATH = path.join(DATA_DIR, 'marketplace-store.json');
const UPLOADS_DIR = path.join(ROOT_DIR, 'uploads');

const MAX_UPLOAD_BYTES = 8 * 1024 * 1024; // 8 MB per image
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const VALID_TIERS = new Set<AccountTier>(['Grandmaster', 'Heroic', 'OG Veteran', 'Diamond']);
const VALID_STATUSES = new Set<AccountStatus>(['Available', 'Reserved', 'Sold', 'Archived']);

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const SESSION_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours (admin)
const OWNER_ADMIN_EMAIL = 'soumya721429@gmail.com';

let firebaseApiKey = '';
try {
  const cfgPath = path.join(ROOT_DIR, 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as { apiKey?: string };
    firebaseApiKey = typeof parsed.apiKey === 'string' ? parsed.apiKey : '';
  }
} catch {
  firebaseApiKey = '';
}

const VALID_RULE_COLORS = new Set<RuleColorTheme>([
  'amber',
  'emerald',
  'cyan',
  'purple',
  'rose',
  'sky',
  'orange',
  'indigo',
  'teal',
  'pink',
]);
const VALID_SOCIAL_TYPES = new Set<SocialLinkType>(['instagram', 'whatsapp', 'channel', 'website']);

interface StoreSchema {
  accounts: FreeFireAccount[];
  reviews: AccountReview[];
  orders: BuyerOrder[];
  auditLogs: AuditLogEntry[];
  analyses: unknown[];
  rulesConfig: StoreRulesConfig;
  adminCredential: {
    salt: string;
    hash: string;
    createdAt: string;
  } | null;
}

function ensureDirectories() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function formatAutoIdNo(num: number): string {
  return `#ID-${String(Math.max(1, num)).padStart(2, '0')}`;
}

function getNextAutoIdNo(accounts: FreeFireAccount[]): string {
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
  return formatAutoIdNo(maxNum > 0 ? maxNum + 1 : accounts.length + 1);
}

function normalizeWhatsappDigits(raw: string): string {
  const digits = raw.replace(/[^0-9]/g, '');
  if (!digits) return '918695119855';
  return digits.length === 10 ? `91${digits}` : digits;
}

function migrateAccountSellers(accounts: FreeFireAccount[]): { accounts: FreeFireAccount[]; changed: boolean } {
  let changed = false;
  let seq = 1;
  const legacyNames = new Set(['Arjun "Viper" S.', 'Deep & Musu X FF Store', '']);
  const legacyPhones = new Set(['+91 98765 43210', '+91 70016 55188', '']);
  const legacySellerIds = new Set(['#BV-SELLER-09', '#DM-STORE', '']);

  const nextAccounts = accounts.map((acc) => {
    const current = acc.seller || {
      name: 'Dip',
      phoneDisplay: '8695119855',
      phoneDigits: '918695119855',
      sellerId: '',
      replyTime: '~3 MIN REPLY',
      defaultOrderRef: '#BV-88412',
    };
    const nextSeller = { ...current };

    if (legacyNames.has((nextSeller.name || '').trim())) {
      nextSeller.name = 'Dip';
      changed = true;
    }
    if (legacyPhones.has((nextSeller.phoneDisplay || '').trim())) {
      nextSeller.phoneDisplay = '8695119855';
      nextSeller.phoneDigits = '918695119855';
      changed = true;
    }
    if (legacySellerIds.has((nextSeller.sellerId || '').trim())) {
      nextSeller.sellerId = formatAutoIdNo(seq);
      changed = true;
    }
    seq += 1;
    return { ...acc, seller: nextSeller };
  });

  return { accounts: nextAccounts, changed };
}

function loadStore(): StoreSchema {
  ensureDirectories();
  if (fs.existsSync(STORE_PATH)) {
    try {
      const raw = fs.readFileSync(STORE_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<StoreSchema>;
      if (Array.isArray(parsed.accounts) && parsed.accounts.length > 0) {
        // Preserve all real customer feedback permanently (with or without an order ref)
        const realReviews = Array.isArray(parsed.reviews)
          ? parsed.reviews.filter((r) => !r.isStoreSeed)
          : [];
        const migrated = migrateAccountSellers(parsed.accounts);
        const loaded: StoreSchema = {
          accounts: migrated.accounts,
          reviews: realReviews,
          orders: Array.isArray(parsed.orders) ? parsed.orders : [],
          auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
          analyses: Array.isArray(parsed.analyses) ? parsed.analyses : [],
          rulesConfig:
            parsed.rulesConfig && typeof parsed.rulesConfig === 'object'
              ? { ...clone(DEFAULT_RULES_CONFIG), ...parsed.rulesConfig }
              : clone(DEFAULT_RULES_CONFIG),
          adminCredential: parsed.adminCredential ?? null,
        };
        if (migrated.changed) {
          saveStore(loaded);
        }
        return loaded;
      }
    } catch (err) {
      console.error('Failed to read store, re-initializing from seed data:', err);
    }
  }
  const initial: StoreSchema = {
    accounts: clone(ACCOUNTS),
    reviews: [],
    orders: [],
    auditLogs: [],
    analyses: [],
    rulesConfig: clone(DEFAULT_RULES_CONFIG),
    adminCredential: null,
  };
  saveStore(initial);
  return initial;
}

function saveStore(store: StoreSchema) {
  ensureDirectories();
  const tmpPath = `${STORE_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), 'utf-8');
  fs.renameSync(tmpPath, STORE_PATH);
}

let store: StoreSchema = loadStore();

// Real-time Server-Sent Events hub so admin updates reflect live on customer tabs
const sseClients = new Set<Response>();

function broadcastEvent(
  type: 'catalog_updated' | 'reviews_updated' | 'rules_updated',
  payload: Record<string, unknown> = {}
) {
  const snapshot =
    type === 'catalog_updated'
      ? { accounts: store.accounts.filter((a) => a.status !== 'Archived') }
      : type === 'reviews_updated'
        ? { reviews: store.reviews.filter((r) => r.status !== 'hidden') }
        : { rulesConfig: store.rulesConfig };
  const message = `event: ${type}\ndata: ${JSON.stringify({ type, timestamp: Date.now(), ...payload, ...snapshot })}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(message);
    } catch {
      sseClients.delete(client);
    }
  }
}

function sanitizeSafeUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  let trimmed = raw.trim();
  if (!trimmed) return '';
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
    trimmed = `https://${trimmed}`;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return '';
  }
  return '';
}

function sanitizeRuleColor(raw: unknown, fallback: RuleColorTheme = 'cyan'): RuleColorTheme {
  return typeof raw === 'string' && VALID_RULE_COLORS.has(raw as RuleColorTheme)
    ? (raw as RuleColorTheme)
    : fallback;
}

// Simple in-memory rate limiter for public customer feedback submissions
const reviewRateMap = new Map<string, number[]>();
const REVIEW_RATE_WINDOW_MS = 15 * 60 * 1000;
const REVIEW_RATE_MAX = 8;

function checkReviewRateLimit(ip: string): boolean {
  const now = Date.now();
  const recent = (reviewRateMap.get(ip) || []).filter((t) => now - t < REVIEW_RATE_WINDOW_MS);
  if (recent.length >= REVIEW_RATE_MAX) {
    reviewRateMap.set(ip, recent);
    return false;
  }
  recent.push(now);
  reviewRateMap.set(ip, recent);
  return true;
}

function slugifyId(input: string): string {
  const base = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return base || `ff-id-${Date.now().toString(36)}`;
}

function isSafeImageUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  return trimmed.startsWith('/uploads/') || trimmed.startsWith('/src/assets/images/');
}

function hashPassword(password: string, salt?: string): { salt: string; hash: string } {
  const actualSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, actualSalt, 64).toString('hex');
  return { salt: actualSalt, hash: derived };
}

function verifySecretString(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, 'utf-8');
  const b = Buffer.from(expected, 'utf-8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function verifyScryptPassword(password: string, salt: string, expectedHash: string): boolean {
  const { hash } = hashPassword(password, salt);
  return verifySecretString(hash, expectedHash);
}

function signToken(actor: string): string {
  const payload = Buffer.from(
    JSON.stringify({ role: 'admin', actor, exp: Date.now() + SESSION_TTL_MS }),
    'utf-8'
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyToken(token: string): { actor: string } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  if (!verifySecretString(sig, expectedSig)) return null;
  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8')) as {
      role?: string;
      actor?: string;
      exp?: number;
    };
    if (!decoded.actor || typeof decoded.exp !== 'number' || decoded.exp < Date.now()) {
      return null;
    }
    return { actor: decoded.actor };
  } catch {
    return null;
  }
}

function getBearerActor(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  if (!token) return null;
  const verified = verifyToken(token);
  return verified ? verified.actor : null;
}

function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const actor = getBearerActor(req);
  if (!actor) {
    res.status(401).json({ error: 'Admin sign-in required for this action.' });
    return;
  }
  (req as Request & { adminActor?: string }).adminActor = actor;
  next();
}

async function verifyOwnerFirebaseToken(
  req: Request
): Promise<{ uid: string; email: string } | null> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const idToken = header.slice('Bearer '.length).trim();
  if (!idToken || !firebaseApiKey) return null;
  try {
    const response = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!response.ok) return null;
    const data = (await response.json()) as {
      users?: Array<{
        localId?: string;
        email?: string;
        emailVerified?: boolean;
      }>;
    };
    const user = data.users?.[0];
    if (!user || !user.localId || !user.email || user.emailVerified !== true) {
      return null;
    }
    if (user.email.trim().toLowerCase() !== OWNER_ADMIN_EMAIL.toLowerCase()) {
      return null;
    }
    return { uid: user.localId, email: user.email };
  } catch {
    return null;
  }
}

function detectImageMimeFromBytes(buffer: Buffer): string | null {
  if (buffer.length < 12) return null;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }
  // WEBP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

function mimeToExtension(mime: string): string {
  if (mime === 'image/png') return '.png';
  if (mime === 'image/webp') return '.webp';
  return '.jpg';
}

function isConfinedPath(candidate: string, baseDir: string): boolean {
  const resolved = path.resolve(candidate);
  const normalizedBase = path.resolve(baseDir);
  return resolved.startsWith(normalizedBase + path.sep);
}

function parseDataUrl(dataUrl: string): { mimeType: string; buffer: Buffer } {
  const match =
    /^data:(image\/(?:jpeg|jpg|png|x-png|webp)|application\/octet-stream);base64,([A-Za-z0-9+/=\s]+)$/i.exec(
      dataUrl.trim()
    );
  if (!match) {
    throw new Error('Only JPEG, PNG, and WebP base64 images are allowed.');
  }
  const cleanBase64 = match[2].replace(/\s+/g, '');
  const buffer = Buffer.from(cleanBase64, 'base64');
  if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
    throw new Error('Each screenshot must be between 1 byte and 8 MB.');
  }
  const sniffedMime = detectImageMimeFromBytes(buffer);
  if (!sniffedMime || !ALLOWED_MIME_TYPES.has(sniffedMime)) {
    throw new Error('Uploaded file is not a valid JPEG, PNG, or WebP image.');
  }
  return { mimeType: sniffedMime, buffer };
}

function saveValidatedUpload(buffer: Buffer, mimeType: string): string {
  ensureDirectories();
  const safeName = `ff_${Date.now()}_${crypto.randomBytes(6).toString('hex')}${mimeToExtension(mimeType)}`;
  const target = path.resolve(UPLOADS_DIR, safeName);
  if (!isConfinedPath(target, UPLOADS_DIR)) {
    throw new Error('Invalid upload target path.');
  }
  fs.writeFileSync(target, buffer);
  return `/uploads/${safeName}`;
}

function sanitizeText(value: unknown, maxLen = 600): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function mergeTags(existing: string[], additions: string[]): string[] {
  const set = new Set<string>();
  for (const raw of [...existing, ...additions]) {
    const clean = raw.trim().toLowerCase().slice(0, 48);
    if (clean) set.add(clean);
  }
  return Array.from(set).slice(0, 32);
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '55mb' }));

  // Serve validated uploaded screenshots safely
  app.use('/uploads', (req, res, next) => {
    const requested = decodeURIComponent(req.path).replace(/^\/+/, '');
    const target = path.resolve(UPLOADS_DIR, requested);
    if (!requested || !isConfinedPath(target, UPLOADS_DIR) || !fs.existsSync(target)) {
      res.status(404).end();
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(target);
    void next;
  });

  // Real-time Server-Sent Events stream for live customer storefront updates
  app.get('/api/events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();
    res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);
    sseClients.add(res);

    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepAlive);
        sseClients.delete(res);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(keepAlive);
      sseClients.delete(res);
    });
  });

  // Public catalog endpoints (no caching so buyer pages always see instant updates)
  app.get('/api/accounts', (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    const includeArchived = req.query.includeArchived === 'true' && Boolean(getBearerActor(req));
    const visibleAccounts = includeArchived
      ? store.accounts
      : store.accounts.filter((a) => a.status !== 'Archived');
    const publishedReviews = store.reviews.filter((r) => r.status !== 'hidden');
    res.json({
      accounts: visibleAccounts,
      reviews: publishedReviews,
    });
  });

  app.get('/api/accounts/:id', (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    const account = store.accounts.find((a) => a.id === req.params.id);
    if (!account) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    res.json({ account });
  });

  // Public Rules & Social Links endpoint (no cache so edits show instantly)
  app.get('/api/rules', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.json({ rulesConfig: store.rulesConfig });
  });

  // Protected Admin Rules & Social Links update endpoint
  app.put('/api/admin/rules', requireAdmin, (req, res) => {
    const raw = (req.body?.rulesConfig && typeof req.body.rulesConfig === 'object'
      ? req.body.rulesConfig
      : req.body) as Record<string, unknown>;

    const normalizeId = (val: unknown, prefix: string, idx: number) =>
      sanitizeText(val, 60).replace(/[^a-zA-Z0-9_-]/g, '') || `${prefix}-${Date.now()}-${idx}`;

    const adminPhones = Array.isArray(raw.adminPhones)
      ? raw.adminPhones
          .slice(0, 10)
          .map((item, idx) => {
            const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
            const display = sanitizeText(obj.display, 30);
            const rawDigits = sanitizeText(obj.digits || display, 20).replace(/[^0-9]/g, '');
            const digits = rawDigits.length === 10 ? `91${rawDigits}` : rawDigits;
            return {
              id: normalizeId(obj.id, 'phone', idx),
              label: sanitizeText(obj.label, 60) || `Admin Line ${idx + 1}`,
              display,
              digits,
            };
          })
          .filter((p) => p.display.length >= 6 && p.digits.length >= 6)
      : store.rulesConfig.adminPhones;

    const rawSocials = Array.isArray(raw.socialLinks) ? raw.socialLinks.slice(0, 20) : null;
    let socialLinks = store.rulesConfig.socialLinks;
    if (rawSocials) {
      const nextSocials = [];
      for (let i = 0; i < rawSocials.length; i++) {
        const obj = (rawSocials[i] && typeof rawSocials[i] === 'object'
          ? rawSocials[i]
          : {}) as Record<string, unknown>;
        const name = sanitizeText(obj.name, 60);
        const href = sanitizeSafeUrl(obj.href);
        if (!name) continue;
        if (!href) {
          res.status(400).json({
            error: `Invalid link URL for "${name}". Please enter a full https:// link.`,
          });
          return;
        }
        const typeCandidate = sanitizeText(obj.type, 20) as SocialLinkType;
        nextSocials.push({
          id: normalizeId(obj.id, 'social', i),
          name,
          subtitle: sanitizeText(obj.subtitle, 60),
          href,
          type: VALID_SOCIAL_TYPES.has(typeCandidate) ? typeCandidate : 'whatsapp',
          color: sanitizeRuleColor(obj.color, 'cyan'),
        });
      }
      socialLinks = nextSocials;
    }

    const sanitizeRulesList = (list: unknown, prefix: string, fallback: typeof store.rulesConfig.sellerRules) => {
      if (!Array.isArray(list)) return fallback;
      return list
        .slice(0, 30)
        .map((item, idx) => {
          const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
          const text = sanitizeText(obj.text, 400);
          const title = sanitizeText(obj.title, 80);
          return {
            id: normalizeId(obj.id, prefix, idx),
            code: sanitizeText(obj.code, 24) || `${prefix.toUpperCase()} ${String(idx + 1).padStart(2, '0')}`,
            title: title || 'Rule',
            text,
            color: sanitizeRuleColor(obj.color, 'cyan'),
          };
        })
        .filter((r) => r.text.length > 0 || r.title.length > 0);
    };

    const safetyNotices = Array.isArray(raw.safetyNotices)
      ? raw.safetyNotices
          .slice(0, 12)
          .map((item, idx) => {
            const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
            return {
              id: normalizeId(obj.id, 'safety', idx),
              title: sanitizeText(obj.title, 80),
              text: sanitizeText(obj.text, 240),
              color: sanitizeRuleColor(obj.color, 'rose'),
            };
          })
          .filter((n) => n.title.length > 0)
      : store.rulesConfig.safetyNotices;

    const updated: StoreRulesConfig = {
      storeBrand: sanitizeText(raw.storeBrand, 60) || store.rulesConfig.storeBrand,
      welcomeTitle: sanitizeText(raw.welcomeTitle, 120) || store.rulesConfig.welcomeTitle,
      welcomeSubtitle: sanitizeText(raw.welcomeSubtitle, 320),
      noticeBanner: sanitizeText(raw.noticeBanner, 120) || store.rulesConfig.noticeBanner,
      adminPhones,
      socialLinks,
      sellerRules: sanitizeRulesList(raw.sellerRules, 'seller', store.rulesConfig.sellerRules),
      buyerRules: sanitizeRulesList(raw.buyerRules, 'buyer', store.rulesConfig.buyerRules),
      safetyNotices,
      closingTitle: sanitizeText(raw.closingTitle, 100) || store.rulesConfig.closingTitle,
      closingSubtitle: sanitizeText(raw.closingSubtitle, 180),
      updatedAt: new Date().toISOString(),
    };

    store.rulesConfig = updated;
    saveStore(store);
    broadcastEvent('rules_updated', { updatedAt: updated.updatedAt });
    res.json({ rulesConfig: updated });
  });

  // Direct escrow order reservation endpoint (no OTP required)
  app.post('/api/orders', (req, res) => {
    const accountId = sanitizeText(req.body?.accountId, 120);
    const paymentMethod = sanitizeText(req.body?.paymentMethod, 60) || 'UPI Instant';
    const buyerHandle = sanitizeText(req.body?.buyerHandle, 60);

    const account = store.accounts.find((a) => a.id === accountId);
    if (!account) {
      res.status(404).json({ error: 'Account listing not found.' });
      return;
    }
    if (account.status === 'Sold' || account.status === 'Archived') {
      res.status(409).json({ error: 'This account is no longer available for purchase.' });
      return;
    }

    const orderRef = `#FF-${Math.floor(10000 + crypto.randomInt(0, 89999))}`;
    const newOrder: BuyerOrder = {
      id: `ord_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      orderRef,
      accountId: account.id,
      accountTitle: account.title,
      accountUid: account.uid,
      price: account.price,
      paymentMethod,
      buyerHandle: buyerHandle || undefined,
      status: 'reserved',
      createdAt: new Date().toISOString(),
    };

    store.orders.unshift(newOrder);
    store.orders = store.orders.slice(0, 200);
    saveStore(store);

    res.status(201).json({ order: newOrder });
  });

  // Public read of real published reviews
  app.get('/api/reviews', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.json({
      reviews: store.reviews.filter((r) => r.status !== 'hidden'),
    });
  });

  // Direct buyer feedback & single proof screenshot submission (no OTP required)
  app.post('/api/reviews', (req, res) => {
    const clientIp = String(req.ip || req.socket.remoteAddress || 'unknown');
    if (!checkReviewRateLimit(clientIp)) {
      res.status(429).json({
        error: 'Too many feedback submissions recently. Please wait a few minutes and try again.',
      });
      return;
    }

    const requestedOrderRef = sanitizeText(req.body?.orderRef, 40);
    const matchedOrder = requestedOrderRef
      ? store.orders.find((o) => o.orderRef.toLowerCase() === requestedOrderRef.toLowerCase())
      : undefined;

    const handle = sanitizeText(req.body?.handle, 60);
    const comment = sanitizeText(req.body?.comment, 600);
    const ratingNum = Number.parseInt(String(req.body?.rating ?? 5), 10);
    const rating = Number.isNaN(ratingNum) ? 5 : Math.max(1, Math.min(5, ratingNum));

    if (handle.length < 2) {
      res.status(400).json({ error: 'Please enter your name or gamer handle (at least 2 characters).' });
      return;
    }
    if (comment.length < 8) {
      res.status(400).json({ error: 'Please share a short feedback message (at least 8 characters).' });
      return;
    }

    let screenshotUrl: string | undefined;
    if (typeof req.body?.screenshotDataUrl === 'string' && req.body.screenshotDataUrl.trim()) {
      try {
        const { mimeType, buffer } = parseDataUrl(req.body.screenshotDataUrl);
        screenshotUrl = saveValidatedUpload(buffer, mimeType);
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Invalid proof screenshot upload.',
        });
        return;
      }
    }

    const newReview: AccountReview = {
      id: `rev_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      handle,
      badge: screenshotUrl ? 'Proof Attached' : 'Buyer Review',
      comment,
      purchaseNote: matchedOrder
        ? `Purchased: ${matchedOrder.accountTitle} (${matchedOrder.orderRef})`
        : requestedOrderRef
          ? `Order Ref: ${requestedOrderRef}`
          : 'Direct Store Feedback',
      accountTag: matchedOrder
        ? `${matchedOrder.accountTitle} (#${matchedOrder.accountUid})`
        : undefined,
      verifiedOrderRef: matchedOrder?.orderRef || requestedOrderRef || undefined,
      rating,
      screenshotUrl,
      status: 'published',
      isStoreSeed: false,
      createdAt: new Date().toISOString(),
    };

    store.reviews.unshift(newReview);
    store.reviews = store.reviews.slice(0, 100);
    saveStore(store);
    broadcastEvent('reviews_updated', { reviewId: newReview.id });

    res.status(201).json({ review: newReview });
  });

  // Admin authentication status
  app.get('/api/admin/status', (req, res) => {
    const hasEnvPasscode = Boolean(process.env.ADMIN_ACCESS_CODE?.trim());
    const hasBootstrapped = Boolean(store.adminCredential);
    const actor = getBearerActor(req);
    res.json({
      configured: hasEnvPasscode || hasBootstrapped,
      needsBootstrap: !hasEnvPasscode && !hasBootstrapped,
      authenticated: Boolean(actor),
      actor,
    });
  });

  // Two-layer owner-only admin password endpoints (require verified soumya721429@gmail.com Firebase ID token)
  app.post('/api/admin/owner/status', async (req, res) => {
    const owner = await verifyOwnerFirebaseToken(req);
    if (!owner) {
      res.status(403).json({ error: 'Only verified store owner Gmail is authorized.' });
      return;
    }
    const hasEnvPasscode = Boolean(process.env.ADMIN_ACCESS_CODE?.trim());
    const hasServerCredential = Boolean(store.adminCredential?.hash && store.adminCredential?.salt);
    res.json({ hasEnvPasscode, hasServerCredential, email: owner.email });
  });

  app.post('/api/admin/owner/sync-credential', async (req, res) => {
    const owner = await verifyOwnerFirebaseToken(req);
    if (!owner) {
      res.status(403).json({ error: 'Only verified store owner Gmail is authorized.' });
      return;
    }
    if (process.env.ADMIN_ACCESS_CODE?.trim()) {
      res.json({ synced: false, managedByEnv: true });
      return;
    }
    if (store.adminCredential) {
      res.json({ synced: true, alreadyPresent: true });
      return;
    }
    const salt = sanitizeText(req.body?.salt, 128);
    const hash = sanitizeText(req.body?.hash, 256);
    if (!/^[a-f0-9]{16,128}$/i.test(salt) || !/^[a-f0-9]{64,256}$/i.test(hash)) {
      res.status(400).json({ error: 'Invalid stored credential format.' });
      return;
    }
    store.adminCredential = {
      salt,
      hash,
      createdAt: new Date().toISOString(),
    };
    saveStore(store);
    res.json({ synced: true });
  });

  app.post('/api/admin/owner/setup', async (req, res) => {
    const owner = await verifyOwnerFirebaseToken(req);
    if (!owner) {
      res.status(403).json({ error: 'Only verified store owner Gmail is authorized.' });
      return;
    }
    if (process.env.ADMIN_ACCESS_CODE?.trim()) {
      res.status(403).json({
        error: 'Admin password is managed via ADMIN_ACCESS_CODE in Settings -> Secrets.',
      });
      return;
    }
    const forceReset = Boolean(req.body?.forceReset);
    if (store.adminCredential && !forceReset) {
      res.status(409).json({ error: 'Admin password is already set. Please enter it to unlock.' });
      return;
    }
    const passcode = sanitizeText(req.body?.passcode, 128);
    if (passcode.length < 6) {
      res.status(400).json({ error: 'Choose a secure admin password with at least 6 characters.' });
      return;
    }
    const { salt, hash } = hashPassword(passcode);
    store.adminCredential = {
      salt,
      hash,
      createdAt: new Date().toISOString(),
    };
    saveStore(store);
    const actor = owner.email;
    res.json({ token: signToken(actor), actor, credential: { salt, hash } });
  });

  app.post('/api/admin/owner/verify', async (req, res) => {
    const owner = await verifyOwnerFirebaseToken(req);
    if (!owner) {
      res.status(403).json({ error: 'Only verified store owner Gmail is authorized.' });
      return;
    }
    const passcode = sanitizeText(req.body?.passcode, 128);
    if (!passcode) {
      res.status(400).json({ error: 'Enter your private admin password.' });
      return;
    }

    const envCode = process.env.ADMIN_ACCESS_CODE?.trim();
    if (envCode) {
      if (!verifySecretString(passcode, envCode)) {
        res.status(401).json({ error: 'Incorrect admin password.' });
        return;
      }
      res.json({ token: signToken(owner.email), actor: owner.email });
      return;
    }

    if (!store.adminCredential) {
      res.status(404).json({ error: 'No admin password saved yet. Please create one.' });
      return;
    }

    const ok = verifyScryptPassword(passcode, store.adminCredential.salt, store.adminCredential.hash);
    if (!ok) {
      res.status(401).json({ error: 'Incorrect admin password.' });
      return;
    }
    res.json({ token: signToken(owner.email), actor: owner.email });
  });

  // One-time first-run admin claim when ADMIN_ACCESS_CODE is unset (protected by verified owner token)
  app.post('/api/admin/bootstrap', async (req, res) => {
    const owner = await verifyOwnerFirebaseToken(req);
    if (!owner) {
      res.status(403).json({ error: 'Only verified store owner Gmail can claim the admin password.' });
      return;
    }
    if (process.env.ADMIN_ACCESS_CODE?.trim()) {
      res.status(403).json({
        error: 'Admin passcode is managed via ADMIN_ACCESS_CODE environment configuration.',
      });
      return;
    }
    if (store.adminCredential) {
      res.status(409).json({ error: 'Admin passcode has already been claimed. Please sign in.' });
      return;
    }
    const passcode = sanitizeText(req.body?.passcode, 128);
    if (passcode.length < 6) {
      res.status(400).json({ error: 'Choose an admin passcode with at least 6 characters.' });
      return;
    }
    const { salt, hash } = hashPassword(passcode);
    store.adminCredential = {
      salt,
      hash,
      createdAt: new Date().toISOString(),
    };
    saveStore(store);
    const actor = owner.email;
    const token = signToken(actor);
    res.json({ token, actor });
  });

  // Admin login
  app.post('/api/admin/login', async (req, res) => {
    const owner = await verifyOwnerFirebaseToken(req);
    if (!owner) {
      res.status(403).json({ error: 'Sign in with your verified store owner Gmail first.' });
      return;
    }
    const passcode = sanitizeText(req.body?.passcode, 128);
    if (!passcode) {
      res.status(400).json({ error: 'Enter your admin passcode.' });
      return;
    }

    const envCode = process.env.ADMIN_ACCESS_CODE?.trim();
    if (envCode) {
      if (!verifySecretString(passcode, envCode)) {
        res.status(401).json({ error: 'Incorrect admin passcode.' });
        return;
      }
      const actor = owner.email;
      res.json({ token: signToken(actor), actor });
      return;
    }

    if (!store.adminCredential) {
      res.status(400).json({ error: 'Admin passcode is not set up yet.' });
      return;
    }

    const ok = verifyScryptPassword(passcode, store.adminCredential.salt, store.adminCredential.hash);
    if (!ok) {
      res.status(401).json({ error: 'Incorrect admin passcode.' });
      return;
    }
    const actor = owner.email;
    res.json({ token: signToken(actor), actor });
  });

  // Protected audit log endpoint
  app.get('/api/admin/audit', requireAdmin, (_req, res) => {
    res.json({
      auditLogs: store.auditLogs.slice(0, 100),
      analyses: store.analyses.slice(0, 30),
    });
  });

  // Admin direct screenshot upload
  app.post('/api/admin/upload', requireAdmin, (req, res) => {
    const dataUrl = req.body?.dataUrl;
    if (typeof dataUrl !== 'string' || !dataUrl.trim()) {
      res.status(400).json({ error: 'Missing image data.' });
      return;
    }
    try {
      const { mimeType, buffer } = parseDataUrl(dataUrl);
      const storedUrl = saveValidatedUpload(buffer, mimeType);
      res.json({ storedUrl });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Invalid screenshot upload.',
      });
    }
  });

  // Admin review moderation endpoints
  app.get('/api/admin/reviews', requireAdmin, (_req, res) => {
    res.json({ reviews: store.reviews });
  });

  app.patch('/api/admin/reviews/:id', requireAdmin, (req, res) => {
    const review = store.reviews.find((r) => r.id === req.params.id);
    if (!review) {
      res.status(404).json({ error: 'Feedback entry not found.' });
      return;
    }
    const status = req.body?.status === 'hidden' ? 'hidden' : 'published';
    review.status = status;
    if (typeof req.body?.badge === 'string') {
      review.badge = sanitizeText(req.body.badge, 40) || review.badge;
    }
    saveStore(store);
    broadcastEvent('reviews_updated', { reviewId: review.id });
    res.json({ review });
  });

  app.delete('/api/admin/reviews/:id', requireAdmin, (req, res) => {
    const idx = store.reviews.findIndex((r) => r.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Feedback entry not found.' });
      return;
    }
    const [removed] = store.reviews.splice(idx, 1);
    saveStore(store);
    broadcastEvent('reviews_updated', { reviewId: removed.id });
    res.json({ deletedId: removed.id });
  });

  // Admin create a brand-new Free Fire ID listing (optionally archiving/marking sold/deleting an old ID)
  app.post('/api/admin/accounts', requireAdmin, (req, res) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const title = sanitizeText(body.title, 100);
    const uid = sanitizeText(body.uid, 20).replace(/[^0-9]/g, '').slice(0, 16);
    if (!title) {
      res.status(400).json({ error: 'Account title / profile name is required.' });
      return;
    }
    if (uid.length < 6) {
      res.status(400).json({ error: 'Enter a valid numeric UID (at least 6 digits).' });
      return;
    }

    const levelNum = Number.parseInt(String(body.level ?? 1).replace(/[^0-9]/g, ''), 10);
    const level = Number.isNaN(levelNum) ? 1 : Math.max(1, Math.min(120, levelNum));
    const priceNum = Number.parseFloat(String(body.price ?? 0).replace(/[^0-9.]/g, ''));
    const price = Number.isNaN(priceNum) ? 0 : Math.max(0, Math.min(100000, priceNum));
    const tierCandidate = sanitizeText(body.tier, 30) as AccountTier;
    const tier: AccountTier = VALID_TIERS.has(tierCandidate) ? tierCandidate : 'Heroic';
    const statusCandidate = sanitizeText(body.status, 20) as AccountStatus;
    const status: AccountStatus = VALID_STATUSES.has(statusCandidate) ? statusCandidate : 'Available';
    const imageUrl = isSafeImageUrl(body.imageUrl)
      ? body.imageUrl.trim()
      : store.accounts[0]?.imageUrl || '/src/assets/images/regenerated_image_1798358314267.jpg';
    const additionalImages = Array.isArray(body.additionalImages)
      ? body.additionalImages.filter(isSafeImageUrl).filter((u) => u !== imageUrl).slice(0, 20)
      : [];

    let newId = slugifyId(title);
    if (store.accounts.some((a) => a.id === newId)) {
      newId = `${newId}-${Date.now().toString(36).slice(-4)}`;
    }

    const manualIdNo = sanitizeText(body.sellerId, 32);
    const computedIdNo =
      !manualIdNo || manualIdNo.toLowerCase() === 'auto'
        ? getNextAutoIdNo(store.accounts)
        : manualIdNo;
    const ownerName = sanitizeText(body.sellerName, 60) || 'Dip';
    const whatsappDisplay = sanitizeText(body.whatsappDisplay, 30) || '8695119855';
    const whatsappDigits = normalizeWhatsappDigits(whatsappDisplay);

    const defaultSeller = {
      name: ownerName,
      phoneDisplay: whatsappDisplay,
      phoneDigits: whatsappDigits,
      sellerId: computedIdNo,
      replyTime: '~3 MIN REPLY',
      defaultOrderRef: `#BV-${Math.floor(10000 + crypto.randomInt(0, 89999))}`,
    };

    const rawVault = (body.vaultHighlights && typeof body.vaultHighlights === 'object'
      ? body.vaultHighlights
      : {}) as Record<string, unknown>;
    const rawArmory = (body.armory && typeof body.armory === 'object'
      ? body.armory
      : {}) as Record<string, unknown>;
    const rawStats = (body.profileStatsOverride && typeof body.profileStatsOverride === 'object'
      ? body.profileStatsOverride
      : {}) as Record<string, unknown>;

    const likesVal = sanitizeText(rawStats.cardStat1Value ?? body.likes, 40) || '—';
    const rankVal = sanitizeText(rawStats.cardStat2Value ?? body.rank, 40) || tier;
    const goldVal = sanitizeText(rawStats.detailStat4Value ?? body.gold, 40) || '—';
    const badgeVal = sanitizeText(rawStats.detailStat6Value ?? body.badge, 40) || 'Verified';

    const newAccount: FreeFireAccount = {
      id: newId,
      title,
      uid,
      server: sanitizeText(body.server, 40) || 'IND',
      tier,
      tierBadgeStyle: tier === 'Grandmaster' || tier === 'OG Veteran' ? 'primary' : 'tertiary',
      level,
      price,
      status,
      shortDescription:
        sanitizeText(body.shortDescription, 420) ||
        `Verified Free Fire MAX account ${title} (UID #${uid}, Lv. ${level}) ready for direct WhatsApp escrow handoff.`,
      kdRatio: sanitizeText(body.kdRatio, 20) || likesVal,
      headshotRate: sanitizeText(body.headshotRate, 20) || rankVal,
      matchesPlayed: sanitizeText(body.matchesPlayed, 20) || '—',
      totalBooyahs: sanitizeText(body.totalBooyahs, 20) || '—',
      bindType: sanitizeText(body.bindType, 40) || 'Google Bind',
      bindTransferNote:
        sanitizeText(body.bindTransferNote, 240) ||
        'Clean Google bind — live email, password, and 2FA change performed during escrow call.',
      imageUrl,
      additionalImages,
      imageAlt: `${title} Free Fire MAX profile screenshot showing UID ${uid}`,
      fallbackGradient: 'from-bg-section via-card to-bg-secondary',
      tags: mergeTags(
        Array.isArray(body.tags) ? body.tags.map((t) => sanitizeText(t, 48)) : [],
        [title, uid, `#${uid}`, tier, status]
      ),
      vaultHighlights: {
        bundleLabel: sanitizeText(rawVault.bundleLabel, 30) || 'BUNDLE',
        bundle: sanitizeText(rawVault.bundle, 60) || 'Featured Set',
        ogItemLabel: sanitizeText(rawVault.ogItemLabel, 30) || 'VETERAN TAG',
        ogItem: sanitizeText(rawVault.ogItem, 60) || 'Verified',
        evoGunsLabel: sanitizeText(rawVault.evoGunsLabel, 30) || 'WEAPONS',
        evoGuns: sanitizeText(rawVault.evoGuns, 60) || 'Armory Listed',
        diamondsLabel: sanitizeText(rawVault.diamondsLabel, 30) || 'DIAMONDS',
        diamonds: sanitizeText(rawVault.diamonds, 30) || '0+',
      },
      profileStatsOverride: {
        cardStat1Label: sanitizeText(rawStats.cardStat1Label, 24) || 'LIKES',
        cardStat1Value: likesVal,
        cardStat2Label: sanitizeText(rawStats.cardStat2Label, 24) || 'RANK',
        cardStat2Value: rankVal,
        detailStat3Label: sanitizeText(rawStats.detailStat3Label, 24) || 'LIKES',
        detailStat3Value: sanitizeText(rawStats.detailStat3Value, 40) || likesVal,
        detailStat4Label: sanitizeText(rawStats.detailStat4Label, 24) || 'GOLD COINS',
        detailStat4Value: goldVal,
        detailStat5Label: sanitizeText(rawStats.detailStat5Label, 24) || 'RANK',
        detailStat5Value: sanitizeText(rawStats.detailStat5Value, 40) || rankVal,
        detailStat6Label: sanitizeText(rawStats.detailStat6Label, 24) || 'BADGE',
        detailStat6Value: badgeVal,
      },
      armory: {
        evoTitle: sanitizeText(rawArmory.evoTitle, 60) || 'Weapons & Evo Armory',
        evoDetails: sanitizeText(rawArmory.evoDetails, 600) || 'Listed from verified account screenshots.',
        bundlesTitle: sanitizeText(rawArmory.bundlesTitle, 60) || 'Rare Bundles & Outfits',
        bundlesDetails: sanitizeText(rawArmory.bundlesDetails, 700) || 'Check screenshots for showcased outfits.',
        credibilityTitle: sanitizeText(rawArmory.credibilityTitle, 60) || 'Account Details & Guild',
        credibilityDetails: sanitizeText(rawArmory.credibilityDetails, 600) || 'Verified by store admin.',
      },
      seller: defaultSeller,
      updatedAt: new Date().toISOString(),
      soldAt: status === 'Sold' ? new Date().toISOString() : undefined,
    };

    // Place new ID at the top of the catalog
    store.accounts.unshift(newAccount);

    const actor = (req as Request & { adminActor?: string }).adminActor || 'Store Admin';
    const replaceAccountId = sanitizeText(body.replaceAccountId, 120);
    const replaceMode = sanitizeText(body.replaceMode, 20); // 'archive' | 'sold' | 'delete'
    let replacedSummary: FreeFireAccount | null = null;

    if (replaceAccountId && replaceAccountId !== newAccount.id) {
      const oldIdx = store.accounts.findIndex((a) => a.id === replaceAccountId);
      if (oldIdx !== -1) {
        const oldBefore = clone(store.accounts[oldIdx]);
        replacedSummary = oldBefore;
        if (replaceMode === 'delete') {
          store.accounts.splice(oldIdx, 1);
        } else if (replaceMode === 'sold') {
          const soldIso = new Date().toISOString();
          store.accounts[oldIdx].status = 'Sold';
          store.accounts[oldIdx].soldAt = store.accounts[oldIdx].soldAt || soldIso;
          store.accounts[oldIdx].updatedAt = soldIso;
        } else {
          store.accounts[oldIdx].status = 'Archived';
          store.accounts[oldIdx].soldAt = undefined;
          store.accounts[oldIdx].updatedAt = new Date().toISOString();
        }
        store.auditLogs.unshift({
          id: `log_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
          timestamp: new Date().toISOString(),
          accountId: oldBefore.id,
          accountTitle: oldBefore.title,
          action: 'account_replace',
          actor,
          approvedFields: [`replaced_by:${newAccount.id}`, `old_action:${replaceMode || 'archive'}`],
          before: oldBefore,
          after: replaceMode === 'delete' ? null : clone(store.accounts[oldIdx]),
        });
      }
    }

    const logEntry: AuditLogEntry = {
      id: `log_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      timestamp: new Date().toISOString(),
      accountId: newAccount.id,
      accountTitle: newAccount.title,
      action: 'account_create',
      actor,
      approvedFields: ['created', ...(replacedSummary ? [`replaced:${replacedSummary.id}`] : [])],
      before: null,
      after: clone(newAccount),
    };
    store.auditLogs.unshift(logEntry);
    store.auditLogs = store.auditLogs.slice(0, 100);
    saveStore(store);

    broadcastEvent('catalog_updated', { accountId: newAccount.id });
    res.status(201).json({ account: newAccount, accounts: store.accounts, logEntry });
  });

  // Protected atomic update for an existing account record (supports AI approval & full manual edit)
  app.put('/api/admin/accounts/:id', requireAdmin, (req, res) => {
    const idx = store.accounts.findIndex((a) => a.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Account record not found.' });
      return;
    }

    const before = clone(store.accounts[idx]);
    const next = clone(before);
    const updates = (req.body?.updates && typeof req.body.updates === 'object'
      ? req.body.updates
      : {}) as Record<string, unknown>;
    const allowFullEdit = Boolean(req.body?.fullEdit);
    const approvedFields: string[] = Array.isArray(req.body?.approvedFields)
      ? req.body.approvedFields.filter((f: unknown): f is string => typeof f === 'string')
      : Object.keys(updates);
    const approvedSet = new Set(approvedFields);

    const appliedFields: string[] = [];

    if (approvedSet.has('title') && typeof updates.title === 'string') {
      const val = sanitizeText(updates.title, 100);
      if (val && val.toLowerCase() !== 'not detected') {
        next.title = val;
        appliedFields.push('title');
      }
    }

    if (approvedSet.has('uid') && typeof updates.uid === 'string') {
      const digits = updates.uid.replace(/[^0-9]/g, '').slice(0, 16);
      if (digits.length >= 6) {
        next.uid = digits;
        appliedFields.push('uid');
      }
    }

    if (approvedSet.has('server') && typeof updates.server === 'string' && allowFullEdit) {
      const val = sanitizeText(updates.server, 40);
      if (val) {
        next.server = val;
        appliedFields.push('server');
      }
    }

    if (approvedSet.has('level')) {
      const lvl = Number.parseInt(String(updates.level).replace(/[^0-9]/g, ''), 10);
      if (!Number.isNaN(lvl) && lvl >= 1 && lvl <= 120) {
        next.level = lvl;
        appliedFields.push('level');
      }
    }

    if (approvedSet.has('tier') && typeof updates.tier === 'string') {
      const tierCandidate = updates.tier.trim() as AccountTier;
      if (VALID_TIERS.has(tierCandidate)) {
        next.tier = tierCandidate;
        next.tierBadgeStyle =
          tierCandidate === 'Grandmaster' || tierCandidate === 'OG Veteran'
            ? 'primary'
            : 'tertiary';
        appliedFields.push('tier');
      }
    }

    if (allowFullEdit && approvedSet.has('price')) {
      const priceVal = Number.parseFloat(String(updates.price).replace(/[^0-9.]/g, ''));
      if (!Number.isNaN(priceVal) && priceVal >= 0 && priceVal <= 100000) {
        next.price = priceVal;
        appliedFields.push('price');
      }
    }

    if (allowFullEdit && approvedSet.has('status') && typeof updates.status === 'string') {
      const statusCandidate = updates.status.trim() as AccountStatus;
      if (VALID_STATUSES.has(statusCandidate)) {
        next.status = statusCandidate;
        if (statusCandidate === 'Sold') {
          next.soldAt = before.status === 'Sold' && before.soldAt ? before.soldAt : new Date().toISOString();
        } else {
          next.soldAt = undefined;
        }
        appliedFields.push('status');
      }
    }

    if (allowFullEdit && approvedSet.has('bindType') && typeof updates.bindType === 'string') {
      const val = sanitizeText(updates.bindType, 40);
      if (val) {
        next.bindType = val;
        appliedFields.push('bindType');
      }
    }

    if (allowFullEdit && approvedSet.has('bindTransferNote') && typeof updates.bindTransferNote === 'string') {
      const val = sanitizeText(updates.bindTransferNote, 260);
      if (val) {
        next.bindTransferNote = val;
        appliedFields.push('bindTransferNote');
      }
    }

    if (approvedSet.has('shortDescription') && typeof updates.shortDescription === 'string') {
      const val = sanitizeText(updates.shortDescription, 420);
      if (val && val.toLowerCase() !== 'not detected') {
        next.shortDescription = val;
        appliedFields.push('shortDescription');
      }
    }

    if (approvedSet.has('likes') && typeof updates.likes === 'string') {
      const val = sanitizeText(updates.likes, 40);
      if (val && val.toLowerCase() !== 'not detected') {
        next.profileStatsOverride = {
          cardStat1Label: 'LIKES',
          cardStat1Value: val,
          cardStat2Label: next.profileStatsOverride?.cardStat2Label || 'RANK',
          cardStat2Value: next.profileStatsOverride?.cardStat2Value || next.tier,
          detailStat3Label: 'LIKES',
          detailStat3Value: val,
          detailStat4Label: next.profileStatsOverride?.detailStat4Label || 'GOLD COINS',
          detailStat4Value: next.profileStatsOverride?.detailStat4Value || '—',
          detailStat5Label: next.profileStatsOverride?.detailStat5Label || 'RANK',
          detailStat5Value: next.profileStatsOverride?.detailStat5Value || next.tier,
          detailStat6Label: next.profileStatsOverride?.detailStat6Label || 'BADGE',
          detailStat6Value: next.profileStatsOverride?.detailStat6Value || 'Verified',
        };
        appliedFields.push('likes');
      }
    }

    if (approvedSet.has('gold') && typeof updates.gold === 'string') {
      const val = sanitizeText(updates.gold, 40);
      if (val && val.toLowerCase() !== 'not detected') {
        next.profileStatsOverride = {
          cardStat1Label: next.profileStatsOverride?.cardStat1Label || 'LIKES',
          cardStat1Value: next.profileStatsOverride?.cardStat1Value || '—',
          cardStat2Label: next.profileStatsOverride?.cardStat2Label || 'RANK',
          cardStat2Value: next.profileStatsOverride?.cardStat2Value || next.tier,
          detailStat3Label: next.profileStatsOverride?.detailStat3Label || 'LIKES',
          detailStat3Value: next.profileStatsOverride?.detailStat3Value || '—',
          detailStat4Label: 'GOLD COINS',
          detailStat4Value: val,
          detailStat5Label: next.profileStatsOverride?.detailStat5Label || 'RANK',
          detailStat5Value: next.profileStatsOverride?.detailStat5Value || next.tier,
          detailStat6Label: next.profileStatsOverride?.detailStat6Label || 'BADGE',
          detailStat6Value: next.profileStatsOverride?.detailStat6Value || 'Verified',
        };
        appliedFields.push('gold');
      }
    }

    if (approvedSet.has('diamonds') && typeof updates.diamonds === 'string') {
      const val = sanitizeText(updates.diamonds, 30);
      if (val && val.toLowerCase() !== 'not detected') {
        next.vaultHighlights.diamonds = val;
        appliedFields.push('diamonds');
      }
    }

    if (allowFullEdit && approvedSet.has('bundle') && typeof updates.bundle === 'string') {
      const val = sanitizeText(updates.bundle, 60);
      if (val) {
        next.vaultHighlights.bundle = val;
        appliedFields.push('bundle');
      }
    }

    if (allowFullEdit && approvedSet.has('evoGuns') && typeof updates.evoGuns === 'string') {
      const val = sanitizeText(updates.evoGuns, 60);
      if (val) {
        next.vaultHighlights.evoGuns = val;
        appliedFields.push('evoGuns');
      }
    }

    if (approvedSet.has('rank') && typeof updates.rank === 'string') {
      const val = sanitizeText(updates.rank, 60);
      if (val && val.toLowerCase() !== 'not detected') {
        next.profileStatsOverride = {
          cardStat1Label: next.profileStatsOverride?.cardStat1Label || 'LIKES',
          cardStat1Value: next.profileStatsOverride?.cardStat1Value || '—',
          cardStat2Label: 'RANK',
          cardStat2Value: val.slice(0, 14),
          detailStat3Label: next.profileStatsOverride?.detailStat3Label || 'LIKES',
          detailStat3Value: next.profileStatsOverride?.detailStat3Value || '—',
          detailStat4Label: next.profileStatsOverride?.detailStat4Label || 'GOLD COINS',
          detailStat4Value: next.profileStatsOverride?.detailStat4Value || '—',
          detailStat5Label: 'RANK',
          detailStat5Value: val.slice(0, 24),
          detailStat6Label: next.profileStatsOverride?.detailStat6Label || 'BADGE',
          detailStat6Value: next.profileStatsOverride?.detailStat6Value || 'Verified',
        };
        appliedFields.push('rank');
      }
    }

    if (approvedSet.has('veteranStatus') && typeof updates.veteranStatus === 'string') {
      const val = sanitizeText(updates.veteranStatus, 60);
      if (val && val.toLowerCase() !== 'not detected') {
        next.vaultHighlights.ogItem = val.slice(0, 24);
        next.vaultHighlights.ogItemLabel = 'VETERAN TAG';
        appliedFields.push('veteranStatus');
      }
    }

    if (approvedSet.has('evoDetails') && typeof updates.evoDetails === 'string') {
      const val = sanitizeText(updates.evoDetails, 600);
      if (val && val.toLowerCase() !== 'not detected') {
        next.armory.evoDetails = val;
        appliedFields.push('evoDetails');
      }
    }

    if (approvedSet.has('bundlesDetails') && typeof updates.bundlesDetails === 'string') {
      const val = sanitizeText(updates.bundlesDetails, 700);
      if (val && val.toLowerCase() !== 'not detected') {
        next.armory.bundlesDetails = val;
        appliedFields.push('bundlesDetails');
      }
    }

    if (approvedSet.has('credibilityDetails') && typeof updates.credibilityDetails === 'string') {
      const val = sanitizeText(updates.credibilityDetails, 600);
      if (val && val.toLowerCase() !== 'not detected') {
        next.armory.credibilityDetails = val;
        appliedFields.push('credibilityDetails');
      }
    }

    if (approvedSet.has('replacePrimaryImage') && typeof updates.replacePrimaryImage === 'string') {
      const url = updates.replacePrimaryImage.trim();
      if (isSafeImageUrl(url)) {
        next.imageUrl = url;
        next.imageAlt = `${next.title} Free Fire MAX profile screenshot showing UID ${next.uid}`;
        appliedFields.push('imageUrl');
      }
    }

    if (allowFullEdit && approvedSet.has('imageUrl') && typeof updates.imageUrl === 'string') {
      const url = updates.imageUrl.trim();
      if (url === '' || isSafeImageUrl(url)) {
        next.imageUrl = url;
        next.imageAlt = `${next.title} Free Fire MAX profile screenshot showing UID ${next.uid}`;
        if (!appliedFields.includes('imageUrl')) appliedFields.push('imageUrl');
      }
    }

    if (approvedSet.has('additionalImages') && Array.isArray(updates.additionalImages)) {
      const validExtras = updates.additionalImages
        .filter((u): u is string => isSafeImageUrl(u) && u.trim() !== next.imageUrl)
        .slice(0, 20);
      next.additionalImages = validExtras;
      appliedFields.push('additionalImages');
    }

    // Rebuild searchable tags automatically from updated data
    const extraTags: string[] = [
      next.title,
      next.uid,
      `#${next.uid}`,
      next.tier,
      next.vaultHighlights.ogItem,
      next.vaultHighlights.bundle,
      ...next.armory.evoDetails.split(/[,.;]+/).slice(0, 6),
      ...next.armory.bundlesDetails.split(/[,.;]+/).slice(0, 8),
    ];
    if (/evo|lv\.?\s*7/i.test(next.armory.evoDetails + ' ' + next.shortDescription)) {
      extraTags.push('evo');
    }
    if (/naruto|madara/i.test(next.armory.bundlesDetails + ' ' + next.shortDescription)) {
      extraTags.push('naruto');
    }
    if (/cobra/i.test(next.armory.bundlesDetails + ' ' + next.armory.evoDetails)) {
      extraTags.push('cobra');
    }
    if (/7 years/i.test(next.vaultHighlights.ogItem + ' ' + next.armory.credibilityDetails)) {
      extraTags.push('7 years old');
    }
    next.tags = mergeTags(next.tags, extraTags);

    // Keep immutable record ID; preserve price/seller/status/bindType during AI-only updates
    next.id = before.id;
    next.seller = clone(before.seller);
    if (allowFullEdit) {
      if (approvedSet.has('sellerId') && typeof updates.sellerId === 'string') {
        const val = sanitizeText(updates.sellerId, 32);
        next.seller.sellerId =
          !val || val.toLowerCase() === 'auto'
            ? getNextAutoIdNo(store.accounts.filter((a) => a.id !== before.id))
            : val;
        appliedFields.push('sellerId');
      }
      if (approvedSet.has('sellerName') && typeof updates.sellerName === 'string') {
        const val = sanitizeText(updates.sellerName, 60);
        if (val) {
          next.seller.name = val;
          appliedFields.push('sellerName');
        }
      }
      if (approvedSet.has('whatsappDisplay') && typeof updates.whatsappDisplay === 'string') {
        const val = sanitizeText(updates.whatsappDisplay, 30);
        if (val) {
          next.seller.phoneDisplay = val;
          next.seller.phoneDigits = normalizeWhatsappDigits(val);
          appliedFields.push('whatsappDisplay');
        }
      }
    } else {
      next.price = before.price;
      next.status = before.status;
      next.bindType = before.bindType;
    }
    next.updatedAt = new Date().toISOString();
    if (req.body?.analysisId) {
      next.lastAnalyzedAt = next.updatedAt;
    }

    store.accounts[idx] = next;

    const actor = (req as Request & { adminActor?: string }).adminActor || 'Store Admin';
    const logEntry: AuditLogEntry = {
      id: `log_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      timestamp: new Date().toISOString(),
      accountId: before.id,
      accountTitle: next.title,
      action: req.body?.analysisId ? 'ai_update' : 'manual_update',
      actor,
      approvedFields: appliedFields,
      analysisId: typeof req.body?.analysisId === 'string' ? req.body.analysisId : undefined,
      before,
      after: clone(next),
    };
    store.auditLogs.unshift(logEntry);
    store.auditLogs = store.auditLogs.slice(0, 100);
    saveStore(store);

    broadcastEvent('catalog_updated', { accountId: next.id });
    res.json({ account: next, logEntry });
  });

  // Protected delete endpoint (with audit snapshot so admin can rollback)
  app.delete('/api/admin/accounts/:id', requireAdmin, (req, res) => {
    const idx = store.accounts.findIndex((a) => a.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Account record not found.' });
      return;
    }
    const [removed] = store.accounts.splice(idx, 1);
    const actor = (req as Request & { adminActor?: string }).adminActor || 'Store Admin';
    const logEntry: AuditLogEntry = {
      id: `log_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      timestamp: new Date().toISOString(),
      accountId: removed.id,
      accountTitle: removed.title,
      action: 'account_delete',
      actor,
      approvedFields: ['deleted'],
      before: clone(removed),
      after: null,
    };
    store.auditLogs.unshift(logEntry);
    store.auditLogs = store.auditLogs.slice(0, 100);
    saveStore(store);

    broadcastEvent('catalog_updated', { accountId: removed.id, deleted: true });
    res.json({ deletedId: removed.id, logEntry });
  });

  // Protected rollback endpoint
  app.post('/api/admin/rollback/:logId', requireAdmin, (req, res) => {
    const logIdx = store.auditLogs.findIndex((l) => l.id === req.params.logId);
    if (logIdx === -1) {
      res.status(404).json({ error: 'Audit log entry not found.' });
      return;
    }
    const targetLog = store.auditLogs[logIdx];
    const actor = (req as Request & { adminActor?: string }).adminActor || 'Store Admin';
    const accIdx = store.accounts.findIndex((a) => a.id === targetLog.accountId);

    let restored: FreeFireAccount | null = null;
    let currentBeforeRollback: FreeFireAccount | null = null;

    if (targetLog.action === 'account_create' && !targetLog.before) {
      // Undoing a creation removes the newly created account
      if (accIdx !== -1) {
        currentBeforeRollback = clone(store.accounts[accIdx]);
        store.accounts.splice(accIdx, 1);
      }
    } else if (targetLog.before) {
      // Undoing an edit, delete, or replace restores the before snapshot
      restored = clone(targetLog.before);
      restored.updatedAt = new Date().toISOString();
      if (accIdx !== -1) {
        currentBeforeRollback = clone(store.accounts[accIdx]);
        store.accounts[accIdx] = restored;
      } else {
        store.accounts.unshift(restored);
      }
    } else {
      res.status(400).json({ error: 'This audit entry does not have a rollback snapshot.' });
      return;
    }

    const rollbackEntry: AuditLogEntry = {
      id: `log_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      timestamp: new Date().toISOString(),
      accountId: targetLog.accountId,
      accountTitle: restored?.title || targetLog.accountTitle,
      action: 'rollback',
      actor,
      approvedFields: ['rollback'],
      before: currentBeforeRollback,
      after: restored ? clone(restored) : null,
    };
    targetLog.rolledBackBy = rollbackEntry.id;
    store.auditLogs.unshift(rollbackEntry);
    saveStore(store);

    broadcastEvent('catalog_updated', { accountId: targetLog.accountId });
    res.json({ account: restored, accounts: store.accounts, logEntry: rollbackEntry });
  });

  // Admin buyer orders inspection & completion status
  app.get('/api/admin/orders', requireAdmin, (_req, res) => {
    res.json({ orders: store.orders });
  });

  app.patch('/api/admin/orders/:id', requireAdmin, (req, res) => {
    const order = store.orders.find((o) => o.id === req.params.id);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    order.status = req.body?.status === 'completed' ? 'completed' : 'reserved';
    saveStore(store);
    res.json({ order });
  });

  // Development vs Production static hosting
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Deep & Musu X FF Store server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
