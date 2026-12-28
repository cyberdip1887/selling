import { useEffect, useRef, useState, type ChangeEvent, type DragEvent, type FormEvent } from 'react';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  ImagePlus,
  Images,
  Loader2,
  PlusCircle,
  Save,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import { ACCOUNTS, TIER_OPTIONS } from '../data/accounts';
import {
  createAccountInCloud,
  deleteAccountInCloud,
  formatCloudError,
  normalizeWhatsappDigits,
  slugifyAccountId,
  updateAccountInCloud,
  uploadMediaToCloud,
} from '../lib/storeDb';
import { formatCountdown, getSoldOutRemainingMs } from '../shared/soldStatus';
import type {
  AccountStatus,
  AccountTier,
  FreeFireAccount,
} from '../shared/types';
import { SmartImg } from './SmartImg';

interface AdminAccountEditorProps {
  token: string;
  actor?: string;
  accounts: FreeFireAccount[];
  initialAccountId: string;
  onAccountUpdated?: (updated: FreeFireAccount) => void;
  onRefreshAll: () => Promise<void>;
  onAuthExpired: () => void;
}

const IMAGE_EXT_REGEX = /\.(jpe?g|png|webp|bmp|gif|avif|heic|heif)$/i;
const MAX_INPUT_BYTES = 20 * 1024 * 1024;
const STATUS_OPTIONS: AccountStatus[] = ['Available', 'Reserved', 'Sold', 'Archived'];

function isLikelyImageFile(file: File): boolean {
  if (file.type && file.type.startsWith('image/')) return true;
  if (!file.type || file.type === 'application/octet-stream') {
    return IMAGE_EXT_REGEX.test(file.name);
  }
  return false;
}

