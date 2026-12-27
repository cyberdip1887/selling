export type AccountTier = 'Grandmaster' | 'Heroic' | 'OG Veteran' | 'Diamond';

export type AccountStatus = 'Available' | 'Reserved' | 'Sold' | 'Archived';

export interface AccountReview {
  id: string;
  handle: string;
  badge: string;
  comment: string;
  purchaseNote: string;
  rating?: number;
  screenshotUrl?: string;
  createdAt?: string;
  accountTag?: string;
  verifiedOrderRef?: string;
  phoneMasked?: string;
  status?: 'published' | 'hidden';
  isStoreSeed?: boolean;
}

export interface BuyerOrder {
  id: string;
  orderRef: string;
  accountId: string;
  accountTitle: string;
  accountUid: string;
  price: number;
  paymentMethod: string;
  buyerPhone?: string;
  buyerPhoneMasked?: string;
  buyerHandle?: string;
  status: 'reserved' | 'completed';
  createdAt: string;
}

export interface FreeFireAccount {
  id: string;
  title: string;
  uid: string;
  server: string;
  tier: AccountTier;
  tierBadgeStyle: 'primary' | 'tertiary';
  level: number;
  price: number;
  status?: AccountStatus;
  shortDescription: string;
  kdRatio: string;
  headshotRate: string;
  matchesPlayed: string;
  totalBooyahs: string;
  bindType: string;
  bindTransferNote: string;
  imageUrl: string;
  additionalImages?: string[];
  imageAlt: string;
  fallbackGradient: string;
  tags: string[];
  vaultHighlights: {
    bundle: string;
    ogItem: string;
    evoGuns: string;
    diamonds: string;
    bundleLabel?: string;
    ogItemLabel?: string;
    evoGunsLabel?: string;
    diamondsLabel?: string;
  };
  profileStatsOverride?: {
    cardStat1Label: string;
    cardStat1Value: string;
    cardStat2Label: string;
    cardStat2Value: string;
    detailStat3Label: string;
    detailStat3Value: string;
    detailStat4Label: string;
    detailStat4Value: string;
    detailStat5Label: string;
    detailStat5Value: string;
    detailStat6Label: string;
    detailStat6Value: string;
  };
  armory: {
    evoTitle: string;
    evoDetails: string;
    bundlesTitle: string;
    bundlesDetails: string;
    credibilityTitle: string;
    credibilityDetails: string;
  };
  seller: {
    name: string;
    phoneDisplay: string;
    phoneDigits: string;
    sellerId: string;
    replyTime: string;
    defaultOrderRef: string;
  };
  updatedAt?: string;
  soldAt?: string;
  lastAnalyzedAt?: string;
}

export interface ExtractedFieldEvidence {
  value: string;
  confidence: 'high' | 'medium' | 'low' | 'not_detected';
  sources: string[];
}

export interface FieldConflict {
  field: string;
  label: string;
  values: Array<{ value: string; source: string }>;
}

export interface AiAnalysisResult {
  analysisId: string;
  accountId: string;
  createdAt: string;
  model: string;
  screenshots: Array<{ label: string; storedUrl?: string }>;
  extracted: {
    profileName: ExtractedFieldEvidence;
    uid: ExtractedFieldEvidence;
    level: ExtractedFieldEvidence;
    rank: ExtractedFieldEvidence;
    suggestedTier: ExtractedFieldEvidence;
    likes: ExtractedFieldEvidence;
    gold: ExtractedFieldEvidence;
    diamonds: ExtractedFieldEvidence;
    guild: ExtractedFieldEvidence;
    language: ExtractedFieldEvidence;
    veteranStatus: ExtractedFieldEvidence;
    bio: ExtractedFieldEvidence;
    evoGuns: ExtractedFieldEvidence;
    rareGunSkins: ExtractedFieldEvidence;
    rareBundles: ExtractedFieldEvidence;
    characters: ExtractedFieldEvidence;
    specialItems: ExtractedFieldEvidence;
  };
  conflicts: FieldConflict[];
  uncertainFields: string[];
  suggestedTitle: string;
  suggestedDescription: string;
  summaryNotes: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  accountId: string;
  accountTitle: string;
  action:
    | 'ai_update'
    | 'manual_update'
    | 'rollback'
    | 'screenshot_replace'
    | 'account_create'
    | 'account_delete'
    | 'account_replace';
  actor: string;
  approvedFields: string[];
  analysisId?: string;
  rolledBackBy?: string;
  before: FreeFireAccount | null;
  after: FreeFireAccount | null;
}

export interface AdminStatusResponse {
  configured: boolean;
  needsBootstrap: boolean;
  authenticated: boolean;
  actor: string | null;
}

export interface AutoFillAccountFields {
  title: string;
  uid: string;
  server: string;
  level: string;
  tier: AccountTier | '';
  likes: string;
  rank: string;
  gold: string;
  diamonds: string;
  bundle: string;
  evoGuns: string;
  veteranStatus: string;
  shortDescription: string;
  evoDetails: string;
  bundlesDetails: string;
  credibilityDetails: string;
}

export interface AutoFillResponse {
  fields: AutoFillAccountFields;
  filledCount: number;
  summaryNotes: string;
  model: string;
}

export type RuleColorTheme =
  | 'amber'
  | 'emerald'
  | 'cyan'
  | 'purple'
  | 'rose'
  | 'sky'
  | 'orange'
  | 'indigo'
  | 'teal'
  | 'pink';

export interface StoreRuleCard {
  id: string;
  code: string;
  title: string;
  text: string;
  color: RuleColorTheme;
}

export interface StoreAdminPhone {
  id: string;
  label: string;
  display: string;
  digits: string;
}

export type SocialLinkType = 'instagram' | 'whatsapp' | 'channel' | 'website';

export interface StoreSocialLink {
  id: string;
  name: string;
  subtitle: string;
  href: string;
  type: SocialLinkType;
  color: RuleColorTheme;
}

export interface StoreSafetyNotice {
  id: string;
  title: string;
  text: string;
  color: RuleColorTheme;
}

export interface StoreRulesConfig {
  storeBrand: string;
  welcomeTitle: string;
  welcomeSubtitle: string;
  noticeBanner: string;
  adminPhones: StoreAdminPhone[];
  socialLinks: StoreSocialLink[];
  sellerRules: StoreRuleCard[];
  buyerRules: StoreRuleCard[];
  safetyNotices: StoreSafetyNotice[];
  closingTitle: string;
  closingSubtitle: string;
  updatedAt?: string;
}

