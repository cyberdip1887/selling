import type { RuleColorTheme, StoreRulesConfig } from '../shared/types';

export const RULE_COLOR_OPTIONS: Array<{ value: RuleColorTheme; label: string; dot: string }> = [
  { value: 'amber', label: 'Amber', dot: 'bg-amber-400' },
  { value: 'emerald', label: 'Emerald', dot: 'bg-emerald-400' },
  { value: 'cyan', label: 'Cyan', dot: 'bg-cyan' },
  { value: 'purple', label: 'Purple', dot: 'bg-purple' },
  { value: 'rose', label: 'Rose', dot: 'bg-rose-400' },
  { value: 'sky', label: 'Sky', dot: 'bg-sky-400' },
  { value: 'orange', label: 'Orange', dot: 'bg-orange-400' },
  { value: 'indigo', label: 'Indigo', dot: 'bg-indigo-400' },
  { value: 'teal', label: 'Teal', dot: 'bg-teal-400' },
  { value: 'pink', label: 'Pink', dot: 'bg-pink-400' },
];

export const RULE_COLOR_CLASSES: Record<
  RuleColorTheme,
  { card: string; badge: string; icon: string; text: string }
> = {
  amber: {
    card: 'bg-gradient-to-br from-amber-500/15 to-orange-500/10 border-amber-400/50 hover:border-amber-300',
    badge: 'bg-amber-500/20 border-amber-400/45 text-amber-300',
    icon: 'bg-amber-500/20 border-amber-400/45 text-amber-300',
    text: 'text-amber-300',
  },
  emerald: {
    card: 'bg-gradient-to-br from-emerald-500/15 to-green-500/10 border-emerald-400/50 hover:border-emerald-300',
    badge: 'bg-emerald-500/20 border-emerald-400/45 text-emerald-300',
    icon: 'bg-emerald-500/20 border-emerald-400/45 text-emerald-300',
    text: 'text-emerald-300',
  },
  cyan: {
    card: 'bg-gradient-to-br from-cyan/15 to-blue-500/10 border-cyan/50 hover:border-cyan',
    badge: 'bg-cyan/20 border-cyan/45 text-cyan',
    icon: 'bg-cyan/20 border-cyan/45 text-cyan',
    text: 'text-cyan',
  },
  purple: {
    card: 'bg-gradient-to-br from-purple/20 to-indigo-500/10 border-purple/55 hover:border-purple',
    badge: 'bg-purple/25 border-purple/50 text-purple-200',
    icon: 'bg-purple/25 border-purple/50 text-purple-200',
    text: 'text-purple-200',
  },
  rose: {
    card: 'bg-gradient-to-br from-rose-500/15 to-red-500/10 border-rose-400/50 hover:border-rose-300',
    badge: 'bg-rose-500/20 border-rose-400/45 text-rose-300',
    icon: 'bg-rose-500/20 border-rose-400/45 text-rose-300',
    text: 'text-rose-300',
  },
  sky: {
    card: 'bg-gradient-to-br from-sky-500/15 to-cyan/10 border-sky-400/50 hover:border-sky-300',
    badge: 'bg-sky-500/20 border-sky-400/45 text-sky-300',
    icon: 'bg-sky-500/20 border-sky-400/45 text-sky-300',
    text: 'text-sky-300',
  },
  orange: {
    card: 'bg-gradient-to-br from-orange-500/15 to-red-500/10 border-orange-400/50 hover:border-orange-300',
    badge: 'bg-orange-500/20 border-orange-400/45 text-orange-300',
    icon: 'bg-orange-500/20 border-orange-400/45 text-orange-300',
    text: 'text-orange-300',
  },
  indigo: {
    card: 'bg-gradient-to-br from-indigo-500/20 to-blue-500/10 border-indigo-400/50 hover:border-indigo-300',
    badge: 'bg-indigo-500/25 border-indigo-400/45 text-indigo-200',
    icon: 'bg-indigo-500/25 border-indigo-400/45 text-indigo-200',
    text: 'text-indigo-200',
  },
  teal: {
    card: 'bg-gradient-to-br from-teal-500/15 to-emerald-500/10 border-teal-400/50 hover:border-teal-300',
    badge: 'bg-teal-500/20 border-teal-400/45 text-teal-300',
    icon: 'bg-teal-500/20 border-teal-400/45 text-teal-300',
    text: 'text-teal-300',
  },
  pink: {
    card: 'bg-gradient-to-br from-pink-500/15 via-purple/15 to-amber-500/10 border-pink-400/45 hover:border-pink-300',
    badge: 'bg-pink-500/20 border-pink-400/50 text-pink-300',
    icon: 'bg-pink-500/20 border-pink-400/50 text-pink-300',
    text: 'text-pink-300',
  },
};

