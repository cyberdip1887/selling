import { useMemo } from 'react';
import { ArrowLeft, Camera, ShieldCheck, Star } from 'lucide-react';
import type { AccountReview } from '../shared/types';
import { CustomerFeedbackSection } from './CustomerFeedbackSection';

interface VerifiedReviewsPageProps {
  reviews: AccountReview[];
  onBackToCatalog: () => void;
  onReviewSubmitted: (review: AccountReview) => void;
}

export function VerifiedReviewsPage({
  reviews,
  onBackToCatalog,
  onReviewSubmitted,
}: VerifiedReviewsPageProps) {
  const stats = useMemo(() => {
    const count = reviews.length;
    const withProof = reviews.filter((r) => Boolean(r.screenshotUrl)).length;
    const avg =
      count > 0
        ? (
            reviews.reduce((sum, r) => sum + Math.max(1, Math.min(5, r.rating || 5)), 0) / count
          ).toFixed(1)
        : '—';
    return { count, withProof, avg };
  }, [reviews]);

  return (
    <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 md:px-8 py-6 flex flex-col gap-8">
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
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-success/15 border border-success/40 text-success font-label text-label-sm font-bold">
            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
            <span>VERIFIED BUYER FEEDBACK</span>
          </span>
        </div>

        <div className="rounded-2xl bg-bg-section/90 border border-cyan/30 p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6 shadow-[0_14px_38px_rgba(0,0,0,0.42)]">
          <div className="flex flex-col gap-2 max-w-2xl">
            <h1 className="font-headline text-headline-lg text-text-primary text-balance">
              Verified Reviews &amp; Delivery Proof
            </h1>
            <p className="font-body text-body-md text-text-secondary">
              Browse every published buyer review and proof screenshot submitted to Deep &amp; Musu
              X FF Store. New reviews appear here live right after submission.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3 shrink-0">
            <div className="rounded-xl bg-bg-secondary border border-cyan/20 px-4 py-3 text-center">
              <span className="font-mono text-headline-sm text-cyan tabular-nums block">
                {stats.count}
              </span>
              <span className="font-label text-label-sm text-text-secondary">REVIEWS</span>
            </div>
            <div className="rounded-xl bg-bg-secondary border border-warning/25 px-4 py-3 text-center">
              <span className="font-mono text-headline-sm text-warning tabular-nums inline-flex items-center justify-center gap-1">
                <Star className="w-4 h-4 fill-current" aria-hidden="true" />
                {stats.avg}
              </span>
              <span className="font-label text-label-sm text-text-secondary block">RATING</span>
            </div>
            <div className="rounded-xl bg-bg-secondary border border-purple/25 px-4 py-3 text-center">
              <span className="font-mono text-headline-sm text-purple tabular-nums inline-flex items-center justify-center gap-1">
                <Camera className="w-4 h-4" aria-hidden="true" />
                {stats.withProof}
              </span>
              <span className="font-label text-label-sm text-text-secondary block">PROOFS</span>
            </div>
          </div>
        </div>
      </section>

      <CustomerFeedbackSection
        reviews={reviews}
        onReviewSubmitted={onReviewSubmitted}
        layout="grid"
        sectionId="all-verified-reviews"
        heading="All Verified Feedback"
        subheading="Click any proof screenshot to inspect it in full size, or share your own experience."
      />
    </main>
  );
}
