import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ImagePlus,
  Loader2,
  MessageSquarePlus,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import type { AccountReview } from '../shared/types';

interface CustomerFeedbackSectionProps {
  reviews: AccountReview[];
  onReviewSubmitted?: (review: AccountReview) => void;
  sectionId?: string;
  heading?: string;
  subheading?: string;
  layout?: 'rail' | 'grid';
}

const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_FILE_BYTES = 8 * 1024 * 1024;

export function CustomerFeedbackSection({
  reviews,
  onReviewSubmitted,
  sectionId = 'reviews',
  heading = 'Buyer Feedback & Proof',
  subheading = 'Share your review and delivery proof screenshot after purchasing an account.',
  layout = 'rail',
}: CustomerFeedbackSectionProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [lightboxTitle, setLightboxTitle] = useState<string>('');

  // Form state
  const [handle, setHandle] = useState('');
  const [rating, setRating] = useState(5);
  const [selectedOrderRef, setSelectedOrderRef] = useState('');
  const [comment, setComment] = useState('');
  const [screenshotDataUrl, setScreenshotDataUrl] = useState<string | null>(null);
  const [screenshotName, setScreenshotName] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const railRef = useRef<HTMLDivElement | null>(null);

  const scrollRail = (direction: 'left' | 'right') => {
    const el = railRef.current;
    if (!el) return;
    const distance = Math.max(300, el.clientWidth * 0.75);
    el.scrollBy({ left: direction === 'left' ? -distance : distance, behavior: 'smooth' });
  };

  const openModal = () => {
    setFormError(null);
    setModalOpen(true);
  };

  const closeModal = () => {
    if (submitting) return;
    setModalOpen(false);
    setFormError(null);
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    setFormError(null);
    const file = event.target.files?.[0];
    if (!file) return;
    if (!ALLOWED_TYPES.has(file.type)) {
      setFormError('Only JPEG, PNG, or WebP screenshots are accepted.');
      event.target.value = '';
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setFormError('Screenshot exceeds the 8 MB limit. Please choose a smaller image.');
      event.target.value = '';
      return;
    }
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Could not read the selected image.'));
        reader.readAsDataURL(file);
      });
      setScreenshotDataUrl(dataUrl);
      setScreenshotName(file.name);
    } catch {
      setFormError('Failed to read image file.');
    } finally {
      event.target.value = '';
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    setSuccessNotice(null);

    if (handle.trim().length < 2) {
      setFormError('Please enter your name or gamer handle (at least 2 characters).');
      return;
    }
    if (comment.trim().length < 8) {
      setFormError('Please write a brief feedback message (at least 8 characters).');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/reviews', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          handle: handle.trim(),
          rating,
          orderRef: selectedOrderRef.trim() || undefined,
          comment: comment.trim(),
          screenshotDataUrl: screenshotDataUrl || undefined,
        }),
      });
      const data = (await res.json()) as { review?: AccountReview; error?: string };
      if (!res.ok || !data.review) {
        setFormError(data.error || 'Could not submit your feedback. Please try again.');
        return;
      }

      onReviewSubmitted?.(data.review);
      setHandle('');
      setRating(5);
      setSelectedOrderRef('');
      setComment('');
      setScreenshotDataUrl(null);
      setScreenshotName('');
      setModalOpen(false);
      setSuccessNotice('Thank you! Your feedback and proof screenshot are now live.');
      window.setTimeout(() => setSuccessNotice(null), 5000);
    } catch {
      setFormError('Network error while submitting feedback. Please retry.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      id={sectionId}
      aria-label="Customer feedback and proof screenshots"
      className="flex flex-col gap-5 pb-4 scroll-mt-24"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-headline text-headline-md text-text-primary">{heading}</h2>
          <p className="font-body text-body-md text-text-secondary">{subheading}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-card border border-cyan/25">
            <Star className="w-4 h-4 text-warning fill-current" aria-hidden="true" />
            <span className="font-mono text-mono-sm text-text-primary tabular-nums">
              {reviews.length} Reviews
            </span>
          </div>
          {layout === 'rail' && (
            <div className="hidden sm:inline-flex items-center gap-1">
              <button
                type="button"
                onClick={() => scrollRail('left')}
                aria-label="Scroll feedback left"
                className="w-9 h-9 rounded-lg bg-card border border-cyan/25 text-text-secondary hover:text-cyan hover:border-cyan flex items-center justify-center transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => scrollRail('right')}
                aria-label="Scroll feedback right"
                className="w-9 h-9 rounded-lg bg-card border border-cyan/25 text-text-secondary hover:text-cyan hover:border-cyan flex items-center justify-center transition-colors cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={openModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan text-bg-main font-label text-label-md font-bold hover:brightness-110 transition-all shadow-[0_0_16px_rgba(0,200,255,0.28)] cursor-pointer whitespace-nowrap"
          >
            <MessageSquarePlus className="w-4 h-4" aria-hidden="true" />
            <span>Add Feedback</span>
          </button>
        </div>
      </div>

      {successNotice && (
        <div className="rounded-xl bg-success/15 border border-success/45 px-4 py-3 flex items-center gap-2 text-success font-body text-body-sm">
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{successNotice}</span>
        </div>
      )}

      {/* Horizontal scroll rail OR full-page responsive grid */}
      <div
        ref={railRef}
        className={
          layout === 'grid'
            ? 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 items-stretch'
            : 'flex items-stretch gap-5 overflow-x-auto snap-x snap-mandatory pb-3 -mx-1 px-1'
        }
      >
        {/* Single Feedback & Screenshot Upload Slot */}
        <button
          type="button"
          onClick={openModal}
          className={
            layout === 'grid'
              ? 'w-full rounded-2xl border-2 border-dashed border-cyan/40 bg-bg-section/60 hover:border-cyan hover:bg-card/70 transition-all p-6 min-h-[250px] flex flex-col items-center justify-center gap-3 text-center cursor-pointer group'
              : 'w-[290px] sm:w-[320px] shrink-0 snap-start rounded-2xl border-2 border-dashed border-cyan/40 bg-bg-section/60 hover:border-cyan hover:bg-card/70 transition-all p-6 min-h-[250px] flex flex-col items-center justify-center gap-3 text-center cursor-pointer group'
          }
        >
          <span className="w-12 h-12 rounded-xl bg-card border border-cyan/35 text-cyan group-hover:scale-105 transition-transform flex items-center justify-center shadow-[0_0_16px_rgba(0,200,255,0.18)]">
            <Camera className="w-6 h-6" aria-hidden="true" />
          </span>
          <span className="font-title text-title-md text-text-primary">
            Add Feedback &amp; Screenshot
          </span>
          <span className="font-body text-body-sm text-text-secondary max-w-[230px]">
            Upload 1 proof screenshot with your buyer review.
          </span>
          <span className="font-label text-label-sm text-cyan px-3 py-1 rounded-lg bg-cyan/10 border border-cyan/30 mt-1">
            + Upload Proof Slot
          </span>
        </button>

        {reviews.length === 0 && (
          <div
            className={
              layout === 'grid'
                ? 'w-full section-card p-6 min-h-[250px] flex flex-col items-center justify-center gap-2.5 text-center'
                : 'w-[290px] sm:w-[360px] shrink-0 snap-start section-card p-6 min-h-[250px] flex flex-col items-center justify-center gap-2.5 text-center'
            }
          >
            <Star className="w-8 h-8 text-cyan/45" aria-hidden="true" />
            <span className="font-title text-title-md text-text-primary">
              No Verified Reviews Yet
            </span>
            <p className="font-body text-body-sm text-text-secondary max-w-[250px]">
              Only real customer feedback and proof screenshots posted here are displayed.
            </p>
          </div>
        )}

        {/* All Submitted Feedback & Proof Cards */}
        {reviews.map((review) => {
          const stars = Math.max(1, Math.min(5, review.rating || 5));
          return (
            <article
              key={review.id}
              className={
                layout === 'grid'
                  ? 'w-full section-card overflow-hidden flex flex-col justify-between'
                  : 'w-[290px] sm:w-[340px] shrink-0 snap-start section-card overflow-hidden flex flex-col justify-between'
              }
            >
              {review.screenshotUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setLightboxUrl(review.screenshotUrl || null);
                    setLightboxTitle(`${review.handle} — Proof Screenshot`);
                  }}
                  className="relative aspect-video w-full overflow-hidden border-b border-cyan/20 bg-bg-secondary block cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan shrink-0"
                >
                  <img
                    src={review.screenshotUrl}
                    alt={`Proof screenshot uploaded by ${review.handle}`}
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                    loading="lazy"
                  />
                  <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded bg-bg-main/85 border border-cyan/40 text-cyan font-mono text-[11px] inline-flex items-center gap-1">
                    <Camera className="w-3 h-3" aria-hidden="true" />
                    <span>View Proof</span>
                  </span>
                </button>
              )}

              <div className="p-5 flex flex-col justify-between gap-4 flex-1">
                <div className="flex flex-col gap-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-title text-title-md text-text-primary block truncate">
                        {review.handle}
                      </span>
                      <div
                        className="flex items-center gap-0.5 mt-0.5"
                        aria-label={`${stars} out of 5 stars`}
                      >
                        {[1, 2, 3, 4, 5].map((n) => (
                          <Star
                            key={n}
                            className={
                              n <= stars
                                ? 'w-3.5 h-3.5 text-warning fill-current'
                                : 'w-3.5 h-3.5 text-text-secondary/35'
                            }
                            aria-hidden="true"
                          />
                        ))}
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-success/15 border border-success/40 text-success font-label text-label-sm whitespace-nowrap shrink-0">
                      {review.badge}
                    </span>
                  </div>
                  <p className="font-body text-body-md text-text-secondary text-pretty">
                    {review.comment}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-cyan/10">
                  <span className="font-mono text-mono-sm text-cyan/85 truncate">
                    {review.purchaseNote}
                  </span>
                  {review.createdAt && !review.isStoreSeed && (
                    <span className="font-mono text-[11px] text-text-secondary whitespace-nowrap shrink-0">
                      {new Date(review.createdAt).toLocaleDateString()}
                    </span>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {/* Submit Feedback & Proof Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="feedback-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-bg-main/80 backdrop-blur-sm"
          onClick={closeModal}
        >
          <div
            className="w-full max-w-lg rounded-2xl bg-card border border-cyan/40 shadow-[0_24px_70px_rgba(0,0,0,0.65)] overflow-hidden max-h-[92vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 bg-bg-secondary border-b border-cyan/20 flex items-center justify-between gap-3">
              <div>
                <h3
                  id="feedback-modal-title"
                  className="font-headline text-headline-sm text-text-primary"
                >
                  Share Feedback &amp; Proof
                </h3>
                <p className="font-body text-body-sm text-text-secondary">
                  Your review appears live on the store immediately.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close feedback form"
                onClick={closeModal}
                className="w-8 h-8 rounded-lg bg-card border border-cyan/25 text-text-secondary hover:text-cyan flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 flex flex-col gap-4 overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-sm text-cyan">Your Name / Handle *</span>
                  <input
                    type="text"
                    required
                    maxLength={60}
                    value={handle}
                    onChange={(e) => setHandle(e.target.value)}
                    placeholder="e.g. @rahul_ff"
                    className="h-10 px-3 rounded-lg bg-bg-secondary border border-cyan/25 text-text-primary placeholder:text-text-secondary/60 font-body text-body-md focus:border-cyan focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-sm text-cyan">Order Reference (Optional)</span>
                  <input
                    type="text"
                    maxLength={40}
                    value={selectedOrderRef}
                    onChange={(e) => setSelectedOrderRef(e.target.value)}
                    placeholder="e.g. #FF-48210"
                    className="h-10 px-3 rounded-lg bg-bg-secondary border border-cyan/25 text-text-primary placeholder:text-text-secondary/60 font-body text-body-sm focus:border-cyan focus:outline-none"
                  />
                </label>
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="font-label text-label-sm text-cyan">Rating</span>
                <div className="flex items-center gap-1.5">
                  {[1, 2, 3, 4, 5].map((value) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setRating(value)}
                      aria-label={`Rate ${value} star${value > 1 ? 's' : ''}`}
                      className="p-1.5 rounded-lg bg-bg-secondary border border-cyan/20 hover:border-warning cursor-pointer transition-colors"
                    >
                      <Star
                        className={
                          value <= rating
                            ? 'w-5 h-5 text-warning fill-current'
                            : 'w-5 h-5 text-text-secondary/40'
                        }
                        aria-hidden="true"
                      />
                    </button>
                  ))}
                  <span className="ml-2 font-mono text-mono-sm text-text-secondary">
                    {rating}/5
                  </span>
                </div>
              </div>

              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-sm text-cyan">Your Feedback *</span>
                <textarea
                  required
                  rows={3}
                  maxLength={600}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="Share how smooth the escrow handoff, bind change, and account verification went..."
                  className="p-3 rounded-lg bg-bg-secondary border border-cyan/25 text-text-primary placeholder:text-text-secondary/60 font-body text-body-md focus:border-cyan focus:outline-none resize-none"
                />
              </label>

              <div className="flex flex-col gap-2">
                <span className="font-label text-label-sm text-cyan">
                  Proof Screenshot (Optional · JPEG, PNG, WebP up to 8 MB)
                </span>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={handleFileChange}
                />

                {screenshotDataUrl ? (
                  <div className="relative rounded-xl overflow-hidden border border-cyan/35 bg-bg-secondary aspect-video">
                    <img
                      src={screenshotDataUrl}
                      alt="Selected proof preview"
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setScreenshotDataUrl(null);
                        setScreenshotName('');
                      }}
                      aria-label="Remove proof screenshot"
                      className="absolute top-2 right-2 w-8 h-8 rounded-lg bg-bg-main/85 text-text-primary hover:text-danger flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded bg-bg-main/80 text-text-primary font-mono text-[11px] max-w-[85%] truncate">
                      {screenshotName}
                    </span>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="py-4 px-4 rounded-xl border-2 border-dashed border-cyan/35 bg-bg-secondary/70 hover:border-cyan hover:bg-bg-secondary transition-colors flex flex-col items-center gap-1 cursor-pointer"
                  >
                    <ImagePlus className="w-5 h-5 text-cyan" aria-hidden="true" />
                    <span className="font-label text-label-sm text-text-primary">
                      Upload Payment / Delivery Screenshot
                    </span>
                  </button>
                )}
              </div>

              {formError && (
                <div className="rounded-lg bg-danger/15 border border-danger/45 px-3 py-2 text-dark-error font-body text-body-sm">
                  {formError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={closeModal}
                  disabled={submitting}
                  className="px-4 py-2.5 rounded-lg bg-bg-secondary border border-cyan/25 text-text-secondary hover:text-text-primary font-label text-label-md cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2.5 rounded-lg bg-cyan text-bg-main font-label text-label-md font-bold hover:brightness-110 transition-all inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                  <span>Submit Feedback</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Proof Lightbox Modal */}
      {lightboxUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lightboxTitle}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-bg-main/90 backdrop-blur-md"
          onClick={() => setLightboxUrl(null)}
        >
          <div
            className="relative max-w-4xl w-full rounded-2xl bg-card border border-cyan/40 overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 bg-bg-secondary border-b border-cyan/20 flex items-center justify-between gap-2">
              <span className="font-label text-label-md text-text-primary truncate">
                {lightboxTitle}
              </span>
              <button
                type="button"
                aria-label="Close proof preview"
                onClick={() => setLightboxUrl(null)}
                className="w-8 h-8 rounded-lg bg-card border border-cyan/25 text-text-secondary hover:text-cyan flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <img
              src={lightboxUrl}
              alt={lightboxTitle}
              className="w-full max-h-[80vh] object-contain bg-bg-main"
            />
          </div>
        </div>
      )}
    </section>
  );
}
