import type { FreeFireAccount } from './types';

export const SOLD_OUT_BROWSE_WINDOW_MS = 24 * 60 * 60 * 1000;

export function getSoldTimestampMs(account: FreeFireAccount): number | null {
  if (account.status !== 'Sold') return null;
  const raw = account.soldAt || account.updatedAt;
  if (!raw) return null;
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

export function getSoldOutRemainingMs(account: FreeFireAccount, nowMs: number): number {
  const soldMs = getSoldTimestampMs(account);
  if (soldMs === null) return SOLD_OUT_BROWSE_WINDOW_MS;
  return Math.max(0, soldMs + SOLD_OUT_BROWSE_WINDOW_MS - nowMs);
}

export function isSoldOutExpiredFromBrowse(account: FreeFireAccount, nowMs: number): boolean {
  if (account.status !== 'Sold') return false;
  return getSoldOutRemainingMs(account, nowMs) <= 0;
}

export function formatCountdown(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(remainingMs / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return [hours, minutes, seconds].map((unit) => String(unit).padStart(2, '0')).join(':');
}
