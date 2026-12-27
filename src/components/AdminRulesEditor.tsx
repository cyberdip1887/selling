import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Link2,
  Loader2,
  Phone,
  PlusCircle,
  Save,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { RULE_COLOR_OPTIONS } from '../data/defaultRules';
import type {
  RuleColorTheme,
  SocialLinkType,
  StoreRuleCard,
  StoreRulesConfig,
} from '../shared/types';

interface AdminRulesEditorProps {
  token: string;
  rulesConfig: StoreRulesConfig;
  onRulesSaved: (updated: StoreRulesConfig) => void;
  onAuthExpired: () => void;
}

const inputClass =
  'w-full h-10 px-3 rounded-lg bg-bg-secondary border border-cyan/25 text-text-primary placeholder:text-text-secondary/60 font-body text-body-sm focus:border-cyan focus:outline-none';
const labelClass = 'font-label text-label-sm text-cyan';

function makeId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

export function AdminRulesEditor({
  token,
  rulesConfig,
  onRulesSaved,
  onAuthExpired,
}: AdminRulesEditorProps) {
  const [draft, setDraft] = useState<StoreRulesConfig>(rulesConfig);
  const [isDirty, setIsDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const updateDraft = (
    updater: (prev: StoreRulesConfig) => StoreRulesConfig
  ) => {
    setIsDirty(true);
    setDraft(updater);
  };

  // Only sync incoming server updates when admin has no unsaved edits
  useEffect(() => {
    if (!isDirty) {
      setDraft(rulesConfig);
    }
  }, [rulesConfig.updatedAt, isDirty]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSave = async () => {
    setSaving(true);
    setNotice(null);
    setError(null);
    try {
      const res = await fetch('/api/admin/rules', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ rulesConfig: draft }),
      });
      if (res.status === 401) {
        onAuthExpired();
        return;
      }
      const rawText = await res.text();
      let data: { rulesConfig?: StoreRulesConfig; error?: string } = {};
      try {
        data = rawText ? (JSON.parse(rawText) as { rulesConfig?: StoreRulesConfig; error?: string }) : {};
      } catch {
        data = {};
      }
      if (!res.ok || !data.rulesConfig) {
        setError(data.error || `Failed to save rules and links (HTTP ${res.status}).`);
        return;
      }
      setDraft(data.rulesConfig);
      setIsDirty(false);
      onRulesSaved(data.rulesConfig);
      setNotice('All rules, phone numbers, and social/WhatsApp links updated live on the Rules page!');
    } catch {
      setError('Network error while saving rules.');
    } finally {
      setSaving(false);
    }
  };

  const handleDiscard = () => {
    setDraft(rulesConfig);
    setIsDirty(false);
    setError(null);
    setNotice(null);
  };

  const updateRuleList = (
    listKey: 'sellerRules' | 'buyerRules',
    id: string,
    patch: Partial<StoreRuleCard>
  ) => {
    updateDraft((prev) => ({
      ...prev,
      [listKey]: prev[listKey].map((item) => (item.id === id ? { ...item, ...patch } : item)),
    }));
  };

  const addRule = (listKey: 'sellerRules' | 'buyerRules') => {
    const prefix = listKey === 'sellerRules' ? 'SELLER' : 'BUYER';
    const nextNum = String(draft[listKey].length + 1).padStart(2, '0');
    const colorCycle: RuleColorTheme[] = [
      'cyan',
      'emerald',
      'amber',
      'purple',
      'rose',
      'sky',
      'orange',
      'indigo',
      'teal',
      'pink',
    ];
    const nextColor = colorCycle[draft[listKey].length % colorCycle.length];
    updateDraft((prev) => ({
      ...prev,
      [listKey]: [
        ...prev[listKey],
        {
          id: makeId(prefix.toLowerCase()),
          code: `${prefix} ${nextNum}`,
          title: '',
          text: '',
          color: nextColor,
        },
      ],
    }));
  };

  const removeRule = (listKey: 'sellerRules' | 'buyerRules', id: string) => {
    updateDraft((prev) => ({
      ...prev,
      [listKey]: prev[listKey].filter((item) => item.id !== id),
    }));
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Top Save Bar */}
      <div className="rounded-2xl bg-card border border-cyan/35 p-5 flex flex-wrap items-center justify-between gap-4 shadow-xl">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-headline text-headline-sm text-text-primary">
              Edit Rules, Admin Numbers &amp; Social / WhatsApp Links
            </h2>
            {isDirty && (
              <span className="px-2 py-0.5 rounded bg-warning/20 border border-warning/50 text-warning font-mono text-[11px] font-bold">
                UNSAVED CHANGES
              </span>
            )}
          </div>
          <p className="font-body text-body-sm text-text-secondary">
            Change any rule box, pick its color, update Instagram/WhatsApp links, or add more channels. Click Save to update buyers live.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isDirty && (
            <button
              type="button"
              disabled={saving}
              onClick={handleDiscard}
              className="px-4 py-2.5 rounded-xl bg-bg-secondary border border-cyan/25 text-text-secondary hover:text-text-primary font-label text-label-sm cursor-pointer disabled:opacity-60"
            >
              Discard
            </button>
          )}
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="btn-winter-3d px-6 py-2.5 rounded-xl font-label text-label-md font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {saving ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="w-4 h-4" aria-hidden="true" />
            )}
            <span>{saving ? 'Saving Live...' : 'Save & Update Live'}</span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="rounded-xl bg-success/15 border border-success/45 px-4 py-3 flex items-center gap-2 text-success font-body text-body-sm">
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div
          role="alert"
          className="rounded-xl bg-danger/15 border border-danger/45 px-4 py-3 flex items-center gap-2 text-dark-error font-body text-body-sm"
        >
          <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* Welcome & Notice Banner */}
      <section className="rounded-2xl bg-card border border-cyan/25 p-5 flex flex-col gap-4 shadow-lg">
        <h3 className="font-headline text-title-lg text-text-primary">
          Page Header &amp; Notice Banner
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <label className="flex flex-col gap-1">
            <span className={labelClass}>Store Brand Label</span>
            <input
              type="text"
              value={draft.storeBrand}
              onChange={(e) => updateDraft((p) => ({ ...p, storeBrand: e.target.value }))}
              className={inputClass}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className={labelClass}>Notice Banner Title</span>
            <input
              type="text"
              value={draft.noticeBanner}
              onChange={(e) => updateDraft((p) => ({ ...p, noticeBanner: e.target.value }))}
              className={inputClass}
            />
          </label>
          <label className="flex flex-col gap-1 md:col-span-2">
            <span className={labelClass}>Welcome Heading</span>
            <input
              type="text"
              value={draft.welcomeTitle}
              onChange={(e) => updateDraft((p) => ({ ...p, welcomeTitle: e.target.value }))}
              className={inputClass}
            />
          </label>
          <label className="flex flex-col gap-1 md:col-span-2">
            <span className={labelClass}>Welcome Description</span>
            <textarea
              rows={2}
              value={draft.welcomeSubtitle}
              onChange={(e) => updateDraft((p) => ({ ...p, welcomeSubtitle: e.target.value }))}
              className="w-full p-2.5 rounded-lg bg-bg-secondary border border-cyan/25 text-text-primary font-body text-body-sm focus:border-cyan focus:outline-none resize-none"
            />
          </label>
        </div>
      </section>

      {/* Admin Contact Numbers */}
      <section className="rounded-2xl bg-card border border-cyan/25 p-5 flex flex-col gap-4 shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Phone className="w-4 h-4 text-cyan" aria-hidden="true" />
            <h3 className="font-headline text-title-lg text-text-primary">
              Admin Contact Numbers ({draft.adminPhones.length})
            </h3>
          </div>
          <button
            type="button"
            onClick={() =>
              updateDraft((p) => ({
                ...p,
                adminPhones: [
                  ...p.adminPhones,
                  {
                    id: makeId('phone'),
                    label: `Official Admin Line ${p.adminPhones.length + 1}`,
                    display: '',
                    digits: '',
                  },
                ],
              }))
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan/15 border border-cyan/45 text-cyan hover:bg-cyan/25 font-label text-label-sm font-bold cursor-pointer"
          >
            <PlusCircle className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Add Phone Number</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {draft.adminPhones.map((phone) => (
            <div
              key={phone.id}
              className="rounded-xl bg-bg-secondary border border-cyan/20 p-3.5 flex flex-col gap-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <input
                  type="text"
                  value={phone.label}
                  onChange={(e) =>
                    updateDraft((p) => ({
                      ...p,
                      adminPhones: p.adminPhones.map((item) =>
                        item.id === phone.id ? { ...item, label: e.target.value } : item
                      ),
                    }))
                  }
                  placeholder="Label (e.g. Official Admin Line 1)"
                  className={inputClass}
                />
                <button
                  type="button"
                  aria-label="Remove phone number"
                  onClick={() =>
                    updateDraft((p) => ({
                      ...p,
                      adminPhones: p.adminPhones.filter((item) => item.id !== phone.id),
                    }))
                  }
                  className="w-9 h-9 rounded-lg bg-card border border-danger/35 text-dark-error hover:bg-danger/15 flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
              <input
                type="text"
                inputMode="tel"
                value={phone.display}
                onChange={(e) => {
                  const display = e.target.value;
                  const cleanDigits = display.replace(/[^0-9]/g, '');
                  const digits = cleanDigits.length === 10 ? `91${cleanDigits}` : cleanDigits;
                  updateDraft((p) => ({
                    ...p,
                    adminPhones: p.adminPhones.map((item) =>
                      item.id === phone.id ? { ...item, display, digits } : item
                    ),
                  }));
                }}
                placeholder="Phone number (e.g. 8695119855)"
                className={inputClass + ' font-mono'}
              />
            </div>
          ))}
        </div>
      </section>

      {/* Social Links & WhatsApp Channels */}
      <section className="rounded-2xl bg-card border border-emerald-400/35 p-5 flex flex-col gap-4 shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Link2 className="w-4 h-4 text-emerald-300" aria-hidden="true" />
            <h3 className="font-headline text-title-lg text-text-primary">
              Instagram &amp; WhatsApp Channel Links ({draft.socialLinks.length})
            </h3>
          </div>
          <button
            type="button"
            onClick={() =>
              updateDraft((p) => ({
                ...p,
                socialLinks: [
                  ...p.socialLinks,
                  {
                    id: makeId('social'),
                    name: 'New WhatsApp Channel',
                    subtitle: 'WhatsApp Channel',
                    href: 'https://whatsapp.com/channel/',
                    type: 'whatsapp',
                    color: 'emerald',
                  },
                ],
              }))
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 hover:bg-emerald-500/30 font-label text-label-sm font-bold cursor-pointer"
          >
            <PlusCircle className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Add Channel / Social Link</span>
          </button>
        </div>

        <div className="flex flex-col gap-3">
          {draft.socialLinks.map((link) => (
            <div
              key={link.id}
              className="rounded-xl bg-bg-secondary border border-cyan/20 p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
            >
              <label className="flex flex-col gap-1 md:col-span-3">
                <span className={labelClass}>Button Name</span>
                <input
                  type="text"
                  value={link.name}
                  onChange={(e) =>
                    updateDraft((p) => ({
                      ...p,
                      socialLinks: p.socialLinks.map((item) =>
                        item.id === link.id ? { ...item, name: e.target.value } : item
                      ),
                    }))
                  }
                  placeholder="e.g. ID Collection Channel"
                  className={inputClass}
                />
              </label>
              <label className="flex flex-col gap-1 md:col-span-2">
                <span className={labelClass}>Subtitle</span>
                <input
                  type="text"
                  value={link.subtitle}
                  onChange={(e) =>
                    updateDraft((p) => ({
                      ...p,
                      socialLinks: p.socialLinks.map((item) =>
                        item.id === link.id ? { ...item, subtitle: e.target.value } : item
                      ),
                    }))
                  }
                  placeholder="e.g. @dip_musu"
                  className={inputClass}
                />
              </label>
              <label className="flex flex-col gap-1 md:col-span-3">
                <span className={labelClass}>Full Link URL (https://...)</span>
                <input
                  type="url"
                  value={link.href}
                  onChange={(e) =>
                    updateDraft((p) => ({
                      ...p,
                      socialLinks: p.socialLinks.map((item) =>
                        item.id === link.id ? { ...item, href: e.target.value } : item
                      ),
                    }))
                  }
                  placeholder="https://..."
                  className={inputClass + ' font-mono text-[12px]'}
                />
              </label>
              <label className="flex flex-col gap-1 md:col-span-2">
                <span className={labelClass}>Icon Type</span>
                <select
                  value={link.type}
                  onChange={(e) =>
                    updateDraft((p) => ({
                      ...p,
                      socialLinks: p.socialLinks.map((item) =>
                        item.id === link.id
                          ? { ...item, type: e.target.value as SocialLinkType }
                          : item
                      ),
                    }))
                  }
                  className={inputClass + ' cursor-pointer'}
                >
                  <option value="whatsapp">WhatsApp</option>
                  <option value="channel">Updates Channel</option>
                  <option value="instagram">Instagram</option>
                  <option value="website">Website / Other</option>
                </select>
              </label>
              <div className="flex items-end gap-2 md:col-span-2">
                <label className="flex flex-col gap-1 flex-1 min-w-0">
                  <span className={labelClass}>Color</span>
                  <select
                    value={link.color}
                    onChange={(e) =>
                      updateDraft((p) => ({
                        ...p,
                        socialLinks: p.socialLinks.map((item) =>
                          item.id === link.id
                            ? { ...item, color: e.target.value as RuleColorTheme }
                            : item
                        ),
                      }))
                    }
                    className={inputClass + ' cursor-pointer'}
                  >
                    {RULE_COLOR_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  aria-label="Remove link"
                  onClick={() =>
                    updateDraft((p) => ({
                      ...p,
                      socialLinks: p.socialLinks.filter((item) => item.id !== link.id),
                    }))
                  }
                  className="h-10 w-10 rounded-lg bg-card border border-danger/35 text-dark-error hover:bg-danger/15 flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* FOR SELLERS Rule Boxes */}
      <section className="rounded-2xl bg-card border border-amber-400/35 p-5 flex flex-col gap-4 shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-amber-300" aria-hidden="true" />
            <h3 className="font-headline text-title-lg text-text-primary">
              For Sellers Rule Boxes ({draft.sellerRules.length})
            </h3>
          </div>
          <button
            type="button"
            onClick={() => addRule('sellerRules')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/20 border border-amber-400/50 text-amber-300 hover:bg-amber-500/30 font-label text-label-sm font-bold cursor-pointer"
          >
            <PlusCircle className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Add Seller Rule</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {draft.sellerRules.map((rule) => (
            <div
              key={rule.id}
              className="rounded-xl bg-bg-secondary border border-cyan/20 p-4 flex flex-col gap-2.5"
            >
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={rule.code}
                  onChange={(e) => updateRuleList('sellerRules', rule.id, { code: e.target.value })}
                  placeholder="SELLER 01"
                  className="w-28 h-9 px-2.5 rounded-lg bg-card border border-cyan/25 text-text-primary font-mono text-[12px] focus:border-cyan focus:outline-none"
                />
                <select
                  value={rule.color}
                  onChange={(e) =>
                    updateRuleList('sellerRules', rule.id, {
                      color: e.target.value as RuleColorTheme,
                    })
                  }
                  className="flex-1 h-9 px-2.5 rounded-lg bg-card border border-cyan/25 text-text-primary font-body text-body-sm focus:border-cyan focus:outline-none cursor-pointer"
                >
                  {RULE_COLOR_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      Color: {opt.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  aria-label="Remove seller rule"
                  onClick={() => removeRule('sellerRules', rule.id)}
                  className="w-9 h-9 rounded-lg bg-card border border-danger/35 text-dark-error hover:bg-danger/15 flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
              <input
                type="text"
                value={rule.title}
                onChange={(e) => updateRuleList('sellerRules', rule.id, { title: e.target.value })}
                placeholder="Rule box title..."
                className={inputClass}
              />
              <textarea
                rows={2}
                value={rule.text}
                onChange={(e) => updateRuleList('sellerRules', rule.id, { text: e.target.value })}
                placeholder="Rule text..."
                className="w-full p-2.5 rounded-lg bg-card border border-cyan/25 text-text-primary font-body text-body-sm focus:border-cyan focus:outline-none resize-none"
              />
            </div>
          ))}
        </div>
      </section>

      {/* FOR BUYERS Rule Boxes */}
      <section className="rounded-2xl bg-card border border-cyan/35 p-5 flex flex-col gap-4 shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-cyan" aria-hidden="true" />
            <h3 className="font-headline text-title-lg text-text-primary">
              For Buyers Rule Boxes ({draft.buyerRules.length})
            </h3>
          </div>
          <button
            type="button"
            onClick={() => addRule('buyerRules')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan/15 border border-cyan/45 text-cyan hover:bg-cyan/25 font-label text-label-sm font-bold cursor-pointer"
          >
            <PlusCircle className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Add Buyer Rule</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {draft.buyerRules.map((rule) => (
            <div
              key={rule.id}
              className="rounded-xl bg-bg-secondary border border-cyan/20 p-4 flex flex-col gap-2.5"
            >
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={rule.code}
                  onChange={(e) => updateRuleList('buyerRules', rule.id, { code: e.target.value })}
                  placeholder="BUYER 01"
                  className="w-28 h-9 px-2.5 rounded-lg bg-card border border-cyan/25 text-text-primary font-mono text-[12px] focus:border-cyan focus:outline-none"
                />
                <select
                  value={rule.color}
                  onChange={(e) =>
                    updateRuleList('buyerRules', rule.id, {
                      color: e.target.value as RuleColorTheme,
                    })
                  }
                  className="flex-1 h-9 px-2.5 rounded-lg bg-card border border-cyan/25 text-text-primary font-body text-body-sm focus:border-cyan focus:outline-none cursor-pointer"
                >
                  {RULE_COLOR_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      Color: {opt.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  aria-label="Remove buyer rule"
                  onClick={() => removeRule('buyerRules', rule.id)}
                  className="w-9 h-9 rounded-lg bg-card border border-danger/35 text-dark-error hover:bg-danger/15 flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
              <input
                type="text"
                value={rule.title}
                onChange={(e) => updateRuleList('buyerRules', rule.id, { title: e.target.value })}
                placeholder="Rule box title..."
                className={inputClass}
              />
              <textarea
                rows={2}
                value={rule.text}
                onChange={(e) => updateRuleList('buyerRules', rule.id, { text: e.target.value })}
                placeholder="Rule text..."
                className="w-full p-2.5 rounded-lg bg-card border border-cyan/25 text-text-primary font-body text-body-sm focus:border-cyan focus:outline-none resize-none"
              />
            </div>
          ))}
        </div>
      </section>

      {/* Safety Notice Boxes */}
      <section className="rounded-2xl bg-card border border-rose-400/35 p-5 flex flex-col gap-4 shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-headline text-title-lg text-text-primary">
            Safety Warning Boxes ({draft.safetyNotices.length})
          </h3>
          <button
            type="button"
            onClick={() =>
              updateDraft((p) => ({
                ...p,
                safetyNotices: [
                  ...p.safetyNotices,
                  { id: makeId('safety'), title: '', text: '', color: 'rose' },
                ],
              }))
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/20 border border-rose-400/50 text-rose-300 hover:bg-rose-500/30 font-label text-label-sm font-bold cursor-pointer"
          >
            <PlusCircle className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Add Safety Box</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {draft.safetyNotices.map((item) => (
            <div
              key={item.id}
              className="rounded-xl bg-bg-secondary border border-cyan/20 p-3.5 flex flex-col gap-2"
            >
              <div className="flex items-center gap-2">
                <select
                  value={item.color}
                  onChange={(e) =>
                    updateDraft((p) => ({
                      ...p,
                      safetyNotices: p.safetyNotices.map((n) =>
                        n.id === item.id ? { ...n, color: e.target.value as RuleColorTheme } : n
                      ),
                    }))
                  }
                  className="flex-1 h-9 px-2.5 rounded-lg bg-card border border-cyan/25 text-text-primary font-body text-body-sm focus:border-cyan focus:outline-none cursor-pointer"
                >
                  {RULE_COLOR_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      Color: {opt.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  aria-label="Remove safety box"
                  onClick={() =>
                    updateDraft((p) => ({
                      ...p,
                      safetyNotices: p.safetyNotices.filter((n) => n.id !== item.id),
                    }))
                  }
                  className="w-9 h-9 rounded-lg bg-card border border-danger/35 text-dark-error hover:bg-danger/15 flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
              <input
                type="text"
                value={item.title}
                onChange={(e) =>
                  updateDraft((p) => ({
                    ...p,
                    safetyNotices: p.safetyNotices.map((n) =>
                      n.id === item.id ? { ...n, title: e.target.value } : n
                    ),
                  }))
                }
                placeholder="Warning heading..."
                className={inputClass}
              />
              <textarea
                rows={2}
                value={item.text}
                onChange={(e) =>
                  updateDraft((p) => ({
                    ...p,
                    safetyNotices: p.safetyNotices.map((n) =>
                      n.id === item.id ? { ...n, text: e.target.value } : n
                    ),
                  }))
                }
                placeholder="Warning description..."
                className="w-full p-2.5 rounded-lg bg-card border border-cyan/25 text-text-primary font-body text-body-sm focus:border-cyan focus:outline-none resize-none"
              />
            </div>
          ))}
        </div>
      </section>

      {/* Closing Banner */}
      <section className="rounded-2xl bg-card border border-purple/35 p-5 grid grid-cols-1 md:grid-cols-2 gap-3.5 shadow-lg">
        <label className="flex flex-col gap-1">
          <span className={labelClass}>Closing Title</span>
          <input
            type="text"
            value={draft.closingTitle}
            onChange={(e) => updateDraft((p) => ({ ...p, closingTitle: e.target.value }))}
            className={inputClass}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className={labelClass}>Closing Subtitle</span>
          <input
            type="text"
            value={draft.closingSubtitle}
            onChange={(e) => updateDraft((p) => ({ ...p, closingSubtitle: e.target.value }))}
            className={inputClass}
          />
        </label>
      </section>

      {/* Bottom Save Button */}
      <div className="flex flex-col gap-3">
        {notice && (
          <div className="rounded-xl bg-success/15 border border-success/45 px-4 py-3 flex items-center gap-2 text-success font-body text-body-sm">
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{notice}</span>
          </div>
        )}
        {error && (
          <div
            role="alert"
            className="rounded-xl bg-danger/15 border border-danger/45 px-4 py-3 flex items-center gap-2 text-dark-error font-body text-body-sm"
          >
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}
        <div className="flex justify-end gap-2">
          {isDirty && (
            <button
              type="button"
              disabled={saving}
              onClick={handleDiscard}
              className="px-4 py-3 rounded-xl bg-bg-secondary border border-cyan/25 text-text-secondary hover:text-text-primary font-label text-label-sm cursor-pointer disabled:opacity-60"
            >
              Discard
            </button>
          )}
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="btn-winter-3d px-7 py-3 rounded-xl font-label text-label-md font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {saving ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="w-4 h-4" aria-hidden="true" />
            )}
            <span>{saving ? 'Saving Live...' : 'Save & Update Live'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
