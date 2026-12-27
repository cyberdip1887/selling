import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Ban, Clock } from 'lucide-react';
import {
  formatCountdown,
  getSoldOutRemainingMs,
  getSoldTimestampMs,
} from '../shared/soldStatus';
import type { AccountReview, FreeFireAccount } from '../shared/types';
import { CustomerFeedbackSection } from './CustomerFeedbackSection';
import { AccountCard } from './HomeCatalog';

interface SoldOutPageProps {
  accounts: FreeFireAccount[];
  reviews: AccountReview[];
  onBackToCatalog: () => void;
  onSelectAccount: (accountId: string) => void;
  onReviewSubmitted: (review: AccountReview) => void;
}

export function SoldOutPage({
  accounts,
  reviews,
  onBackToCatalog,
  onSelectAccount,
  onReviewSubmitted,
}: SoldOutPageProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  const soldAccounts = useMemo(() => {
    return accounts
      .filter((acc) => acc.status === 'Sold')
      .sort((a, b) => (getSoldTimestampMs(b) ?? 0) - (getSoldTimestampMs(a) ?? 0));
  }, [accounts]);

  const hasActiveCountdown = useMemo(
    () => soldAccounts.some((acc) => getSoldOutRemainingMs(acc, nowMs) > 0),
    [soldAccounts, nowMs]
  );

  useEffect(() => {
    if (!hasActiveCountdown) return;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [hasActiveCountdown]);

  return (
    <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 md:px-8 py-6 flex flex-col gap-10">
      {/* Page Header */}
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
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-danger/15 border border-danger/45 text-dark-error font-mono text-mono-sm font-bold tabular-nums">
            <Ban className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{soldAccounts.length} SOLD OUT</span>
          </span>
        </div>

        <div className="rounded-2xl bg-bg-section/90 border border-danger/35 p-6 sm:p-8 flex flex-col gap-2 shadow-[0_14px_38px_rgba(0,0,0,0.42)]">
          <h1 className="font-headline text-headline-lg text-text-primary text-balance">
            Sold Out Free Fire IDs
          </h1>
          <p className="font-body text-body-md text-text-secondary max-w-2xl">
            Every account marked Sold Out by the store admin is archived here permanently as proof
            of completed transfers. Sold IDs stay at the end of Browse IDs for 24 hours with a live
            countdown before moving here exclusively.
          </p>
        </div>
      </section>

      {/* Sold Out Cards Grid */}
      <section aria-label="Sold out Free Fire IDs" className="flex flex-col gap-5">
        {soldAccounts.length === 0 ? (
          <div className="rounded-2xl bg-card border border-cyan/25 p-10 sm:p-14 text-center flex flex-col items-center gap-3 shadow-xl">
            <div className="w-12 h-12 rounded-xl bg-danger/15 border border-danger/35 text-dark-error flex items-center justify-center">
              <Clock className="w-6 h-6" aria-hidden="true" />
            </div>
            <h2 className="font-headline text-headline-sm text-text-primary">
              No Sold Out IDs yet
            </h2>
            <p className="font-body text-body-md text-text-secondary max-w-md">
              When the admin marks an account as Sold Out, it will show up here with its full
              proof details.
            </p>
            <button
              type="button"
              onClick={onBackToCatalog}
              className="mt-2 px-5 py-2.5 rounded-lg bg-cyan text-bg-main font-label text-label-lg font-bold hover:brightness-110 transition-all cursor-pointer"
            >
              Browse Available IDs
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6 items-stretch">
            {soldAccounts.map((account) => {
              const remainingMs = getSoldOutRemainingMs(account, nowMs);
              const soldTs = getSoldTimestampMs(account);
              return (
                <div key={account.id} className="flex flex-col gap-2">
                  <AccountCard
                    account={account}
                    countdownRemainingMs={remainingMs > 0 ? remainingMs : null}
                    onSelect={() => onSelectAccount(account.id)}
                    onPurchase={() => onSelectAccount(account.id)}
                  />
                  <div className="px-3 py-2 rounded-lg bg-bg-secondary/85 border border-danger/25 flex items-center justify-between gap-2 font-mono text-[11px] text-text-secondary">
                    <span className="truncate">
                      {soldTs
                        ? `Sold ${new Date(soldTs).toLocaleDateString()}`
                        : 'Marked Sold Out'}
                    </span>
                    <span
                      className={
                        remainingMs > 0
                          ? 'text-warning font-bold tabular-nums shrink-0'
                          : 'text-text-secondary/80 shrink-0'
                      }
                    >
                      {remainingMs > 0
                        ? `Browse: ${formatCountdown(remainingMs)}`
                        : 'Archived from Browse'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Customer Feedback Proof right below Sold Out archive */}
      <CustomerFeedbackSection
        reviews={reviews}
        onReviewSubmitted={onReviewSubmitted}
      />
    </main>
  );
}