export const DEFAULT_RULES_CONFIG: StoreRulesConfig = {
  storeBrand: 'DIP & MUSU',
  welcomeTitle: 'Welcome to DIP & MUSU X FF Store',
  welcomeSubtitle:
    'For buying, selling & booking, contact our official admin directly. Please read all seller and buyer rules carefully before starting any deal.',
  noticeBanner: 'IMPORTANT NOTICE – RULES & REGULATIONS',
  adminPhones: [
    {
      id: 'phone-1',
      label: 'Official Admin Line 1',
      display: '8695119855',
      digits: '918695119855',
    },
    {
      id: 'phone-2',
      label: 'Official Admin Line 2',
      display: '9339986734',
      digits: '919339986734',
    },
  ],
  socialLinks: [
    {
      id: 'social-instagram',
      name: 'Instagram',
      subtitle: '@dip_musu',
      href: 'https://www.instagram.com/dip_musu?rpxt=MXU1bWkwN3c5aG9rcQ==',
      type: 'instagram',
      color: 'pink',
    },
    {
      id: 'social-id-channel',
      name: 'ID Collection Channel',
      subtitle: 'WhatsApp Channel',
      href: 'https://whatsapp.com/channel/0029VbCbQQV1CYoKMSNpdb0S',
      type: 'whatsapp',
      color: 'emerald',
    },
    {
      id: 'social-prompt-channel',
      name: 'WhatsApp Prompt Channel',
      subtitle: 'Updates & Alerts',
      href: 'https://whatsapp.com/channel/0029Vb8hfLrD38CYhiMNOj3I',
      type: 'channel',
      color: 'cyan',
    },
  ],
  sellerRules: [
    {
      id: 'seller-1',
      code: 'SELLER 01',
      title: 'Age Proof for UPI Apps',
      text: '18+ age required for GPay, PhonePe & Paytm (Aadhaar/PAN proof).',
      color: 'amber',
    },
    {
      id: 'seller-2',
      code: 'SELLER 02',
      title: 'FamPay Exemption',
      text: 'No age proof required for FamPay.',
      color: 'emerald',
    },
    {
      id: 'seller-3',
      code: 'SELLER 03',
      title: 'Handover to Admin First',
      text: 'Provide ID Password & Binding Gmail to Admin first.',
      color: 'cyan',
    },
    {
      id: 'seller-4',
      code: 'SELLER 04',
      title: 'Payout After Sale',
      text: 'Full payment will be made after the ID is sold.',
      color: 'purple',
    },
  ],
  buyerRules: [
    {
      id: 'buyer-1',
      code: 'BUYER 01',
      title: 'Advance for ID Login',
      text: '50% advance payment required for ID Login (Non-Refundable).',
      color: 'rose',
    },
    {
      id: 'buyer-2',
      code: 'BUYER 02',
      title: 'Non-Confirmed Bound IDs',
      text: 'Non-confirmed Bound IDs require 100% payment before Login.',
      color: 'purple',
    },
    {
      id: 'buyer-3',
      code: 'BUYER 03',
      title: 'ID Booking Advance',
      text: 'ID Booking requires 10% advance (Non-Refundable).',
      color: 'sky',
    },
    {
      id: 'buyer-4',
      code: 'BUYER 04',
      title: 'No Early Top-Up',
      text: "Don't Top Up before Binding Confirmation.",
      color: 'amber',
    },
    {
      id: 'buyer-5',
      code: 'BUYER 05',
      title: 'EMI Refund Policy',
      text: 'EMI payments are Non-Refundable.',
      color: 'orange',
    },
    {
      id: 'buyer-6',
      code: 'BUYER 06',
      title: '15-Day EMI Deadline',
      text: 'EMI must be completed within 15 days, or the owner may recover the ID.',
      color: 'indigo',
    },
    {
      id: 'buyer-7',
      code: 'BUYER 07',
      title: 'Post-Binding Safety',
      text: "After successful Binding, account safety is the Buyer's responsibility.",
      color: 'teal',
    },
  ],
  safetyNotices: [
    {
      id: 'safety-1',
      title: 'Beware of Scammers!',
      text: 'Always verify the official admin number before paying.',
      color: 'rose',
    },
    {
      id: 'safety-2',
      title: 'Deal Only With Official Admin',
      text: 'Never trust outside DMs, middlemen, or fake links.',
      color: 'emerald',
    },
    {
      id: 'safety-3',
      title: 'Keep Your Account Safe & Secure',
      text: 'Complete password, recovery, and 2FA updates immediately.',
      color: 'cyan',
    },
  ],
  closingTitle: 'Thank You for Trusting Us!',
  closingSubtitle: 'DIP & MUSU X FF Store — Verified Free Fire Account Marketplace',
};
