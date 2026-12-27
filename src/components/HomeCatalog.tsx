import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Eye,
  Images,
  Lock,
  MessageCircle,
  RotateCcw,
  Search,
  SearchX,
  Shield,
  ShieldCheck,
  ShoppingBag,
  UserCheck,
} from 'lucide-react';
import { TIER_OPTIONS } from '../data/accounts';
import {
  formatCountdown,
  getSoldOutRemainingMs,
  isSoldOutExpiredFromBrowse,
} from '../shared/soldStatus';
import type { AccountReview, AccountTier, FreeFireAccount } from '../shared/types';
import { AccountImage } from './AccountImage';
import { CustomerFeedbackSection } from './CustomerFeedbackSection';

interface HomeCatalogProps {
  accounts: FreeFireAccount[];
  reviews: AccountReview[];
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
  onSelectAccount: (accountId: string) => void;
  onQuickPurchase: (accountId: string) => void;
  onNavigateSoldOut: () => void;
  onReviewSubmitted: (review: AccountReview) => void;
}

function matchesSearchQuery(account: FreeFireAccount, rawQuery: string): boolean {
  const query = rawQuery.trim().toLowerCase();
  if (!query) return true;

  const normalizedDigits = query.startsWith('#') ? query.slice(1) : query;

  // Rule 1: 2-digit number -> strictly match account level
  if (/^\d{2}$/.test(query)) {
    return account.level === Number(query);
  }

  // Rule 2: 8, 9, or 10-digit number (with optional leading #) -> strictly match UID
  if (/^\d{8,10}$/.test(normalizedDigits)) {
    return account.uid.toLowerCase().includes(normalizedDigits);
  }

  // Other pure numeric lengths (e.g., 1-digit, 3-7 digits like 6080, 11+ digits) -> no false matches
  if (/^\d+$/.test(normalizedDigits)) {
    return false;
  }

  // Rule 3: Characters -> strictly match account name or rank
  const nameAndRankFields = [
    account.title,
    account.tier,
    account.profileStatsOverride?.cardStat2Value ?? '',
    account.profileStatsOverride?.detailStat5Value ?? '',
    account.profileStatsOverride?.detailStat6Value ?? '',
  ]
    .join(' ')
    .toLowerCase();

  return nameAndRankFields.includes(query);
}

