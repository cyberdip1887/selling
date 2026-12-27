import { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  Globe,
  Handshake,
  Instagram,
  Lock,
  MessageCircle,
  Phone,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { DEFAULT_RULES_CONFIG, RULE_COLOR_CLASSES } from '../data/defaultRules';
import type { SocialLinkType, StoreRulesConfig } from '../shared/types';

interface RulesPageProps {
  rulesConfig?: StoreRulesConfig;
  onBackToCatalog: () => void;
}

function getSocialIcon(type: SocialLinkType) {
  switch (type) {
    case 'instagram':
      return Instagram;
    case 'whatsapp':
      return MessageCircle;
    case 'channel':
      return Sparkles;
    case 'website':
    default:
      return Globe;
  }
}

export function RulesPage({ rulesConfig = DEFAULT_RULES_CONFIG, onBackToCatalog }: RulesPageProps) {
  const [copiedPhone, setCopiedPhone] = useState<string | null>(null);

  const handleCopyPhone = async (phone: string) => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(phone);
      }
    } catch {
      // Still show visual feedback
    }
    setCopiedPhone(phone);
    window.setTimeout(() => setCopiedPhone(null), 1800);
  };

  return (
    <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 md:px-8 py-6 flex flex-col gap-10">
      {/* Top Bar & Welcome Hero */}
      <section className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBackToCatalog}
            className="inline-flex items-center gap-1.5 text-cyan hover:text-text-primary transition-colors cursor-pointer font-label text-label-lg"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Back to Browse IDs</span>
          </button>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-cyan/15 border border-cyan/40 text-cyan font-label text-label-sm font-bold">
            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
            <span>OFFICIAL STORE RULES</span>
          </span>
        </div>

        <div className="rounded-2xl bg-gradient-to-br from-bg-section via-card to-bg-secondary border border-cyan/35 p-6 sm:p-8 shadow-[0_18px_46px_rgba(0,0,0,0.48)] flex flex-col gap-3">
          <span className="font-mono text-mono-sm text-cyan tracking-widest uppercase">
            {rulesConfig.storeBrand}
          </span>
          <h1 className="font-headline text-headline-lg text-text-primary text-balance">
            {rulesConfig.welcomeTitle}
          </h1>
          <p className="font-body text-body-md text-text-secondary max-w-2xl">
            {rulesConfig.welcomeSubtitle}
          </p>
        </div>
      </section>

      {/* Official Admin Contact Numbers */}
      {rulesConfig.adminPhones.length > 0 && (
        <section aria-label="Official admin contact numbers" className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <h2 className="font-headline text-headline-md text-text-primary">
              Direct Admin Contact (DM)
            </h2>
            <p className="font-body text-body-md text-text-secondary">
              For buying, selling &amp; booking contact our admin directly.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {rulesConfig.adminPhones.map((phone, index) => (
              <div
                key={phone.id}
                className={`rounded-2xl border p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-lg ${
                  index % 2 === 0
                    ? 'bg-gradient-to-br from-cyan/15 to-bg-secondary border-cyan/45'
                    : 'bg-gradient-to-br from-purple/18 to-bg-secondary border-purple/50'
                }`}
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div
                    className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${
                      index % 2 === 0
                        ? 'bg-cyan/20 border-cyan/45 text-cyan'
                        : 'bg-purple/25 border-purple/50 text-purple-200'
                    }`}
                  >
                    <Phone className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <span className="font-label text-label-sm text-text-secondary block">
                      {phone.label}
                    </span>
                    <span className="font-mono text-headline-sm text-text-primary tabular-nums block">
                      {phone.display}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleCopyPhone(phone.display)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-card border border-cyan/30 text-text-primary hover:border-cyan font-label text-label-sm cursor-pointer"
                  >
                    {copiedPhone === phone.display ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-success" aria-hidden="true" />
                        <span className="text-success">Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                  <a
                    href={`https://wa.me/${phone.digits}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-500 text-bg-main hover:brightness-110 font-label text-label-sm font-bold transition-all"
                  >
                    <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>WhatsApp</span>
                  </a>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Social & Channel Links */}
      {rulesConfig.socialLinks.length > 0 && (
        <section aria-label="Our social links" className="flex flex-col gap-4">
          <h2 className="font-headline text-headline-md text-text-primary">Our Social Links</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {rulesConfig.socialLinks.map((link) => {
              const Icon = getSocialIcon(link.type);
              const palette = RULE_COLOR_CLASSES[link.color] || RULE_COLOR_CLASSES.cyan;
              return (
                <a
                  key={link.id}
                  href={link.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`rounded-2xl border p-5 flex items-center justify-between gap-4 transition-all shadow-lg hover:-translate-y-0.5 ${palette.card}`}
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div
                      className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${palette.icon}`}
                    >
                      <Icon className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <span className="font-title text-title-md text-text-primary block truncate">
                        {link.name}
                      </span>
                      {link.subtitle && (
                        <span className="font-body text-body-sm text-text-secondary block truncate">
                          {link.subtitle}
                        </span>
                      )}
                    </div>
                  </div>
                  <ExternalLink className={`w-4 h-4 shrink-0 ${palette.text}`} aria-hidden="true" />
                </a>
              );
            })}
          </div>
        </section>
      )}

      {/* Important Notice Title */}
      <div className="rounded-xl bg-gradient-to-r from-amber-500/20 via-rose-500/20 to-purple/20 border border-amber-400/45 px-5 py-3.5 flex items-center gap-3">
        <AlertTriangle className="w-5 h-5 text-amber-300 shrink-0" aria-hidden="true" />
        <span className="font-headline text-title-lg text-text-primary tracking-wide">
          {rulesConfig.noticeBanner}
        </span>
      </div>

      {/* FOR SELLERS — Separate Color-Coded Box Per Rule */}
      {rulesConfig.sellerRules.length > 0 && (
        <section aria-label="Rules for sellers" className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-headline text-headline-md text-text-primary">For Sellers</h2>
            <span className="px-2.5 py-1 rounded-md bg-amber-500/15 border border-amber-400/40 text-amber-300 font-mono text-mono-sm font-bold">
              {rulesConfig.sellerRules.length} RULES
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {rulesConfig.sellerRules.map((rule) => {
              const palette = RULE_COLOR_CLASSES[rule.color] || RULE_COLOR_CLASSES.amber;
              return (
                <article
                  key={rule.id}
                  className={`rounded-2xl border p-5 flex flex-col gap-3 transition-all shadow-lg hover:-translate-y-0.5 ${palette.card}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`px-2.5 py-0.5 rounded-md border font-mono text-[11px] font-bold tracking-wider ${palette.badge}`}
                    >
                      {rule.code}
                    </span>
                    <span
                      className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${palette.icon}`}
                    >
                      <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                    </span>
                  </div>
                  <h3 className="font-title text-title-lg text-text-primary">{rule.title}</h3>
                  <p className="font-body text-body-md text-text-primary/90 leading-relaxed">
                    {rule.text}
                  </p>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* FOR BUYERS — Separate Color-Coded Box Per Rule */}
      {rulesConfig.buyerRules.length > 0 && (
        <section aria-label="Rules for buyers" className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-headline text-headline-md text-text-primary">For Buyers</h2>
            <span className="px-2.5 py-1 rounded-md bg-cyan/15 border border-cyan/40 text-cyan font-mono text-mono-sm font-bold">
              {rulesConfig.buyerRules.length} RULES
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {rulesConfig.buyerRules.map((rule) => {
              const palette = RULE_COLOR_CLASSES[rule.color] || RULE_COLOR_CLASSES.cyan;
              return (
                <article
                  key={rule.id}
                  className={`rounded-2xl border p-5 flex flex-col gap-3 transition-all shadow-lg hover:-translate-y-0.5 ${palette.card}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`px-2.5 py-0.5 rounded-md border font-mono text-[11px] font-bold tracking-wider ${palette.badge}`}
                    >
                      {rule.code}
                    </span>
                    <span
                      className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${palette.icon}`}
                    >
                      <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                    </span>
                  </div>
                  <h3 className="font-title text-title-lg text-text-primary">{rule.title}</h3>
                  <p className="font-body text-body-md text-text-primary/90 leading-relaxed">
                    {rule.text}
                  </p>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Safety Warnings — Separate Color Boxes */}
      {rulesConfig.safetyNotices.length > 0 && (
        <section aria-label="Safety notices" className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {rulesConfig.safetyNotices.map((notice, idx) => {
            const palette = RULE_COLOR_CLASSES[notice.color] || RULE_COLOR_CLASSES.rose;
            const Icon = idx === 0 ? AlertTriangle : idx === 1 ? Handshake : Lock;
            return (
              <div
                key={notice.id}
                className={`rounded-2xl border p-5 flex items-center gap-3.5 shadow-lg ${palette.card}`}
              >
                <div
                  className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${palette.icon}`}
                >
                  <Icon className="w-5 h-5" aria-hidden="true" />
                </div>
                <div>
                  <span className="font-title text-title-md text-text-primary block">
                    {notice.title}
                  </span>
                  <span className="font-body text-body-sm text-text-secondary">{notice.text}</span>
                </div>
              </div>
            );
          })}
        </section>
      )}

      {/* Closing Thank You Banner */}
      <section className="rounded-2xl bg-gradient-to-r from-cyan/15 via-purple/20 to-pink-500/15 border border-purple/40 p-6 text-center shadow-lg">
        <p className="font-headline text-headline-sm text-text-primary">
          {rulesConfig.closingTitle}
        </p>
        <p className="font-body text-body-sm text-text-secondary mt-1">
          {rulesConfig.closingSubtitle}
        </p>
      </section>
    </main>
  );
}
