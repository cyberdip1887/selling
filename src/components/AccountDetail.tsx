import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Expand,
  Images,
  LockOpen,
  MessageCircle,
  Shield,
  ShoppingBag,
  X,
} from 'lucide-react';
import { formatCountdown, getSoldOutRemainingMs } from '../shared/soldStatus';
import type { AccountReview, FreeFireAccount } from '../shared/types';
import { AccountImage } from './AccountImage';
import { SmartImg } from './SmartImg';
import { CustomerFeedbackSection } from './CustomerFeedbackSection';

export interface SavedOrder {
  orderRef: string;
  paymentMethod: string;
  buyerContact: string;
  timestamp: string;
}

interface AccountDetailProps {
  account: FreeFireAccount;
  reviews: AccountReview[];
  savedOrder?: SavedOrder | null;
  onBack: () => void;
  onOpenCheckout: () => void;
  onReviewSubmitted: (review: AccountReview) => void;
}

export function AccountDetail({
  account,
  reviews,
  savedOrder,
  onBack,
  onOpenCheckout,
  onReviewSubmitted,
}: AccountDetailProps) {
  const [copiedUid, setCopiedUid] = useState(false);

  const gallery = useMemo(() => {
    const items = [account.imageUrl, ...(account.additionalImages ?? [])].filter(Boolean);
    return Array.from(new Set(items));
  }, [account.imageUrl, account.additionalImages]);

  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const currentImage = gallery[activeImageIndex] || account.imageUrl;

  useEffect(() => {
    setActiveImageIndex(0);
    setLightboxIndex(null);
  }, [account.id]);

  useEffect(() => {
    if (lightboxIndex === null) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setLightboxIndex(null);
      } else if (event.key === 'ArrowRight') {
        setLightboxIndex((prev) => (prev === null ? null : (prev + 1) % gallery.length));
      } else if (event.key === 'ArrowLeft') {
        setLightboxIndex((prev) =>
          prev === null ? null : (prev - 1 + gallery.length) % gallery.length
        );
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [lightboxIndex, gallery.length]);

  const activeOrderRef = savedOrder?.orderRef || account.seller.defaultOrderRef;

  const handleCopyUid = async () => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(account.uid);
      }
    } catch {
      // Clipboard may be restricted in sandbox frames; still show confirmation.
    }
    setCopiedUid(true);
    window.setTimeout(() => setCopiedUid(false), 1800);
  };

  const isSoldOut = account.status === 'Sold';
  const [nowMs, setNowMs] = useState(() => Date.now());
  const remainingMs = isSoldOut ? getSoldOutRemainingMs(account, nowMs) : 0;

  useEffect(() => {
    if (!isSoldOut || remainingMs <= 0) return;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isSoldOut, remainingMs > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  const rankBadgeClass =
    account.tierBadgeStyle === 'primary'
      ? 'bg-purple/90 text-text-primary border border-purple/50'
      : 'bg-cyan text-bg-main border border-cyan/70 font-bold';

  const rawDigits = (account.seller.phoneDigits || account.seller.phoneDisplay || '918695119855').replace(
    /[^0-9]/g,
    ''
  );
  const waDigits = rawDigits.length === 10 ? `91${rawDigits}` : rawDigits || '918695119855';
  const ownerName = account.seller.name || 'Dip';
  const whatsappDisplay = account.seller.phoneDisplay || '8695119855';
  const whatsappMessage = `Hi ${ownerName.split(' ')[0]}, I completed payment for ${account.title} (UID #${account.uid}, ID No ${account.seller.sellerId}, Order ${activeOrderRef}). Ready for bind transfer.`;
  const whatsappUrl = `https://wa.me/${waDigits}?text=${encodeURIComponent(whatsappMessage)}`;

  return (
    <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 md:px-8 py-6 flex flex-col gap-10">
      {/* Top Breadcrumb */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-cyan hover:text-text-primary transition-colors cursor-pointer font-label text-label-lg"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Back to Account Catalog</span>
        </button>
      </div>

      {/* Account Hero & Purchase Panel */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Media Showcase */}
        <div className="lg:col-span-7 flex flex-col gap-4">
          <button
            type="button"
            onClick={() => setLightboxIndex(activeImageIndex)}
            aria-label={`Open ${account.title} screenshot full screen`}
            className={`group relative rounded-2xl overflow-hidden border bg-bg-secondary aspect-video shadow-[0_18px_48px_rgba(0,0,0,0.5)] w-full block text-left cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan ${
              isSoldOut ? 'border-danger/55' : 'border-cyan/40'
            }`}
          >
            <AccountImage
              account={account}
              srcOverride={currentImage}
              loading="eager"
              className={`w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02] ${
                isSoldOut ? 'grayscale-[65%] brightness-[0.55]' : ''
              }`}
            />
            {isSoldOut && (
              <div
                aria-label="Sold out"
                className="absolute inset-0 bg-bg-main/45 backdrop-blur-[1.5px] pointer-events-none z-10"
              />
            )}
            <div className="absolute top-3.5 left-3.5 z-20 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center px-2.5 py-1 rounded-md bg-bg-main/85 backdrop-blur-sm border border-cyan/50 text-cyan font-mono text-mono-sm tabular-nums">
                LVL {account.level}
              </span>
              <span
                className={`inline-flex items-center px-2.5 py-1 rounded-md backdrop-blur-sm font-label text-label-sm ${rankBadgeClass}`}
              >
                {account.tier.toUpperCase()}
              </span>
              {isSoldOut && (
                <span className="inline-flex items-center px-2.5 py-1 rounded-md bg-danger text-white font-label text-label-sm font-bold shadow">
                  SOLD OUT
                </span>
              )}
            </div>
            {isSoldOut && remainingMs > 0 && (
              <div className="absolute bottom-3.5 left-3.5 z-20 pointer-events-none">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-bg-main/90 border border-warning/60 text-warning font-mono text-mono-sm font-bold tabular-nums shadow">
                  <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{formatCountdown(remainingMs)}</span>
                </span>
              </div>
            )}
            <div className="absolute bottom-3.5 right-3.5 z-20 pointer-events-none">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-bg-main/85 backdrop-blur-sm border border-cyan/45 text-text-primary group-hover:text-cyan font-mono text-[11px] font-semibold shadow transition-colors">
                <Expand className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {activeImageIndex + 1}/{gallery.length} · View Full
                </span>
              </span>
            </div>
          </button>

          {gallery.length > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {gallery.map((imgUrl, idx) => (
                  <button
                    key={imgUrl}
                    type="button"
                    onClick={() => setActiveImageIndex(idx)}
                    aria-label={`View screenshot ${idx + 1}`}
                    className={`w-20 sm:w-24 aspect-video rounded-lg overflow-hidden border transition-all cursor-pointer ${
                      idx === activeImageIndex
                        ? 'border-cyan ring-2 ring-cyan/40'
                        : 'border-cyan/20 opacity-75 hover:opacity-100'
                    }`}
                  >
                    <SmartImg
                      src={imgUrl}
                      alt={`${account.title} screenshot ${idx + 1}`}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() =>
                  document
                    .getElementById('id-screenshots-gallery')
                    ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan/15 border border-cyan/45 text-cyan hover:bg-cyan/25 font-label text-label-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                <Images className="w-3.5 h-3.5" aria-hidden="true" />
                <span>See All {gallery.length} Screenshots</span>
              </button>
            </div>
          )}

          {/* Rare Vault Highlights Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl bg-card border border-cyan/25 p-3.5 flex flex-col gap-1">
              <span className="font-label text-label-sm text-cyan">
                {account.vaultHighlights.bundleLabel ?? 'BUNDLE'}
              </span>
              <span className="font-title text-title-md text-text-primary">
                {account.vaultHighlights.bundle}
              </span>
            </div>
            <div className="rounded-xl bg-card border border-purple/25 p-3.5 flex flex-col gap-1">
              <span className="font-label text-label-sm text-purple">
                {account.vaultHighlights.ogItemLabel ?? 'OG ITEM'}
              </span>
              <span className="font-title text-title-md text-text-primary">
                {account.vaultHighlights.ogItem}
              </span>
            </div>
            <div className="rounded-xl bg-card border border-cyan/25 p-3.5 flex flex-col gap-1">
              <span className="font-label text-label-sm text-cyan">
                {account.vaultHighlights.evoGunsLabel ?? 'WEAPONS'}
              </span>
              <span className="font-title text-title-md text-text-primary">
                {account.vaultHighlights.evoGuns}
              </span>
            </div>
            <div className="rounded-xl bg-card border border-purple/25 p-3.5 flex flex-col gap-1">
              <span className="font-label text-label-sm text-purple">
                {account.vaultHighlights.diamondsLabel ?? 'DIAMONDS'}
              </span>
              <span className="font-mono text-mono-md text-text-primary tabular-nums">
                {account.vaultHighlights.diamonds}
              </span>
            </div>
          </div>
        </div>

        {/* Right Purchase Panel */}
        <aside
          className={`lg:col-span-5 rounded-2xl bg-card border p-6 shadow-[0_18px_48px_rgba(0,0,0,0.45)] flex flex-col gap-5 ${
            isSoldOut ? 'border-danger/45' : 'border-cyan/35'
          }`}
        >
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              {isSoldOut ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-danger/20 border border-danger/55 text-dark-error font-label text-label-sm font-bold whitespace-nowrap shrink-0">
                  SOLD OUT
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-success/15 border border-success/40 text-success font-label text-label-sm whitespace-nowrap shrink-0">
                  <BadgeCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  VERIFIED ESCROW
                </span>
              )}
              <span className="font-mono text-mono-sm text-text-secondary">
                {account.server} SERVER
              </span>
            </div>
            <h1 className="font-headline text-headline-lg text-text-primary mt-1 text-balance">
              {account.title}
            </h1>
            <div className="flex items-center gap-2">
              <span className="font-mono text-mono-md text-cyan tabular-nums">
                UID #{account.uid}
              </span>
              <button
                type="button"
                aria-label={copiedUid ? 'UID copied' : 'Copy account UID'}
                onClick={handleCopyUid}
                className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-cyan/25 bg-card-elevated text-text-primary hover:border-cyan transition-colors cursor-pointer"
              >
                {copiedUid ? (
                  <Check className="w-4 h-4 text-success" aria-hidden="true" />
                ) : (
                  <Copy className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
              {copiedUid && <span className="font-body text-body-sm text-success">Copied</span>}
            </div>
          </div>

          <p className="font-body text-body-md text-text-secondary text-pretty">
            {account.shortDescription}
          </p>

          <div className="rounded-xl bg-bg-secondary border border-cyan/20 p-4 flex items-baseline justify-between gap-3">
            <div>
              <span className="font-label text-label-sm text-text-secondary block">
                {isSoldOut ? 'FINAL SALE PRICE' : 'ESCROW PRICE'}
              </span>
              <span
                className={`font-mono text-headline-lg tabular-nums ${
                  isSoldOut ? 'text-text-secondary line-through' : 'text-text-primary'
                }`}
              >
                ${account.price.toFixed(2)}
              </span>
            </div>
            <span className="font-body text-body-sm text-cyan">{account.bindType}</span>
          </div>

          {isSoldOut && !savedOrder ? (
            <button
              type="button"
              disabled
              className="w-full inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-danger/20 border border-danger/55 text-dark-error font-label text-label-lg font-bold cursor-not-allowed"
            >
              <span>Sold Out — No Longer Available</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenCheckout}
              className="btn-winter-3d w-full inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl font-label font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan"
            >
              <ShoppingBag className="w-5 h-5" aria-hidden="true" />
              <span className="font-label text-label-lg">
                {savedOrder ? 'View Escrow Order Details' : 'Purchase Account'}
              </span>
            </button>
          )}

          <ul className="flex flex-col gap-2.5 pt-3 border-t border-cyan/15">
            <li className="flex items-center gap-2.5 text-text-secondary">
              <LockOpen className="w-4 h-4 text-cyan shrink-0" aria-hidden="true" />
              <span className="font-body text-body-md">{account.bindTransferNote}</span>
            </li>
            <li className="flex items-center gap-2.5 text-text-secondary">
              <Shield className="w-4 h-4 text-purple shrink-0" aria-hidden="true" />
              <span className="font-body text-body-md">
                7-Day anti-recall escrow buyer protection
              </span>
            </li>
          </ul>
        </aside>
      </section>

      {/* All Available ID Screenshots Showcase */}
      <section
        id="id-screenshots-gallery"
        aria-label={`All screenshots for ${account.title}`}
        className="flex flex-col gap-5 scroll-mt-24"
      >
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-cyan font-label text-label-sm mb-1">
              <Images className="w-4 h-4" aria-hidden="true" />
              <span>FULL ID SCREENSHOT GALLERY</span>
            </div>
            <h2 className="font-headline text-headline-md text-text-primary">
              All Available Screenshots ({gallery.length})
            </h2>
            <p className="font-body text-body-md text-text-secondary">
              Every uploaded screenshot for {account.title} (UID #{account.uid}). Tap any image to
              open full screen.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-card border border-cyan/30 text-cyan font-mono text-mono-sm tabular-nums">
            <Images className="w-4 h-4" aria-hidden="true" />
            <span>
              {gallery.length} {gallery.length === 1 ? 'SCREENSHOT' : 'SCREENSHOTS'}
            </span>
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {gallery.map((imgUrl, idx) => {
            const isMain = idx === 0;
            return (
              <figure
                key={`${account.id}-shot-${imgUrl}`}
                className={`group rounded-2xl overflow-hidden bg-card border shadow-[0_14px_38px_rgba(0,0,0,0.45)] flex flex-col ${
                  isMain ? 'md:col-span-2 border-cyan/45' : 'border-cyan/25 hover:border-cyan/55'
                } transition-colors`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setActiveImageIndex(idx);
                    setLightboxIndex(idx);
                  }}
                  aria-label={`Zoom screenshot ${idx + 1} of ${gallery.length}`}
                  className="relative w-full aspect-video bg-bg-secondary overflow-hidden block cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan"
                >
                  <AccountImage
                    account={account}
                    srcOverride={imgUrl}
                    loading={isMain ? 'eager' : 'lazy'}
                    className="w-full h-full object-contain bg-bg-main/80 transition-transform duration-300 group-hover:scale-[1.015]"
                  />
                  <span className="absolute top-3 left-3 px-2.5 py-1 rounded-md bg-bg-main/88 backdrop-blur-sm border border-cyan/45 text-cyan font-mono text-[11px] font-bold tabular-nums shadow">
                    {String(idx + 1).padStart(2, '0')} ·{' '}
                    {isMain ? 'MAIN PROFILE SCREENSHOT' : `SCREENSHOT ${idx + 1}`}
                  </span>
                  <span className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-bg-main/88 backdrop-blur-sm border border-cyan/40 text-text-primary group-hover:text-cyan font-label text-label-sm shadow transition-colors">
                    <Expand className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Full Screen</span>
                  </span>
                </button>
              </figure>
            );
          })}
        </div>
      </section>

      {/* Full Profile Stats Section */}
      <section aria-label="Full profile statistics" className="flex flex-col gap-4">
        <div>
          <h2 className="font-headline text-headline-md text-text-primary">Full Profile Stats</h2>
          <p className="font-body text-body-md text-text-secondary">
            Account details captured directly from the verified profile screenshot.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="rounded-xl bg-card border border-cyan/20 p-4 flex flex-col gap-1">
            <span className="font-label text-label-sm text-text-secondary">ACCOUNT LEVEL</span>
            <span className="font-mono text-mono-lg text-cyan tabular-nums">{account.level}</span>
          </div>
          <div className="rounded-xl bg-card border border-purple/25 p-4 flex flex-col gap-1">
            <span className="font-label text-label-sm text-text-secondary">CURRENT RANK</span>
            <span className="font-title text-title-md text-purple">{account.tier}</span>
          </div>
          <div className="rounded-xl bg-card border border-cyan/20 p-4 flex flex-col gap-1">
            <span className="font-label text-label-sm text-text-secondary">
              {account.profileStatsOverride?.detailStat3Label ?? 'K/D RATIO'}
            </span>
            <span className="font-mono text-mono-lg text-text-primary tabular-nums">
              {account.profileStatsOverride?.detailStat3Value ?? account.kdRatio}
            </span>
          </div>
          <div className="rounded-xl bg-card border border-cyan/20 p-4 flex flex-col gap-1">
            <span className="font-label text-label-sm text-text-secondary">
              {account.profileStatsOverride?.detailStat4Label ?? 'HEADSHOT RATE'}
            </span>
            <span className="font-mono text-mono-lg text-cyan tabular-nums">
              {account.profileStatsOverride?.detailStat4Value ?? account.headshotRate}
            </span>
          </div>
          <div className="rounded-xl bg-card border border-cyan/20 p-4 flex flex-col gap-1">
            <span className="font-label text-label-sm text-text-secondary">
              {account.profileStatsOverride?.detailStat5Label ?? 'MATCHES PLAYED'}
            </span>
            <span className="font-mono text-mono-lg text-text-primary tabular-nums">
              {account.profileStatsOverride?.detailStat5Value ?? account.matchesPlayed}
            </span>
          </div>
          <div className="rounded-xl bg-card border border-purple/25 p-4 flex flex-col gap-1">
            <span className="font-label text-label-sm text-text-secondary">
              {account.profileStatsOverride?.detailStat6Label ?? 'TOTAL BOOYAHS'}
            </span>
            <span className="font-mono text-mono-lg text-text-primary tabular-nums">
              {account.profileStatsOverride?.detailStat6Value ?? account.totalBooyahs}
            </span>
          </div>
        </div>

        {/* Vault & Armory Summary */}
        <div className="rounded-2xl bg-bg-section border border-cyan/25 p-6 grid grid-cols-1 md:grid-cols-3 gap-6 shadow-lg">
          <div className="flex flex-col gap-1.5">
            <span className="font-label text-label-md text-cyan">{account.armory.evoTitle}</span>
            <p className="font-body text-body-md text-text-secondary">{account.armory.evoDetails}</p>
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="font-label text-label-md text-purple">
              {account.armory.bundlesTitle}
            </span>
            <p className="font-body text-body-md text-text-secondary">
              {account.armory.bundlesDetails}
            </p>
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="font-label text-label-md text-success">
              {account.armory.credibilityTitle}
            </span>
            <p className="font-body text-body-md text-text-secondary">
              {account.armory.credibilityDetails}
            </p>
          </div>
        </div>
      </section>

      {/* Verified Buyer Feedback / Proof Section */}
      <CustomerFeedbackSection
        reviews={reviews}
        heading="Buyer Reviews & Proof"
        subheading="Share your review and delivery proof screenshot after purchasing an account."
        onReviewSubmitted={onReviewSubmitted}
      />

      {/* Post-Payment & Direct Owner WhatsApp Handoff Section */}
      <section
        id="whatsapp-handoff"
        aria-label="Post-payment seller handoff"
        className="rounded-2xl bg-bg-section border-2 border-whatsapp p-6 md:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center shadow-[0_14px_40px_rgba(0,0,0,0.45)] scroll-mt-24"
      >
        <div className="lg:col-span-7 flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-whatsapp text-on-whatsapp font-label text-label-sm">
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              {savedOrder ? 'ESCROW RESERVED' : 'POST-PAYMENT HANDOFF'}
            </span>
            <span className="font-mono text-mono-sm text-cyan tabular-nums">
              ORDER REF {activeOrderRef}
            </span>
          </div>

          <h2 className="font-headline text-headline-md text-text-primary">
            Direct Owner Contact &amp; WhatsApp Transfer
          </h2>
          <p className="font-body text-body-md text-text-secondary max-w-prose text-pretty">
            Immediately after completing payment, use the direct WhatsApp button below with your
            Order Reference to connect with the verified account owner for live Gmail &amp; 2FA
            transfer.
          </p>

          {savedOrder && (
            <div className="rounded-xl bg-card border border-whatsapp/50 p-3.5 flex flex-wrap items-center justify-between gap-2">
              <span className="font-body text-body-sm text-text-primary">
                Reservation confirmed via{' '}
                <strong className="text-whatsapp">{savedOrder.paymentMethod}</strong> for{' '}
                <strong className="text-cyan">{savedOrder.buyerContact}</strong>.
              </span>
              <span className="font-mono text-mono-sm text-text-secondary tabular-nums">
                {savedOrder.timestamp}
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
            <div className="rounded-xl bg-card border border-cyan/20 p-3.5">
              <span className="font-label text-label-sm text-text-secondary block">
                VERIFIED OWNER
              </span>
              <span className="font-title text-title-md text-text-primary">
                {ownerName}
              </span>
            </div>
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-xl bg-card border border-whatsapp/40 hover:border-whatsapp p-3.5 transition-colors block"
            >
              <span className="font-label text-label-sm text-text-secondary block">
                WHATSAPP DESK
              </span>
              <span className="font-mono text-mono-md text-cyan hover:text-whatsapp tabular-nums transition-colors">
                {whatsappDisplay}
              </span>
            </a>
            <div className="rounded-xl bg-card border border-cyan/20 p-3.5">
              <span className="font-label text-label-sm text-text-secondary block">ID NO</span>
              <span className="font-mono text-mono-md text-text-primary tabular-nums">
                {account.seller.sellerId}
              </span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 flex flex-col gap-3 rounded-xl bg-card border border-cyan/25 p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-label text-label-md text-text-primary">
              Ready for Live Bind Transfer
            </span>
            <span className="font-mono text-mono-sm text-cyan whitespace-nowrap">
              {account.seller.replyTime}
            </span>
          </div>
          <p className="font-body text-body-sm text-text-secondary">
            Pre-filled message: &ldquo;{whatsappMessage}&rdquo;
          </p>
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-whatsapp text-on-whatsapp font-label font-bold hover:opacity-90 active:scale-[0.98] transition-all"
          >
            <MessageCircle className="w-5 h-5" aria-hidden="true" />
            <span className="font-label text-label-lg">Connect on WhatsApp</span>
          </a>
        </div>
      </section>
      {/* Full-Screen Screenshot Lightbox Viewer */}
      {lightboxIndex !== null && gallery[lightboxIndex] && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${account.title} screenshot ${lightboxIndex + 1} of ${gallery.length}`}
          onClick={() => setLightboxIndex(null)}
          className="fixed inset-0 z-50 bg-bg-main/95 backdrop-blur-md flex flex-col justify-between p-4 sm:p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex items-center justify-between gap-3 w-full max-w-[1440px] mx-auto"
          >
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <span className="px-2.5 py-1 rounded-md bg-card border border-cyan/45 text-cyan font-mono text-mono-sm font-bold tabular-nums">
                {lightboxIndex + 1} / {gallery.length}
              </span>
              <span className="font-title text-title-md text-text-primary truncate">
                {account.title}
              </span>
              <span className="hidden sm:inline font-mono text-mono-sm text-text-secondary">
                {lightboxIndex === 0 ? 'Main Profile' : `Screenshot ${lightboxIndex + 1}`}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setLightboxIndex(null)}
              aria-label="Close full-screen screenshot"
              className="w-10 h-10 rounded-xl bg-card border border-cyan/35 text-text-primary hover:border-cyan hover:text-cyan flex items-center justify-center cursor-pointer transition-colors shrink-0"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>

          <div
            onClick={(e) => e.stopPropagation()}
            className="relative flex-1 flex items-center justify-center my-4 min-h-0 w-full max-w-[1440px] mx-auto"
          >
            {gallery.length > 1 && (
              <button
                type="button"
                aria-label="Previous screenshot"
                onClick={() =>
                  setLightboxIndex((prev) =>
                    prev === null ? null : (prev - 1 + gallery.length) % gallery.length
                  )
                }
                className="absolute left-1 sm:left-3 z-10 w-11 h-11 rounded-full bg-bg-main/85 border border-cyan/45 text-text-primary hover:text-cyan hover:border-cyan flex items-center justify-center cursor-pointer shadow-lg transition-colors"
              >
                <ChevronLeft className="w-6 h-6" aria-hidden="true" />
              </button>
            )}
            <SmartImg
              src={gallery[lightboxIndex]}
              alt={`${account.title} screenshot ${lightboxIndex + 1}`}
              referrerPolicy="no-referrer"
              className="max-h-full max-w-full rounded-xl border border-cyan/35 shadow-[0_24px_80px_rgba(0,0,0,0.75)] object-contain"
            />
            {gallery.length > 1 && (
              <button
                type="button"
                aria-label="Next screenshot"
                onClick={() =>
                  setLightboxIndex((prev) => (prev === null ? null : (prev + 1) % gallery.length))
                }
                className="absolute right-1 sm:right-3 z-10 w-11 h-11 rounded-full bg-bg-main/85 border border-cyan/45 text-text-primary hover:text-cyan hover:border-cyan flex items-center justify-center cursor-pointer shadow-lg transition-colors"
              >
                <ChevronRight className="w-6 h-6" aria-hidden="true" />
              </button>
            )}
          </div>

          {gallery.length > 1 && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="flex items-center justify-center gap-2 overflow-x-auto pb-1 max-w-[1440px] mx-auto w-full"
            >
              {gallery.map((imgUrl, idx) => (
                <button
                  key={`lb-${imgUrl}`}
                  type="button"
                  onClick={() => {
                    setLightboxIndex(idx);
                    setActiveImageIndex(idx);
                  }}
                  aria-label={`Jump to screenshot ${idx + 1}`}
                  className={`w-16 sm:w-20 aspect-video rounded-md overflow-hidden border shrink-0 cursor-pointer transition-all ${
                    idx === lightboxIndex
                      ? 'border-cyan ring-2 ring-cyan/50 opacity-100'
                      : 'border-cyan/20 opacity-55 hover:opacity-100'
                  }`}
                >
                  <SmartImg
                    src={imgUrl}
                    alt={`Thumbnail ${idx + 1}`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </main>
  );
}