export function HomeCatalog({
  accounts,
  reviews,
  isLoading,
  error,
  onRetry,
  onSelectAccount,
  onQuickPurchase,
  onNavigateSoldOut,
  onReviewSubmitted,
}: HomeCatalogProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [quickFilter, setQuickFilter] = useState<string>('all');
  const [nowMs, setNowMs] = useState(() => Date.now());

  const hasActiveSoldInList = useMemo(
    () => accounts.some((a) => a.status === 'Sold' && !isSoldOutExpiredFromBrowse(a, nowMs)),
    [accounts, nowMs]
  );

  useEffect(() => {
    if (!hasActiveSoldInList) return;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [hasActiveSoldInList]);

  const totalSoldOutCount = useMemo(
    () => accounts.filter((a) => a.status === 'Sold').length,
    [accounts]
  );

  const browseVisibleAccounts = useMemo(
    () => accounts.filter((a) => !isSoldOutExpiredFromBrowse(a, nowMs)),
    [accounts, nowMs]
  );

  const filteredAccounts = useMemo(() => {
    const matched = browseVisibleAccounts.filter((account) => {
      // Single unified right-hand dropdown filter (Tier, Level, Price, or Rare Item)
      let matchDropdown = true;
      if (quickFilter.startsWith('tier:')) {
        matchDropdown = account.tier === quickFilter.slice('tier:'.length);
      } else if (quickFilter.startsWith('level:')) {
        const minLvl = parseInt(quickFilter.slice('level:'.length), 10);
        matchDropdown = account.level >= minLvl;
      } else if (quickFilter.startsWith('price:')) {
        const maxP = parseInt(quickFilter.slice('price:'.length), 10);
        matchDropdown = account.price <= maxP;
      } else if (quickFilter.startsWith('item:')) {
        const keyword = quickFilter.slice('item:'.length);
        const searchable = [
          account.shortDescription,
          account.armory.evoDetails,
          account.armory.bundlesDetails,
          account.armory.credibilityDetails,
          account.vaultHighlights.bundle,
          account.vaultHighlights.ogItem,
          account.vaultHighlights.evoGuns,
          ...account.tags,
        ]
          .join(' ')
          .toLowerCase();
        matchDropdown = searchable.includes(keyword);
      }

      if (!matchDropdown) return false;
      return matchesSearchQuery(account, searchQuery);
    });

    // Always place Sold Out IDs after the last available/reserved ID
    const available = matched.filter((a) => a.status !== 'Sold');
    const sold = matched.filter((a) => a.status === 'Sold');
    return [...available, ...sold];
  }, [browseVisibleAccounts, searchQuery, quickFilter]);

  const hasActiveFilters = searchQuery.trim().length > 0 || quickFilter !== 'all';

  const handleResetFilters = () => {
    setSearchQuery('');
    setQuickFilter('all');
  };

  return (
    <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 md:px-8 py-4 flex flex-col gap-8">
      {/* 1. Single-Line Compact Search & Filter Bar */}
      <section
        aria-label="Search and filter Free Fire accounts"
        className="rounded-xl bg-bg-section/90 backdrop-blur-md border border-cyan/25 px-2.5 py-2 shadow-[0_8px_24px_rgba(0,0,0,0.38)] flex items-center gap-2 flex-nowrap"
      >
        <div className="flex-1 min-w-0 relative flex items-center">
          <Search
            className="w-4 h-4 absolute left-3 text-cyan/80 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            aria-label="Search by name, rank, 2-digit level, or 8 to 10 digit UID"
            placeholder="Name, rank, 2-digit level, or 8–10 digit UID..."
            className="w-full h-9 pl-9 pr-3 rounded-lg bg-bg-secondary border border-cyan/20 text-text-primary placeholder:text-text-secondary/75 font-body text-body-sm focus:border-cyan focus:ring-1 focus:ring-cyan focus:outline-none transition-colors"
          />
        </div>

        <select
          aria-label="Filter by level, price, tier, or rare items"
          value={quickFilter}
          onChange={(e) => setQuickFilter(e.target.value)}
          className={`h-9 w-[142px] sm:w-[190px] shrink-0 px-2.5 rounded-lg bg-bg-secondary border font-body text-body-sm focus:border-cyan focus:ring-1 focus:ring-cyan focus:outline-none transition-colors cursor-pointer ${
            quickFilter !== 'all'
              ? 'border-cyan text-cyan'
              : 'border-cyan/25 text-text-primary'
          }`}
        >
          <option value="all">Filter: All IDs</option>
          <optgroup label="Rank / Tier">
            {TIER_OPTIONS.filter((t) => t.value !== 'all').map((option) => (
              <option key={option.value} value={`tier:${option.value}`}>
                Tier: {option.label}
              </option>
            ))}
          </optgroup>
          <optgroup label="Account Level">
            <option value="level:60">Level 60+</option>
            <option value="level:70">Level 70+</option>
            <option value="level:80">Level 80+</option>
          </optgroup>
          <optgroup label="Price">
            <option value="price:150">Price Under $150</option>
            <option value="price:200">Price Under $200</option>
            <option value="price:250">Price Under $250</option>
            <option value="price:300">Price Under $300</option>
          </optgroup>
          <optgroup label="Rare Items">
            <option value="item:evo">Lv. 7 Max Evo</option>
            <option value="item:naruto">Naruto Collab</option>
            <option value="item:7 years old">7 Years Old Veteran</option>
            <option value="item:cobra">Cobra Emote</option>
          </optgroup>
        </select>

        {hasActiveFilters && (
          <button
            type="button"
            onClick={handleResetFilters}
            aria-label="Reset search and filter"
            title="Reset filters"
            className="h-9 px-2.5 rounded-lg border border-purple/60 bg-card text-text-primary hover:border-cyan hover:text-cyan font-label text-label-sm inline-flex items-center justify-center gap-1 transition-all shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Reset</span>
          </button>
        )}

        <span className="hidden md:inline-block font-mono text-mono-sm text-cyan tabular-nums whitespace-nowrap shrink-0 pl-1">
          {isLoading ? '...' : `${filteredAccounts.length}/${browseVisibleAccounts.length}`}
        </span>
      </section>

      {/* 2. Browse Verified IDs Heading + Product Cards Grid */}
      <section aria-label="Browse verified Free Fire IDs" className="flex flex-col gap-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h1 className="font-headline text-headline-lg text-text-primary text-balance">
              Browse Verified IDs
            </h1>
            <p className="font-body text-body-md text-text-secondary">
              Real profile screenshots, verified UIDs, and instant WhatsApp escrow handoff.
            </p>
          </div>
          {totalSoldOutCount > 0 && (
            <button
              type="button"
              onClick={onNavigateSoldOut}
              className="self-start sm:self-auto inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-danger/15 border border-danger/45 text-dark-error hover:bg-danger/25 transition-all font-label text-label-sm font-bold whitespace-nowrap cursor-pointer"
            >
              <span>View Sold Out IDs ({totalSoldOutCount})</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Error State */}
        {error && !isLoading && (
          <div className="rounded-2xl bg-card border border-danger/50 p-8 text-center flex flex-col items-center gap-3 shadow-lg">
            <AlertTriangle className="w-10 h-10 text-danger" aria-hidden="true" />
            <h2 className="font-headline text-headline-sm text-text-primary">
              Unable to load marketplace listings
            </h2>
            <p className="font-body text-body-md text-text-secondary max-w-md">{error}</p>
            <button
              type="button"
              onClick={onRetry}
              className="px-5 py-2.5 rounded-lg bg-cyan text-bg-main font-label text-label-lg hover:brightness-110 transition-all cursor-pointer"
            >
              Retry Loading
            </button>
          </div>
        )}

        {/* Loading Skeleton Grid (connected strictly to real fetch state) */}
        {isLoading && (
          <div
            aria-label="Loading account cards"
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6"
          >
            {[0, 1, 2, 3].map((slot) => (
              <div
                key={slot}
                className="rounded-2xl bg-card border border-cyan/20 overflow-hidden flex flex-col shadow-xl"
              >
                <div className="aspect-video skeleton-shimmer" />
                <div className="p-4 flex flex-col gap-3 flex-1">
                  <div className="h-5 w-2/3 rounded skeleton-shimmer" />
                  <div className="h-3.5 w-1/2 rounded skeleton-shimmer" />
                  <div className="h-12 w-full rounded skeleton-shimmer" />
                  <div className="grid grid-cols-2 gap-2 pt-2">
                    <div className="h-10 rounded skeleton-shimmer" />
                    <div className="h-10 rounded skeleton-shimmer" />
                  </div>
                </div>
                <div className="px-4 py-3 bg-bg-secondary/60 border-t border-cyan/15 flex items-center justify-between">
                  <div className="h-6 w-20 rounded skeleton-shimmer" />
                  <div className="h-9 w-24 rounded skeleton-shimmer" />
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Live Account Cards Grid */}
        {!isLoading && !error && filteredAccounts.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6 items-stretch">
            {filteredAccounts.map((account) => (
              <AccountCard
                key={account.id}
                account={account}
                countdownRemainingMs={
                  account.status === 'Sold' ? getSoldOutRemainingMs(account, nowMs) : null
                }
                onSelect={() => onSelectAccount(account.id)}
                onPurchase={() => onQuickPurchase(account.id)}
              />
            ))}
          </div>
        )}

        {/* Empty State */}
        {!isLoading && !error && filteredAccounts.length === 0 && (
          <div className="rounded-2xl bg-card border border-cyan/25 p-10 text-center flex flex-col items-center gap-3 shadow-xl">
            <SearchX className="w-11 h-11 text-cyan/70" aria-hidden="true" />
            <h2 className="font-headline text-headline-sm text-text-primary">
              No matching Free Fire IDs found
            </h2>
            <p className="font-body text-body-md text-text-secondary max-w-md">
              Try clearing your search term, rank tier, rare item, or price filters to view all
              available listings.
            </p>
            <button
              type="button"
              onClick={handleResetFilters}
              className="mt-1 px-5 py-2.5 rounded-lg bg-cyan text-bg-main font-label text-label-lg hover:brightness-110 transition-all cursor-pointer"
            >
              Reset Filters
            </button>
          </div>
        )}
      </section>

      {/* 3. Buyer & Seller Protection */}
      <section aria-label="Buyer and seller protection" className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="section-card p-6 flex flex-col gap-3">
          <div className="w-10 h-10 rounded-lg bg-cyan/15 border border-cyan/35 text-cyan flex items-center justify-center">
            <ShieldCheck className="w-5 h-5" aria-hidden="true" />
          </div>
          <h3 className="font-headline text-headline-sm text-text-primary">Buyer Protection</h3>
          <ul className="flex flex-col gap-2 font-body text-body-md text-text-secondary">
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-success mt-1 shrink-0" aria-hidden="true" />
              <span>Real profile screenshots matched against UID before every listing goes live.</span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-success mt-1 shrink-0" aria-hidden="true" />
              <span>Live Gmail, recovery email, and 2FA change performed during handoff.</span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-success mt-1 shrink-0" aria-hidden="true" />
              <span>All listing updates and screenshots are manually reviewed by the store admin.</span>
            </li>
          </ul>
        </div>

        <div className="section-card p-6 flex flex-col gap-3">
          <div className="w-10 h-10 rounded-lg bg-purple/15 border border-purple/35 text-purple flex items-center justify-center">
            <Lock className="w-5 h-5" aria-hidden="true" />
          </div>
          <h3 className="font-headline text-headline-sm text-text-primary">Seller Protection</h3>
          <ul className="flex flex-col gap-2 font-body text-body-md text-text-secondary">
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-success mt-1 shrink-0" aria-hidden="true" />
              <span>Escrow reservation reference created before account credentials are shared.</span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-success mt-1 shrink-0" aria-hidden="true" />
              <span>Protected admin dashboard preserves price, seller info, and listing audit history.</span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-success mt-1 shrink-0" aria-hidden="true" />
              <span>Direct WhatsApp handoff keeps communication verified with a traceable Order Ref.</span>
            </li>
          </ul>
        </div>
      </section>

      {/* 5. Store & Buying Rules */}
      <section
        id="handoff"
        aria-label="Store and buying rules"
        className="flex flex-col gap-5 scroll-mt-24"
      >
        <div>
          <h2 className="font-headline text-headline-md text-text-primary">
            Store &amp; Buying Rules
          </h2>
          <p className="font-body text-body-md text-text-secondary">
            Please read these simple rules before purchasing or transferring any Free Fire ID.
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="section-card p-6 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="font-mono text-mono-md text-cyan">RULE 01</span>
              <Shield className="w-5 h-5 text-cyan/80" aria-hidden="true" />
            </div>
            <h3 className="font-title text-title-lg text-text-primary">
              Inspect &amp; Verify First
            </h3>
            <p className="font-body text-body-md text-text-secondary">
              Carefully check the account UID, level, screenshots, and listed items before buying.
              Save your Order Reference to complete the transfer safely on WhatsApp.
            </p>
          </div>
          <div className="section-card p-6 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="font-mono text-mono-md text-purple">RULE 02</span>
              <MessageCircle className="w-5 h-5 text-purple/80" aria-hidden="true" />
            </div>
            <h3 className="font-title text-title-lg text-text-primary">
              Official Desk Only
            </h3>
            <p className="font-body text-body-md text-text-secondary">
              Complete all payments and transfers strictly through the official WhatsApp Desk with
              your Order Reference. Never trust third-party DMs or outside links.
            </p>
          </div>
          <div className="section-card p-6 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="font-mono text-mono-md text-success">RULE 03</span>
              <UserCheck className="w-5 h-5 text-success/80" aria-hidden="true" />
            </div>
            <h3 className="font-title text-title-lg text-text-primary">
              Secure Bind &amp; Final Sale
            </h3>
            <p className="font-body text-body-md text-text-secondary">
              Change the Gmail password, recovery info, and 2FA live during the transfer call. Once
              full access is handed over and confirmed, all sales are final.
            </p>
          </div>
        </div>
      </section>

      {/* 6. Verified Buyer Feedback & Proof Screenshots (single upload slot + scrollable overflow) */}
      <CustomerFeedbackSection
        reviews={reviews}
        onReviewSubmitted={onReviewSubmitted}
      />
    </main>
  );
}

export interface AccountCardProps {
  account: FreeFireAccount;
  countdownRemainingMs?: number | null;
  onSelect: () => void;
  onPurchase: () => void;
}

function getSpecialityBullets(description: string): string[] {
  const normalized = description.trim();
  if (!normalized) return [];

  const parts = normalized
    .split(/\s*(?:\r?\n|•|·|;|\|)\s*|\s+with\s+|,\s+(?:and\s+)?|\s+&\s+(?=\d)/i)
    .map((item) => item.trim().replace(/^and\s+/i, '').replace(/\.+$/, '').trim())
    .filter(Boolean)
    .map((item) => item.charAt(0).toUpperCase() + item.slice(1));

  return parts.length > 0 ? parts : [normalized];
}

export function AccountCard({
  account,
  countdownRemainingMs = null,
  onSelect,
  onPurchase,
}: AccountCardProps) {
  const isSoldOut = account.status === 'Sold';
  const showCountdown = isSoldOut && countdownRemainingMs !== null && countdownRemainingMs > 0;
  const screenshotCount = new Set(
    [account.imageUrl, ...(account.additionalImages ?? [])].filter(Boolean)
  ).size;
  const specialityBullets = getSpecialityBullets(account.shortDescription);
  const rankBadgeClass =
    account.tierBadgeStyle === 'primary'
      ? 'bg-purple/90 text-text-primary border border-purple/50'
      : 'bg-cyan text-bg-main border border-cyan/70 font-bold';

  return (
    <article
      className={`market-card h-full overflow-hidden flex flex-col relative ${
        isSoldOut ? 'border-danger/45 opacity-95' : ''
      }`}
    >
      {/* Separate elevated image container with cyan/danger outline */}
      <div className="p-3 pb-0">
        <button
          type="button"
          onClick={onSelect}
          className={`relative aspect-video w-full rounded-xl overflow-hidden border bg-bg-secondary block text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan ${
            isSoldOut ? 'border-danger/55' : 'border-cyan/40'
          }`}
        >
          <AccountImage
            account={account}
            className={`w-full h-full object-cover transition-transform duration-300 ${
              isSoldOut ? 'grayscale-[65%] brightness-[0.55]' : 'market-card-img'
            }`}
          />
          {isSoldOut && (
            <div
              aria-label="Sold out"
              className="absolute inset-0 bg-bg-main/45 backdrop-blur-[1.5px] pointer-events-none z-10"
            />
          )}
          <div className="absolute top-2.5 left-2.5 z-20">
            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-bg-main/85 backdrop-blur-sm border border-cyan/50 text-cyan font-mono text-mono-sm tabular-nums shadow">
              LVL {account.level}
            </span>
          </div>
          <div className="absolute top-2.5 right-2.5 z-20 flex items-center gap-1.5">
            {account.status && account.status !== 'Available' && (
              <span
                className={
                  isSoldOut
                    ? 'inline-flex items-center px-2 py-0.5 rounded-md bg-danger text-white font-label text-label-sm font-bold shadow'
                    : 'inline-flex items-center px-2 py-0.5 rounded-md bg-warning/90 text-bg-main font-label text-label-sm font-bold shadow'
                }
              >
                {isSoldOut ? 'SOLD OUT' : account.status.toUpperCase()}
              </span>
            )}
            <span
              className={`inline-flex items-center px-2 py-0.5 rounded-md backdrop-blur-sm font-label text-label-sm shadow ${rankBadgeClass}`}
            >
              {account.tier.toUpperCase()}
            </span>
          </div>
          {showCountdown && (
            <div className="absolute bottom-2.5 left-2.5 z-20 pointer-events-none">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-bg-main/90 border border-warning/60 text-warning font-mono text-[11px] font-bold tabular-nums shadow">
                <Clock className="w-3 h-3" aria-hidden="true" />
                <span>{formatCountdown(countdownRemainingMs)}</span>
              </span>
            </div>
          )}
          {screenshotCount > 1 && (
            <div className="absolute bottom-2.5 right-2.5 z-20 pointer-events-none">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-bg-main/88 backdrop-blur-sm border border-cyan/45 text-cyan font-mono text-[11px] font-bold tabular-nums shadow">
                <Images className="w-3 h-3" aria-hidden="true" />
                <span>{screenshotCount}</span>
              </span>
            </div>
          )}
        </button>
      </div>

      {/* Card Title & UID */}
      <header className="px-4 pt-3.5 pb-1 flex flex-col gap-0.5">
        <button
          type="button"
          onClick={onSelect}
          className="text-left hover:text-cyan transition-colors cursor-pointer"
        >
          <h3 className={`font-title text-title-lg truncate ${isSoldOut ? 'text-text-secondary' : 'text-text-primary'}`}>
            {account.title}
          </h3>
        </button>
        <p className="font-mono text-mono-sm text-cyan/90 tabular-nums">
          UID #{account.uid} · {account.server}
        </p>
      </header>

      {/* Body details */}
      <div className="px-4 py-2.5 flex-1 flex flex-col justify-between gap-3">
        <ul
          aria-label={`${account.title} specialities`}
          className="font-body text-body-sm text-text-secondary space-y-1 text-pretty"
        >
          {specialityBullets.map((point, index) => (
            <li key={`${account.id}-spec-${index}`} className="flex items-start gap-2 leading-snug">
              <span
                aria-hidden="true"
                className={`w-1.5 h-1.5 rounded-full mt-1.5 shrink-0 ${isSoldOut ? 'bg-danger/70' : 'bg-cyan'}`}
              />
              <span>{point}</span>
            </li>
          ))}
        </ul>

        {/* Special / Evo / Bundle Highlights */}
        <div className="grid grid-cols-2 gap-2 text-left">
          <div className="rounded-lg bg-bg-secondary/90 border border-cyan/15 px-2.5 py-2 min-w-0">
            <span className="font-label text-label-sm text-text-secondary block truncate">
              {account.vaultHighlights.bundleLabel ?? 'BUNDLE'}
            </span>
            <span className="font-title text-body-sm font-semibold text-text-primary block truncate">
              {account.vaultHighlights.bundle}
            </span>
          </div>
          <div className="rounded-lg bg-bg-secondary/90 border border-purple/20 px-2.5 py-2 min-w-0">
            <span className="font-label text-label-sm text-text-secondary block truncate">
              {account.vaultHighlights.evoGunsLabel ?? 'WEAPONS'}
            </span>
            <span className="font-title text-body-sm font-semibold text-text-primary block truncate">
              {account.vaultHighlights.evoGuns}
            </span>
          </div>
        </div>

        {/* Stat Strip */}
        <div className="grid grid-cols-2 gap-2 pt-2.5 border-t border-cyan/15">
          <div>
            <span className="font-label text-label-sm text-text-secondary block">
              {account.profileStatsOverride?.cardStat1Label ?? 'LIKES'}
            </span>
            <span className="font-mono text-mono-md text-cyan tabular-nums">
              {account.profileStatsOverride?.cardStat1Value ?? account.kdRatio}
            </span>
          </div>
          <div>
            <span className="font-label text-label-sm text-text-secondary block">
              {account.profileStatsOverride?.cardStat2Label ?? 'RANK'}
            </span>
            <span className="font-mono text-mono-md text-purple tabular-nums">
              {account.profileStatsOverride?.cardStat2Value ?? account.headshotRate}
            </span>
          </div>
        </div>
      </div>

      {/* Footer Price + Actions */}
      <footer className="px-4 py-3 bg-bg-secondary/90 border-t border-cyan/20 flex items-center justify-between gap-2">
        <span
          className={`font-mono text-mono-lg tabular-nums shrink-0 ${
            isSoldOut ? 'text-text-secondary line-through' : 'text-text-primary'
          }`}
        >
          ${account.price.toFixed(0)}
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onSelect}
            className="inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-lg bg-card-elevated border border-cyan/35 text-text-primary hover:border-cyan hover:text-cyan transition-all font-label text-label-sm whitespace-nowrap cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Details</span>
          </button>
          {isSoldOut ? (
            <button
              type="button"
              disabled
              className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg bg-danger/20 border border-danger/50 text-dark-error font-label text-label-sm font-bold whitespace-nowrap cursor-not-allowed"
            >
              <span>Sold Out</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onPurchase}
              className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg bg-cyan text-bg-main font-label text-label-sm font-bold hover:brightness-110 transition-all shadow-[0_0_12px_rgba(0,200,255,0.28)] whitespace-nowrap cursor-pointer"
            >
              <ShoppingBag className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Buy</span>
            </button>
          )}
        </div>
      </footer>
    </article>
  );
}