function computeNextIdNo(accounts: FreeFireAccount[]): string {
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

interface EditorFormState {
  title: string;
  uid: string;
  server: string;
  tier: AccountTier;
  level: string;
  price: string;
  status: AccountStatus;
  sellerId: string;
  sellerName: string;
  whatsappDisplay: string;
  bindType: string;
  bindTransferNote: string;
  shortDescription: string;
  likes: string;
  rank: string;
  gold: string;
  diamonds: string;
  bundle: string;
  evoGuns: string;
  veteranStatus: string;
  evoDetails: string;
  bundlesDetails: string;
  credibilityDetails: string;
  imageUrl: string;
  additionalImages: string[];
}

function accountToForm(acc: FreeFireAccount): EditorFormState {
  return {
    title: acc.title,
    uid: acc.uid,
    server: acc.server,
    tier: acc.tier,
    level: String(acc.level),
    price: String(acc.price),
    status: acc.status || 'Available',
    sellerId: acc.seller?.sellerId || '',
    sellerName: acc.seller?.name || 'Dip',
    whatsappDisplay: acc.seller?.phoneDisplay || '8695119855',
    bindType: acc.bindType,
    bindTransferNote: acc.bindTransferNote,
    shortDescription: acc.shortDescription,
    likes: acc.profileStatsOverride?.cardStat1Value || acc.kdRatio || '',
    rank: acc.profileStatsOverride?.cardStat2Value || acc.headshotRate || '',
    gold: acc.profileStatsOverride?.detailStat4Value || '',
    diamonds: acc.vaultHighlights.diamonds || '',
    bundle: acc.vaultHighlights.bundle || '',
    evoGuns: acc.vaultHighlights.evoGuns || '',
    veteranStatus: acc.vaultHighlights.ogItem || '',
    evoDetails: acc.armory.evoDetails || '',
    bundlesDetails: acc.armory.bundlesDetails || '',
    credibilityDetails: acc.armory.credibilityDetails || '',
    imageUrl: acc.imageUrl || '',
    additionalImages: [...(acc.additionalImages || [])],
  };
}

function emptyNewForm(nextIdNo = '#ID-01'): EditorFormState {
  return {
    title: '',
    uid: '',
    server: 'IND',
    tier: 'Heroic',
    level: '',
    price: '',
    status: 'Available',
    sellerId: nextIdNo,
    sellerName: 'Dip',
    whatsappDisplay: '8695119855',
    bindType: 'Google Bind',
    bindTransferNote: 'Clean Google bind — live email, password, and 2FA change during escrow call.',
    shortDescription: '',
    likes: '',
    rank: '',
    gold: '',
    diamonds: '',
    bundle: '',
    evoGuns: '',
    veteranStatus: '',
    evoDetails: '',
    bundlesDetails: '',
    credibilityDetails: '',
    imageUrl: '',
    additionalImages: [],
  };
}

export function AdminAccountEditor({
  actor = 'Store Admin',
  accounts,
  initialAccountId,
  onAccountUpdated,
  onRefreshAll,
}: AdminAccountEditorProps) {
  const [mode, setMode] = useState<'edit' | 'create'>('edit');
  const [selectedId, setSelectedId] = useState<string>(initialAccountId || accounts[0]?.id || '');
  const [form, setForm] = useState<EditorFormState>(() => {
    const target = accounts.find((a) => a.id === initialAccountId) || accounts[0];
    return target ? accountToForm(target) : emptyNewForm(computeNextIdNo(accounts));
  });

  // Replacement options when adding a new account
  const [replaceAccountId, setReplaceAccountId] = useState<string>('');
  const [replaceMode, setReplaceMode] = useState<'archive' | 'sold' | 'delete'>('archive');

  // Upload & save states
  const [uploadingPrimary, setUploadingPrimary] = useState(false);
  const [uploadingExtra, setUploadingExtra] = useState(false);
  const [isDraggingPhoto, setIsDraggingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [photoNotice, setPhotoNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [togglingSoldId, setTogglingSoldId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastCreatedTitle, setLastCreatedTitle] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const hasSoldAccounts = accounts.some((a) => a.status === 'Sold');
  useEffect(() => {
    if (!hasSoldAccounts) return;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [hasSoldAccounts]);

  const formRef = useRef<HTMLFormElement | null>(null);
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const priceInputRef = useRef<HTMLInputElement | null>(null);

  const selectedAccount = accounts.find((a) => a.id === selectedId) ?? accounts[0];

  useEffect(() => {
    if (mode === 'edit' && selectedAccount) {
      setForm(accountToForm(selectedAccount));
    }
  }, [mode, selectedAccount?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const uploadSingleImage = async (file: File): Promise<string | null> => {
    if (!isLikelyImageFile(file)) {
      throw new Error('Please choose a valid image screenshot (JPEG, PNG, or WebP).');
    }
    if (file.size > MAX_INPUT_BYTES) {
      throw new Error(`"${file.name}" is too large (max 20 MB).`);
    }
    const storedRef = await uploadMediaToCloud(file, 'account');
    return storedRef;
  };

  const persistAccountPhotos = async (
    accountId: string,
    nextMainUrl: string,
    nextAdditionalUrls: string[]
  ): Promise<boolean> => {
    const existing = accounts.find((a) => a.id === accountId);
    if (!existing) return false;
    try {
      const next: FreeFireAccount = {
        ...existing,
        imageUrl: nextMainUrl,
        additionalImages: nextAdditionalUrls,
      };
      const saved = await updateAccountInCloud(existing, next, ['imageUrl', 'additionalImages'], actor);
      onAccountUpdated?.(saved);
      return true;
    } catch (err) {
      const msg = `Could not save photo changes to cloud storage: ${formatCloudError(err)}`;
      setPhotoError(msg);
      setError(msg);
      return false;
    }
  };

  const processPrimaryFile = async (file: File) => {
    setError(null);
    setPhotoError(null);
    setPhotoNotice(null);
    setUploadingPrimary(true);
    let savedLive = false;
    try {
      const storedUrl = await uploadSingleImage(file);
      if (storedUrl) {
        const nextExtras = form.additionalImages.filter((u) => u !== storedUrl);
        setForm((prev) => ({
          ...prev,
          imageUrl: storedUrl,
          additionalImages: prev.additionalImages.filter((u) => u !== storedUrl),
        }));
        if (mode === 'edit' && selectedAccount) {
          savedLive = await persistAccountPhotos(selectedAccount.id, storedUrl, nextExtras);
        }
        setPhotoNotice(
          savedLive
            ? 'New main photo updated live on the buyer page instantly!'
            : mode === 'create'
              ? 'Main photo ready! Fill account details and click "Publish New ID Live".'
              : 'New main photo uploaded — click "Save Changes & Sync Store" to update live.'
        );
      }
    } catch (err) {
      const msg = formatCloudError(err) || 'Upload failed. Please retry.';
      setPhotoError(msg);
      setError(msg);
    } finally {
      setUploadingPrimary(false);
    }
  };

  const processExtraFiles = async (files: File[]) => {
    if (files.length === 0) return;
    setError(null);
    setPhotoError(null);
    setPhotoNotice(null);
    setUploadingExtra(true);
    let savedLive = false;
    try {
      const uploaded: string[] = [];
      let firstErr: string | null = null;
      for (const file of files.slice(0, 20)) {
        try {
          const storedUrl = await uploadSingleImage(file);
          if (storedUrl) uploaded.push(storedUrl);
        } catch (err) {
          if (!firstErr) {
            firstErr = formatCloudError(err) || 'Failed to upload screenshot.';
          }
        }
      }
      if (uploaded.length > 0) {
        const nextMain = form.imageUrl || uploaded[0];
        const nextExtras = Array.from(
          new Set([
            ...form.additionalImages,
            ...(form.imageUrl ? uploaded : uploaded.slice(1)),
          ])
        )
          .filter((u) => u !== nextMain)
          .slice(0, 20);
        setForm((prev) => ({
          ...prev,
          imageUrl: nextMain,
          additionalImages: nextExtras,
        }));
        if (mode === 'edit' && selectedAccount) {
          savedLive = await persistAccountPhotos(selectedAccount.id, nextMain, nextExtras);
        }
        setPhotoNotice(
          savedLive
            ? `${uploaded.length} photo(s) added and visible live on the buyer page instantly!`
            : mode === 'create'
              ? `${uploaded.length} photo(s) ready! Fill account details and click "Publish New ID Live".`
              : `${uploaded.length} gallery photo(s) uploaded — click "Save Changes & Sync Store".`
        );
      }
      if (firstErr) {
        setPhotoError(firstErr);
        setError(firstErr);
      }
    } finally {
      setUploadingExtra(false);
    }
  };

  const handlePrimaryUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    try {
      if (!file) return;
      await processPrimaryFile(file);
    } finally {
      event.target.value = '';
    }
  };

  const handleExtraUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || []);
    try {
      if (files.length === 0) return;
      await processExtraFiles(files);
    } finally {
      event.target.value = '';
    }
  };

  const handleDropPhotos = async (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDraggingPhoto(false);
    const files = Array.from(event.dataTransfer.files || []);
    if (files.length === 0) return;
    if (!form.imageUrl && files.length === 1) {
      await processPrimaryFile(files[0]);
    } else {
      await processExtraFiles(files);
    }
  };

  const handleStartCreate = () => {
    setMode('create');
    setError(null);
    setNotice(null);
    setPhotoError(null);
    setPhotoNotice(null);
    setLastCreatedTitle(null);
    setConfirmDeleteId(null);
    setReplaceAccountId('');
    setForm(emptyNewForm(computeNextIdNo(accounts)));
    window.setTimeout(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const handleSelectEdit = (accId: string) => {
    setMode('edit');
    setSelectedId(accId);
    setError(null);
    setNotice(null);
    setPhotoError(null);
    setPhotoNotice(null);
    setLastCreatedTitle(null);
    setConfirmDeleteId(null);
    const acc = accounts.find((a) => a.id === accId);
    if (acc) setForm(accountToForm(acc));
    window.setTimeout(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setLastCreatedTitle(null);

    if (uploadingPrimary || uploadingExtra) {
      setError('Please wait for your screenshot upload to finish before publishing.');
      return;
    }
    if (!form.title.trim()) {
      setError('Account Name / Title is required.');
      titleInputRef.current?.focus();
      return;
    }
    if (form.uid.replace(/[^0-9]/g, '').length < 6) {
      setError('Enter a valid numeric UID (at least 6 digits).');
      return;
    }
    const cleanPriceStr = form.price.replace(/[^0-9.]/g, '');
    if (mode === 'create' && !cleanPriceStr) {
      setError('Please enter your selling Price ($).');
      priceInputRef.current?.focus();
      return;
    }

    const parsedLevel = Number.parseInt(form.level.replace(/[^0-9]/g, ''), 10) || 1;
    const parsedPrice = Number.parseFloat(cleanPriceStr) || 0;

    setSaving(true);
    try {
      if (mode === 'create') {
        const baseSlug = slugifyAccountId(form.title);
        const existingIds = new Set(accounts.map((a) => a.id));
        const newId = existingIds.has(baseSlug) ? `${baseSlug}-${Date.now().toString().slice(-4)}` : baseSlug;
        const computedIdNo =
          !form.sellerId.trim() || form.sellerId.trim().toLowerCase() === 'auto'
            ? computeNextIdNo(accounts)
            : form.sellerId.trim();
        const ownerName = form.sellerName.trim() || 'Dip';
        const waDisplay = form.whatsappDisplay.trim() || '8695119855';

        const newAccount: FreeFireAccount = {
          id: newId,
          title: form.title.trim(),
          uid: form.uid.replace(/[^0-9]/g, ''),
          server: form.server.trim() || 'IND',
          tier: form.tier,
          tierBadgeStyle: form.tier === 'Grandmaster' || form.tier === 'OG Veteran' ? 'primary' : 'tertiary',
          level: parsedLevel,
          price: parsedPrice,
          status: form.status,
          ...(form.status === 'Sold' ? { soldAt: new Date().toISOString() } : {}),
          shortDescription: form.shortDescription.trim(),
          kdRatio: form.likes.trim() || 'Verified',
          headshotRate: form.rank.trim() || form.tier,
          matchesPlayed: form.gold.trim() || '0',
          totalBooyahs: form.diamonds.trim() || '0+',
          bindType: form.bindType.trim() || 'Google Bind',
          bindTransferNote:
            form.bindTransferNote.trim() ||
            'Clean Google bind — live email, password, and 2FA change during escrow call.',
          imageUrl: form.imageUrl || ACCOUNTS[0].imageUrl,
          additionalImages: form.additionalImages.filter((u) => u && u !== form.imageUrl).slice(0, 20),
          imageAlt: `${form.title.trim()} Free Fire profile screenshot`,
          fallbackGradient: 'from-cyan/20 via-bg-card to-purple/20',
          tags: [form.tier.toLowerCase(), form.server.toLowerCase(), form.title.trim().toLowerCase()].filter(Boolean),
          vaultHighlights: {
            bundle: form.bundle.trim() || 'Featured Set',
            ogItem: form.veteranStatus.trim() || 'Verified',
            evoGuns: form.evoGuns.trim() || 'Armory Listed',
            diamonds: form.diamonds.trim() || '0+',
          },
          profileStatsOverride: {
            cardStat1Label: 'Likes',
            cardStat1Value: form.likes.trim() || '0',
            cardStat2Label: 'Rank',
            cardStat2Value: form.rank.trim() || form.tier,
            detailStat3Label: 'Level',
            detailStat3Value: String(parsedLevel),
            detailStat4Label: 'Gold',
            detailStat4Value: form.gold.trim() || '0',
            detailStat5Label: 'Diamonds',
            detailStat5Value: form.diamonds.trim() || '0+',
            detailStat6Label: 'Veteran',
            detailStat6Value: form.veteranStatus.trim() || 'Verified',
          },
          armory: {
            evoTitle: 'Weapons & Evo Guns',
            evoDetails: form.evoDetails.trim(),
            bundlesTitle: 'Bundles & Rare Outfits',
            bundlesDetails: form.bundlesDetails.trim(),
            credibilityTitle: 'Guild & Bio / Credibility',
            credibilityDetails: form.credibilityDetails.trim(),
          },
          seller: {
            name: ownerName,
            phoneDisplay: waDisplay,
            phoneDigits: normalizeWhatsappDigits(waDisplay),
            sellerId: computedIdNo,
            replyTime: '~3 MIN REPLY',
            defaultOrderRef: `#BV-${Math.floor(10000 + Math.random() * 89999)}`,
          },
        };

        const replaceAcc = replaceAccountId ? accounts.find((a) => a.id === replaceAccountId) : undefined;
        const created = await createAccountInCloud(
          newAccount,
          actor,
          replaceAcc ? { account: replaceAcc, mode: replaceMode } : undefined
        );
        onAccountUpdated?.(created);
        void onRefreshAll();
        setSelectedId(created.id);
        setForm(accountToForm(created));
        setMode('edit');
        setReplaceAccountId('');
        setPhotoNotice(null);
        setLastCreatedTitle(created.title);
        setNotice(
          replaceAcc
            ? `New listing "${created.title}" saved permanently and old account updated!`
            : `New listing "${created.title}" saved permanently to cloud storage!`
        );
      } else if (selectedAccount) {
        const computedIdNo =
          !form.sellerId.trim() || form.sellerId.trim().toLowerCase() === 'auto'
            ? computeNextIdNo(accounts.filter((a) => a.id !== selectedAccount.id))
            : form.sellerId.trim();
        const ownerName = form.sellerName.trim() || 'Dip';
        const waDisplay = form.whatsappDisplay.trim() || '8695119855';

        const updated: FreeFireAccount = {
          ...selectedAccount,
          title: form.title.trim(),
          uid: form.uid.replace(/[^0-9]/g, ''),
          server: form.server.trim() || selectedAccount.server,
          tier: form.tier,
          tierBadgeStyle: form.tier === 'Grandmaster' || form.tier === 'OG Veteran' ? 'primary' : 'tertiary',
          level: parsedLevel || selectedAccount.level,
          price: parsedPrice,
          status: form.status,
          bindType: form.bindType.trim(),
          bindTransferNote: form.bindTransferNote.trim(),
          shortDescription: form.shortDescription.trim(),
          kdRatio: form.likes.trim() || selectedAccount.kdRatio,
          headshotRate: form.rank.trim() || selectedAccount.headshotRate,
          imageUrl: form.imageUrl,
          additionalImages: form.additionalImages.filter((u) => u && u !== form.imageUrl).slice(0, 20),
          vaultHighlights: {
            ...selectedAccount.vaultHighlights,
            bundle: form.bundle.trim(),
            evoGuns: form.evoGuns.trim(),
            ogItem: form.veteranStatus.trim(),
            diamonds: form.diamonds.trim(),
          },
          profileStatsOverride: {
            cardStat1Label: selectedAccount.profileStatsOverride?.cardStat1Label || 'Likes',
            cardStat1Value: form.likes.trim(),
            cardStat2Label: selectedAccount.profileStatsOverride?.cardStat2Label || 'Rank',
            cardStat2Value: form.rank.trim(),
            detailStat3Label: selectedAccount.profileStatsOverride?.detailStat3Label || 'Level',
            detailStat3Value: String(parsedLevel || selectedAccount.level),
            detailStat4Label: selectedAccount.profileStatsOverride?.detailStat4Label || 'Gold',
            detailStat4Value: form.gold.trim(),
            detailStat5Label: selectedAccount.profileStatsOverride?.detailStat5Label || 'Diamonds',
            detailStat5Value: form.diamonds.trim(),
            detailStat6Label: selectedAccount.profileStatsOverride?.detailStat6Label || 'Veteran',
            detailStat6Value: form.veteranStatus.trim(),
          },
          armory: {
            ...selectedAccount.armory,
            evoDetails: form.evoDetails.trim(),
            bundlesDetails: form.bundlesDetails.trim(),
            credibilityDetails: form.credibilityDetails.trim(),
          },
          seller: {
            ...selectedAccount.seller,
            name: ownerName,
            phoneDisplay: waDisplay,
            phoneDigits: normalizeWhatsappDigits(waDisplay),
            sellerId: computedIdNo,
          },
        };
        if (form.status === 'Sold') {
          updated.soldAt = selectedAccount.soldAt || new Date().toISOString();
        } else {
          delete updated.soldAt;
        }

        const saved = await updateAccountInCloud(
          selectedAccount,
          updated,
          [
            'title', 'uid', 'server', 'tier', 'level', 'price', 'status',
            'sellerId', 'sellerName', 'whatsappDisplay', 'bindType', 'shortDescription',
            'likes', 'rank', 'gold', 'diamonds', 'bundle', 'evoGuns', 'veteranStatus',
            'evoDetails', 'bundlesDetails', 'credibilityDetails', 'imageUrl', 'additionalImages',
          ],
          actor
        );
        onAccountUpdated?.(saved);
        setForm(accountToForm(saved));
        setPhotoNotice(null);
        setNotice(`Saved "${saved.title}" permanently — will stay updated after refresh!`);
      }
    } catch (err) {
      const detail = formatCloudError(err);
      setError(
        detail.includes('too large')
          ? detail
          : `Could not save changes to cloud storage: ${detail}`
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (accId: string) => {
    const target = accounts.find((a) => a.id === accId);
    if (!target) return;
    setDeleting(true);
    setError(null);
    setNotice(null);
    try {
      await deleteAccountInCloud(target, actor);
      setConfirmDeleteId(null);
      await onRefreshAll();
      const remaining = accounts.filter((a) => a.id !== accId);
      if (remaining[0]) {
        setSelectedId(remaining[0].id);
        setForm(accountToForm(remaining[0]));
      } else {
        handleStartCreate();
      }
      setNotice('Old account removed (saved in Audit Log so you can restore it anytime).');
    } catch (err) {
      setError(`Could not delete account from cloud storage: ${formatCloudError(err)}`);
    } finally {
      setDeleting(false);
    }
  };

  const handleToggleSoldStatus = async (acc: FreeFireAccount) => {
    const isSold = acc.status === 'Sold';
    const nextStatus: AccountStatus = isSold ? 'Available' : 'Sold';
    setTogglingSoldId(acc.id);
    setError(null);
    setNotice(null);
    try {
      const next: FreeFireAccount = { ...acc, status: nextStatus };
      if (nextStatus === 'Sold') {
        next.soldAt = new Date().toISOString();
      } else {
        delete next.soldAt;
      }
      const saved = await updateAccountInCloud(acc, next, ['status'], actor);
      onAccountUpdated?.(saved);
      if (mode === 'edit' && selectedAccount?.id === acc.id) {
        setForm((prev) => ({ ...prev, status: nextStatus }));
      }
      setNotice(
        nextStatus === 'Sold'
          ? `"${acc.title}" marked SOLD OUT permanently!`
          : `"${acc.title}" marked Available permanently!`
      );
    } catch (err) {
      setError(`Could not update Sold Out status in cloud storage: ${formatCloudError(err)}`);
    } finally {
      setTogglingSoldId(null);
    }
  };

  const inputClass =
    'w-full h-10 px-3 rounded-lg bg-bg-secondary border border-cyan/25 text-text-primary placeholder:text-text-secondary/60 font-body text-body-sm focus:border-cyan focus:outline-none';
  const labelClass = 'font-label text-label-sm text-cyan';

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Left Column: Account Switcher & Add New */}
      <aside className="xl:col-span-4 rounded-2xl bg-card border border-cyan/30 p-5 flex flex-col gap-4 shadow-xl">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-headline text-headline-sm text-text-primary">Store IDs ({accounts.length})</h2>
          <button
            type="button"
            onClick={handleStartCreate}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-label text-label-sm font-bold transition-all cursor-pointer ${
              mode === 'create'
                ? 'bg-purple text-text-primary shadow-[0_0_16px_rgba(139,92,246,0.4)]'
                : 'bg-cyan text-bg-main hover:brightness-110'
            }`}
          >
            <PlusCircle className="w-4 h-4" aria-hidden="true" />
            <span>{mode === 'create' ? 'Adding New ID' : 'Add New ID'}</span>
          </button>
        </div>

        <div className="flex flex-col gap-2 max-h-[540px] overflow-y-auto pr-1">
          {accounts.map((acc) => {
            const active = mode === 'edit' && selectedAccount?.id === acc.id;
            const statusColor =
              acc.status === 'Sold'
                ? 'bg-danger/20 border-danger/45 text-dark-error'
                : acc.status === 'Archived'
                  ? 'bg-bg-main border-text-secondary/30 text-text-secondary'
                  : acc.status === 'Reserved'
                    ? 'bg-warning/20 border-warning/45 text-warning'
                    : 'bg-success/15 border-success/40 text-success';
            const isSold = acc.status === 'Sold';
            const isToggling = togglingSoldId === acc.id;
            return (
              <div
                key={acc.id}
                className={`w-full rounded-xl border transition-all overflow-hidden ${
                  active
                    ? 'bg-card-elevated border-cyan shadow-[0_0_16px_rgba(0,200,255,0.2)]'
                    : isSold
                      ? 'bg-bg-secondary/65 border-danger/35'
                      : 'bg-bg-secondary/75 border-cyan/15 hover:border-cyan/45'
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleSelectEdit(acc.id)}
                  className="w-full text-left p-2.5 flex items-center gap-3 cursor-pointer"
                >
                  <div className="relative w-16 h-11 rounded-lg overflow-hidden border border-cyan/25 shrink-0">
                    <SmartImg
                      src={acc.imageUrl}
                      alt={acc.title}
                      className={`w-full h-full object-cover ${isSold ? 'grayscale opacity-60' : ''}`}
                    />
                    {isSold && (
                      <span className="absolute inset-0 bg-bg-main/55 flex items-center justify-center font-mono text-[9px] font-bold text-dark-error tracking-wider">
                        SOLD
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="font-title text-body-md font-semibold text-text-primary truncate">
                        {acc.title}
                      </span>
                      <span className={`px-1.5 py-0.5 rounded border font-mono text-[10px] shrink-0 ${statusColor}`}>
                        {acc.status || 'Available'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 font-mono text-[11px] text-text-secondary mt-0.5">
                      <span className="truncate">
                        {acc.seller?.sellerId ? `${acc.seller.sellerId} · ` : ''}#{acc.uid}
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="inline-flex items-center gap-0.5 text-purple">
                          <Images className="w-3 h-3" aria-hidden="true" />
                          <span>
                            {new Set([acc.imageUrl, ...(acc.additionalImages || [])].filter(Boolean)).size}
                          </span>
                        </span>
                        <span className="text-cyan">${acc.price}</span>
                      </div>
                    </div>
                  </div>
                </button>
                <div className="px-2.5 pb-2 pt-0.5 flex items-center justify-between gap-2">
                  {isSold ? (
                    <span className="font-mono text-[10px] text-warning tabular-nums truncate">
                      {getSoldOutRemainingMs(acc, nowMs) > 0
                        ? `Browse: ${formatCountdown(getSoldOutRemainingMs(acc, nowMs))}`
                        : 'Only in Sold Out page'}
                    </span>
                  ) : (
                    <span />
                  )}
                  <button
                    type="button"
                    disabled={isToggling}
                    onClick={() => void handleToggleSoldStatus(acc)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border font-label text-[11px] font-bold transition-all cursor-pointer disabled:opacity-60 shrink-0 ${
                      isSold
                        ? 'bg-success/15 border-success/45 text-success hover:bg-success/25'
                        : 'bg-danger/15 border-danger/45 text-dark-error hover:bg-danger/25'
                    }`}
                  >
                    {isToggling ? (
                      <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                    ) : isSold ? (
                      <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                    ) : (
                      <Ban className="w-3 h-3" aria-hidden="true" />
                    )}
                    <span>
                      {isToggling ? 'Updating...' : isSold ? 'Mark Available' : 'Sold Out'}
                    </span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </aside>

      {/* Right Column: Full Editor / New Account Form */}
      <form
        ref={formRef}
        noValidate
        onSubmit={handleSubmit}
        className={`xl:col-span-8 rounded-2xl bg-card border p-6 flex flex-col gap-5 shadow-xl scroll-mt-24 ${
          mode === 'create' ? 'border-purple/55' : 'border-cyan/30'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-cyan/15 pb-4">
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-headline text-headline-sm text-text-primary">
                {mode === 'create'
                  ? 'Add New Free Fire ID'
                  : `Edit Account: ${selectedAccount?.title || ''}`}
              </h2>
              {mode === 'create' && (
                <span className="px-2 py-0.5 rounded bg-purple/20 border border-purple/50 text-purple font-mono text-[11px] font-bold">
                  NEW LISTING
                </span>
              )}
            </div>
            <p className="font-body text-body-sm text-text-secondary">
              Changes sync instantly to the customer storefront link (no page refresh needed).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {mode === 'edit' ? (
              <button
                type="button"
                onClick={handleStartCreate}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan text-bg-main font-label text-label-sm font-bold hover:brightness-110 transition-all cursor-pointer"
              >
                <PlusCircle className="w-3.5 h-3.5" aria-hidden="true" />
                <span>+ Add New ID</span>
              </button>
            ) : (
              accounts[0] && (
                <button
                  type="button"
                  onClick={() => handleSelectEdit(selectedId || accounts[0].id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-bg-secondary border border-cyan/30 text-text-secondary hover:text-text-primary font-label text-label-sm cursor-pointer"
                >
                  <span>Back to Editing</span>
                </button>
              )
            )}
            {mode === 'edit' && selectedAccount && (
              <button
                type="button"
                disabled={togglingSoldId === selectedAccount.id}
                onClick={() => void handleToggleSoldStatus(selectedAccount)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border font-label text-label-sm font-bold transition-all cursor-pointer disabled:opacity-60 ${
                  selectedAccount.status === 'Sold'
                    ? 'bg-success/15 border-success/50 text-success hover:bg-success/25'
                    : 'bg-danger/20 border-danger/55 text-dark-error hover:bg-danger/30'
                }`}
              >
                {togglingSoldId === selectedAccount.id ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : selectedAccount.status === 'Sold' ? (
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>
                  {togglingSoldId === selectedAccount.id
                    ? 'Updating...'
                    : selectedAccount.status === 'Sold'
                      ? 'Mark Available'
                      : 'Mark Sold Out'}
                </span>
              </button>
            )}
            {mode === 'edit' && selectedAccount && (
              confirmDeleteId === selectedAccount.id ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={() => void handleDelete(selectedAccount.id)}
                    className="px-3 py-1.5 rounded-lg bg-danger text-text-primary font-label text-label-sm font-bold cursor-pointer disabled:opacity-60"
                  >
                    {deleting ? 'Removing...' : 'Confirm Delete'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(null)}
                    className="px-2.5 py-1.5 rounded-lg bg-bg-secondary border border-cyan/25 text-text-secondary font-label text-label-sm cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(selectedAccount.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-bg-secondary border border-danger/40 text-dark-error hover:bg-danger/15 font-label text-label-sm cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Delete Old ID</span>
                </button>
              )
            )}
          </div>
        </div>

        {notice && (
          <div className="rounded-xl bg-success/15 border border-success/45 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-success font-body text-body-sm">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{notice}</span>
            </div>
            {lastCreatedTitle && (
              <button
                type="button"
                onClick={handleStartCreate}
                className="px-3 py-1 rounded-lg bg-success text-bg-main font-label text-label-sm font-bold cursor-pointer hover:brightness-110"
              >
                + Add Another ID
              </button>
            )}
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-xl bg-danger/15 border border-danger/45 px-4 py-3 flex items-start gap-2 text-dark-error font-body text-body-sm"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {/* Replace Old Account Option (when creating a new ID) */}
        {mode === 'create' && accounts.length > 0 && (
          <div className="rounded-xl bg-bg-section border border-purple/35 p-4 flex flex-col gap-3">
            <span className="font-label text-label-sm text-purple">
              Replace an Old Account? (Optional)
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <select
                value={replaceAccountId}
                onChange={(e) => setReplaceAccountId(e.target.value)}
                className={inputClass + ' cursor-pointer'}
              >
                <option value="">Keep all existing accounts as-is</option>
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    Replace: {acc.title} (#{acc.uid})
                  </option>
                ))}
              </select>
              {replaceAccountId && (
                <select
                  value={replaceMode}
                  onChange={(e) => setReplaceMode(e.target.value as 'archive' | 'sold' | 'delete')}
                  className={inputClass + ' cursor-pointer'}
                >
                  <option value="archive">Hide old ID from customer store (Archive)</option>
                  <option value="sold">Show old ID with SOLD badge</option>
                  <option value="delete">Delete old ID (recoverable in Audit Log)</option>
                </select>
              )}
            </div>
          </div>
        )}

        {/* Screenshots Section */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDraggingPhoto(true);
          }}
          onDragLeave={() => setIsDraggingPhoto(false)}
          onDrop={(e) => void handleDropPhotos(e)}
          className={`flex flex-col gap-3 rounded-xl border p-4 transition-colors ${
            isDraggingPhoto
              ? 'bg-cyan/10 border-cyan border-dashed'
              : 'bg-bg-secondary/70 border-cyan/20'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-label text-label-md text-text-primary">
                  Account Photos &amp; Screenshots
                </span>
                <span className="px-2 py-0.5 rounded bg-purple/20 border border-purple/45 text-purple font-mono text-[11px] font-bold tabular-nums">
                  {new Set([form.imageUrl, ...form.additionalImages].filter(Boolean)).size} / 21
                </span>
              </div>
              <span className="font-body text-[12px] text-text-secondary">
                {mode === 'edit'
                  ? 'Upload up to 20 extra screenshots — all appear under the main profile photo when buyers click this ID.'
                  : 'Upload your main profile screenshot plus up to 20 extra ID screenshots.'}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                id="admin-primary-photo-input"
                type="file"
                accept="image/*"
                className="sr-only"
                disabled={uploadingPrimary}
                onChange={(e) => void handlePrimaryUpload(e)}
              />
              <label
                htmlFor="admin-primary-photo-input"
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-cyan/15 border border-cyan/45 text-cyan hover:bg-cyan/25 font-label text-label-sm font-semibold transition-colors ${
                  uploadingPrimary ? 'opacity-60 pointer-events-none' : 'cursor-pointer'
                }`}
              >
                {uploadingPrimary ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>
                  {uploadingPrimary
                    ? 'Uploading...'
                    : form.imageUrl
                      ? 'Replace Main Photo'
                      : 'Upload Main Photo'}
                </span>
              </label>

              <input
                id="admin-extra-photos-input"
                type="file"
                accept="image/*"
                multiple
                className="sr-only"
                disabled={uploadingExtra}
                onChange={(e) => void handleExtraUpload(e)}
              />
              <label
                htmlFor="admin-extra-photos-input"
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-purple/15 border border-purple/45 text-purple hover:bg-purple/25 font-label text-label-sm font-semibold transition-colors ${
                  uploadingExtra ? 'opacity-60 pointer-events-none' : 'cursor-pointer'
                }`}
              >
                {uploadingExtra ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{uploadingExtra ? 'Uploading...' : 'Add Gallery Photos'}</span>
              </label>
            </div>
          </div>

          {photoNotice && (
            <div className="rounded-lg bg-success/15 border border-success/40 px-3 py-2 flex items-center gap-2 text-success font-body text-body-sm">
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{photoNotice}</span>
            </div>
          )}

          {photoError && (
            <div
              role="alert"
              className="rounded-lg bg-danger/15 border border-danger/45 px-3 py-2 flex items-start gap-2 text-dark-error font-body text-body-sm"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{photoError}</span>
            </div>
          )}

          {!form.imageUrl && form.additionalImages.length === 0 ? (
            <label
              htmlFor="admin-primary-photo-input"
              className="w-full py-7 px-4 rounded-xl border-2 border-dashed border-cyan/35 bg-bg-main/40 hover:border-cyan hover:bg-bg-main/65 transition-all flex flex-col items-center justify-center gap-1.5 cursor-pointer text-center"
            >
              {uploadingPrimary ? (
                <Loader2 className="w-7 h-7 text-cyan animate-spin" aria-hidden="true" />
              ) : (
                <Upload className="w-7 h-7 text-cyan" aria-hidden="true" />
              )}
              <span className="font-label text-label-md text-text-primary">
                {uploadingPrimary ? 'Uploading screenshot...' : 'Tap here to upload main screenshot'}
              </span>
              <span className="font-body text-[12px] text-text-secondary">
                Supports phone screenshots, JPG, PNG, or WebP (or drag &amp; drop here)
              </span>
            </label>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {form.imageUrl && (
                <div className="relative aspect-video rounded-lg overflow-hidden border-2 border-cyan bg-bg-main">
                  <SmartImg
                    key={form.imageUrl}
                    src={form.imageUrl}
                    alt="Primary screenshot"
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-cyan text-bg-main font-mono text-[10px] font-bold">
                    MAIN
                  </span>
                  <button
                    type="button"
                    aria-label="Remove main photo"
                    onClick={() => {
                      const [nextMain = '', ...rest] = form.additionalImages;
                      setForm((prev) => ({
                        ...prev,
                        imageUrl: nextMain,
                        additionalImages: rest,
                      }));
                      if (mode === 'edit' && selectedAccount) {
                        void persistAccountPhotos(selectedAccount.id, nextMain, rest).then((ok) => {
                          if (ok) {
                            setPhotoNotice('Main photo removed live from the buyer page.');
                          }
                        });
                      }
                    }}
                    className="absolute top-1 right-1 w-6 h-6 rounded bg-bg-main/85 text-text-primary hover:text-danger flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              )}
              {form.additionalImages.map((url) => (
                <div
                  key={url}
                  className="relative aspect-video rounded-lg overflow-hidden border border-purple/40 bg-bg-main"
                >
                  <SmartImg src={url} alt="Gallery screenshot" className="w-full h-full object-cover" />
                  <button
                    type="button"
                    title="Set as main screenshot"
                    aria-label="Set as main photo"
                    onClick={() => {
                      const nextExtras = [
                        ...(form.imageUrl ? [form.imageUrl] : []),
                        ...form.additionalImages.filter((u) => u !== url),
                      ];
                      setForm((prev) => ({
                        ...prev,
                        imageUrl: url,
                        additionalImages: nextExtras,
                      }));
                      if (mode === 'edit' && selectedAccount) {
                        void persistAccountPhotos(selectedAccount.id, url, nextExtras).then((ok) => {
                          if (ok) {
                            setPhotoNotice('Main photo updated live on the buyer page instantly!');
                          }
                        });
                      }
                    }}
                    className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-bg-main/85 border border-cyan/40 text-cyan hover:bg-cyan hover:text-bg-main font-mono text-[10px] inline-flex items-center gap-0.5 cursor-pointer"
                  >
                    <Star className="w-2.5 h-2.5" aria-hidden="true" />
                    <span>Set Main</span>
                  </button>
                  <button
                    type="button"
                    aria-label="Remove gallery photo"
                    onClick={() => {
                      const nextExtras = form.additionalImages.filter((u) => u !== url);
                      setForm((prev) => ({
                        ...prev,
                        additionalImages: nextExtras,
                      }));
                      if (mode === 'edit' && selectedAccount) {
                        void persistAccountPhotos(selectedAccount.id, form.imageUrl, nextExtras).then(
                          (ok) => {
                            if (ok) {
                              setPhotoNotice('Gallery photo removed live from the buyer page.');
                            }
                          }
                        );
                      }
                    }}
                    className="absolute top-1 right-1 w-6 h-6 rounded bg-bg-main/85 text-text-primary hover:text-danger flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              ))}
              {form.additionalImages.length < 20 && (
                <label
                  htmlFor="admin-extra-photos-input"
                  className={`aspect-video rounded-lg border-2 border-dashed border-purple/45 bg-purple/10 hover:bg-purple/20 hover:border-purple flex flex-col items-center justify-center gap-1 p-2 text-center transition-all ${
                    uploadingExtra ? 'opacity-60 pointer-events-none' : 'cursor-pointer'
                  }`}
                >
                  {uploadingExtra ? (
                    <Loader2 className="w-5 h-5 text-purple animate-spin" aria-hidden="true" />
                  ) : (
                    <ImagePlus className="w-5 h-5 text-purple" aria-hidden="true" />
                  )}
                  <span className="font-label text-[11px] font-bold text-purple leading-tight">
                    {uploadingExtra ? 'Uploading...' : '+ Add More Screenshots'}
                  </span>
                </label>
              )}
            </div>
          )}
        </div>

        {/* Core Fields */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          <label className="flex flex-col gap-1 sm:col-span-2 lg:col-span-1">
            <span className={labelClass}>Account Name / Title *</span>
            <input
              ref={titleInputRef}
              type="text"
              value={form.title}
              onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
              placeholder="e.g. NEXZ x"
              className={inputClass}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className={labelClass}>UID *</span>
            <input
              type="text"
              inputMode="numeric"
              value={form.uid}
              onChange={(e) => setForm((p) => ({ ...p, uid: e.target.value }))}
              placeholder="e.g. 2027861301"
              className={inputClass + ' font-mono'}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className={labelClass}>Server</span>
            <input
              type="text"
              value={form.server}
              onChange={(e) => setForm((p) => ({ ...p, server: e.target.value }))}
              placeholder="IND"
              className={inputClass}
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className={labelClass}>Price ($) *</span>
            <input
              ref={priceInputRef}
              type="number"
              min="0"
              step="any"
              value={form.price}
              onChange={(e) => setForm((p) => ({ ...p, price: e.target.value }))}
              placeholder="Enter price..."
              className={inputClass + ' font-mono'}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className={labelClass}>Level</span>
            <input
              type="number"
              min="1"
              max="120"
              value={form.level}
              onChange={(e) => setForm((p) => ({ ...p, level: e.target.value }))}
              className={inputClass + ' font-mono'}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className={labelClass}>Tier</span>
            <select
              value={form.tier}
              onChange={(e) => setForm((p) => ({ ...p, tier: e.target.value as AccountTier }))}
              className={inputClass + ' cursor-pointer'}
            >
              {TIER_OPTIONS.filter((t) => t.value !== 'all').map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1">
            <span className={labelClass}>Listing Status</span>
            <select
              value={form.status}
              onChange={(e) => setForm((p) => ({ ...p, status: e.target.value as AccountStatus }))}
              className={inputClass + ' cursor-pointer'}
            >
              {STATUS_OPTIONS.map((st) => (
                <option key={st} value={st}>
                  {st === 'Archived' ? 'Archived (Hidden from Store)' : st}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className={labelClass}>Bind Type</span>
            <input
              type="text"
              value={form.bindType}
              onChange={(e) => setForm((p) => ({ ...p, bindType: e.target.value }))}
              placeholder="Google Bind"
              className={inputClass}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className={labelClass}>Likes</span>
            <input
              type="text"
              value={form.likes}
              onChange={(e) => setForm((p) => ({ ...p, likes: e.target.value }))}
              placeholder="e.g. 5,912"
              className={inputClass}
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className={labelClass}>Visible Rank</span>
            <input
              type="text"
              value={form.rank}
              onChange={(e) => setForm((p) => ({ ...p, rank: e.target.value }))}
              placeholder="e.g. CS S40 5★"
              className={inputClass}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className={labelClass}>Gold Coins</span>
            <input
              type="text"
              value={form.gold}
              onChange={(e) => setForm((p) => ({ ...p, gold: e.target.value }))}
              placeholder="e.g. 18,402"
              className={inputClass}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className={labelClass}>Diamonds</span>
            <input
              type="text"
              value={form.diamonds}
              onChange={(e) => setForm((p) => ({ ...p, diamonds: e.target.value }))}
              placeholder="e.g. 1+"
              className={inputClass}
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className={labelClass}>Card Highlight: Bundle</span>
            <input
              type="text"
              value={form.bundle}
              onChange={(e) => setForm((p) => ({ ...p, bundle: e.target.value }))}
              placeholder="e.g. Madara Bundle"
              className={inputClass}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className={labelClass}>Card Highlight: Weapons</span>
            <input
              type="text"
              value={form.evoGuns}
              onChange={(e) => setForm((p) => ({ ...p, evoGuns: e.target.value }))}
              placeholder="e.g. Lv.7 Max Evo"
              className={inputClass}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className={labelClass}>Veteran / OG Tag</span>
            <input
              type="text"
              value={form.veteranStatus}
              onChange={(e) => setForm((p) => ({ ...p, veteranStatus: e.target.value }))}
              placeholder="e.g. 7 Years Old"
              className={inputClass}
            />
          </label>
        </div>

        {/* Owner, WhatsApp Desk & ID No */}
        <div className="rounded-xl bg-bg-secondary/65 border border-cyan/20 p-4 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-label text-label-md text-text-primary">
              Owner, WhatsApp Desk &amp; ID No
            </span>
            <span className="font-body text-[12px] text-text-secondary">
              Shown in the WhatsApp handoff section on the buyer ID page.
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="admin-id-no-input" className={labelClass}>
                  ID No (Auto / Manual)
                </label>
                <button
                  type="button"
                  onClick={() => {
                    const pool =
                      mode === 'edit' && selectedAccount
                        ? accounts.filter((a) => a.id !== selectedAccount.id)
                        : accounts;
                    setForm((p) => ({ ...p, sellerId: computeNextIdNo(pool) }));
                  }}
                  className="px-2 py-0.5 rounded bg-cyan/15 border border-cyan/40 text-cyan hover:bg-cyan hover:text-bg-main font-mono text-[10px] font-bold transition-colors cursor-pointer"
                >
                  Auto
                </button>
              </div>
              <input
                id="admin-id-no-input"
                type="text"
                value={form.sellerId}
                onChange={(e) => setForm((p) => ({ ...p, sellerId: e.target.value }))}
                placeholder="e.g. #ID-01 (blank = auto)"
                className={inputClass + ' font-mono'}
              />
            </div>
            <label className="flex flex-col gap-1">
              <span className={labelClass}>Verified Owner</span>
              <input
                type="text"
                value={form.sellerName}
                onChange={(e) => setForm((p) => ({ ...p, sellerName: e.target.value }))}
                placeholder="Dip"
                className={inputClass}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className={labelClass}>WhatsApp Desk</span>
              <input
                type="text"
                inputMode="tel"
                value={form.whatsappDisplay}
                onChange={(e) => setForm((p) => ({ ...p, whatsappDisplay: e.target.value }))}
                placeholder="8695119855"
                className={inputClass + ' font-mono'}
              />
            </label>
          </div>
        </div>

        <label className="flex flex-col gap-1">
          <span className={labelClass}>Short Description</span>
          <textarea
            rows={2}
            value={form.shortDescription}
            onChange={(e) => setForm((p) => ({ ...p, shortDescription: e.target.value }))}
            placeholder="Highlight key bundles, Evo guns, rank, and veteran age..."
            className="w-full p-3 rounded-lg bg-bg-secondary border border-cyan/25 text-text-primary placeholder:text-text-secondary/60 font-body text-body-sm focus:border-cyan focus:outline-none resize-none"
          />
        </label>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          <label className="flex flex-col gap-1">
            <span className={labelClass}>Weapons &amp; Evo Details</span>
            <textarea
              rows={3}
              value={form.evoDetails}
              onChange={(e) => setForm((p) => ({ ...p, evoDetails: e.target.value }))}
              className="w-full p-2.5 rounded-lg bg-bg-secondary border border-cyan/25 text-text-primary font-body text-body-sm focus:border-cyan focus:outline-none resize-none"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className={labelClass}>Bundles &amp; Outfits Details</span>
            <textarea
              rows={3}
              value={form.bundlesDetails}
              onChange={(e) => setForm((p) => ({ ...p, bundlesDetails: e.target.value }))}
              className="w-full p-2.5 rounded-lg bg-bg-secondary border border-cyan/25 text-text-primary font-body text-body-sm focus:border-cyan focus:outline-none resize-none"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className={labelClass}>Guild &amp; Bio / Credibility</span>
            <textarea
              rows={3}
              value={form.credibilityDetails}
              onChange={(e) => setForm((p) => ({ ...p, credibilityDetails: e.target.value }))}
              className="w-full p-2.5 rounded-lg bg-bg-secondary border border-cyan/25 text-text-primary font-body text-body-sm focus:border-cyan focus:outline-none resize-none"
            />
          </label>
        </div>

        <div className="flex flex-col gap-3 pt-3 border-t border-cyan/15">
          {error && (
            <div
              role="alert"
              className="rounded-lg bg-danger/15 border border-danger/45 px-3.5 py-2.5 flex items-start gap-2 text-dark-error font-body text-body-sm"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}
          {notice && (
            <div className="rounded-lg bg-success/15 border border-success/45 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-success font-body text-body-sm">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{notice}</span>
              </div>
              {lastCreatedTitle && (
                <button
                  type="button"
                  onClick={handleStartCreate}
                  className="px-3 py-1 rounded-lg bg-success text-bg-main font-label text-label-sm font-bold cursor-pointer hover:brightness-110"
                >
                  + Add Another ID
                </button>
              )}
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="font-body text-[12px] text-text-secondary">
              {mode === 'create'
                ? 'New IDs appear on the buyer page instantly after publishing.'
                : 'All photo and detail updates appear on the buyer page instantly.'}
            </span>
            <button
              type="submit"
              disabled={saving || uploadingPrimary || uploadingExtra}
              className="btn-winter-3d px-6 py-3 rounded-xl font-label text-label-md font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : mode === 'create' ? (
                <PlusCircle className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Save className="w-4 h-4" aria-hidden="true" />
              )}
              <span>
                {saving
                  ? mode === 'create'
                    ? 'Publishing...'
                    : 'Saving...'
                  : uploadingPrimary || uploadingExtra
                    ? 'Uploading Photo...'
                    : mode === 'create'
                      ? 'Publish New ID Live'
                      : 'Save Changes & Sync Store'}
              </span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
