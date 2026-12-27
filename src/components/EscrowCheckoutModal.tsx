import { useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  CreditCard,
  Loader2,
  ShieldCheck,
  Smartphone,
  Wallet,
  X,
} from 'lucide-react';
import type { BuyerOrder, FreeFireAccount } from '../shared/types';
import type { SavedOrder } from './AccountDetail';

interface EscrowCheckoutModalProps {
  account: FreeFireAccount;
  existingOrder?: SavedOrder | null;
  onClose: () => void;
  onConfirmOrder: (order: SavedOrder, createdOrder?: BuyerOrder) => void;
}

const PAYMENT_METHODS = [
  { id: 'UPI Instant', label: 'UPI Instant', icon: Smartphone, note: '0% fee · Instant escrow lock' },
  { id: 'Card / NetBanking', label: 'Card / NetBanking', icon: CreditCard, note: 'Visa, Mastercard, RuPay' },
  { id: 'USDT (TRC20)', label: 'USDT (TRC20)', icon: Wallet, note: 'Automated confirmation' },
];

export function EscrowCheckoutModal({
  account,
  existingOrder,
  onClose,
  onConfirmOrder,
}: EscrowCheckoutModalProps) {
  const [paymentMethod, setPaymentMethod] = useState(
    existingOrder?.paymentMethod || PAYMENT_METHODS[0].id
  );
  const [buyerHandle, setBuyerHandle] = useState(existingOrder?.buyerContact || '');
  const [submitting, setSubmitting] = useState(false);
  const [validationError, setValidationError] = useState('');

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setValidationError('');
    setSubmitting(true);
    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          accountId: account.id,
          paymentMethod,
          buyerHandle: buyerHandle.trim() || undefined,
        }),
      });
      const data = (await res.json()) as { order?: BuyerOrder; error?: string };
      if (!res.ok || !data.order) {
        setValidationError(data.error || 'Could not create your escrow order. Please try again.');
        return;
      }

      const saved: SavedOrder = {
        orderRef: data.order.orderRef,
        paymentMethod: data.order.paymentMethod,
        buyerContact: buyerHandle.trim() || data.order.orderRef,
        timestamp: new Date(data.order.createdAt).toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        }),
      };
      onConfirmOrder(saved, data.order);
    } catch {
      setValidationError('Network error while creating your order. Please retry.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="escrow-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-lg rounded-2xl bg-card border border-cyan/40 p-6 flex flex-col gap-5 shadow-[0_24px_64px_rgba(0,0,0,0.65)]">
        <div className="flex items-start justify-between gap-4">
          <div className="flex flex-col gap-1">
            <span className="inline-flex items-center gap-1.5 text-success font-label text-label-sm">
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              7-Day Anti-Recall Escrow Protection
            </span>
            <h2 id="escrow-modal-title" className="font-headline text-headline-sm text-text-primary">
              {existingOrder ? 'Escrow Reservation Confirmed' : 'Reserve Account in Escrow'}
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close escrow checkout dialog"
            onClick={onClose}
            className="w-9 h-9 rounded-lg border border-cyan/25 bg-card-elevated text-text-primary flex items-center justify-center hover:border-cyan transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="rounded-xl bg-bg-secondary border border-cyan/20 p-4 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="font-title text-title-md text-text-primary truncate">{account.title}</p>
            <p className="font-mono text-mono-sm text-cyan tabular-nums">
              UID #{account.uid} · {account.server} · LVL {account.level}
            </p>
          </div>
          <span className="font-mono text-mono-lg text-text-primary tabular-nums shrink-0">
            ${account.price.toFixed(2)}
          </span>
        </div>

        {existingOrder ? (
          <div className="flex flex-col gap-4">
            <div className="rounded-xl bg-bg-secondary border border-whatsapp p-4 flex flex-col gap-1.5">
              <div className="flex items-center gap-1.5 text-whatsapp">
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                <span className="font-label text-label-md">
                  Order Reference {existingOrder.orderRef}
                </span>
              </div>
              <p className="font-body text-body-md text-text-secondary">
                Payment method:{' '}
                <span className="text-text-primary">{existingOrder.paymentMethod}</span>
              </p>
              <p className="font-body text-body-md text-text-secondary">
                Buyer contact:{' '}
                <span className="text-text-primary">{existingOrder.buyerContact}</span>
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-full py-3 rounded-xl bg-whatsapp text-on-whatsapp font-label text-label-lg hover:opacity-90 transition-opacity cursor-pointer"
            >
              Continue to WhatsApp Handoff
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">

            <fieldset className="flex flex-col gap-2">
              <legend className="font-label text-label-md text-text-secondary mb-1">
                Select Payment Method
              </legend>
              <div className="grid grid-cols-1 gap-2">
                {PAYMENT_METHODS.map((method) => {
                  const Icon = method.icon;
                  const active = paymentMethod === method.id;
                  return (
                    <button
                      key={method.id}
                      type="button"
                      onClick={() => setPaymentMethod(method.id)}
                      className={
                        active
                          ? 'w-full flex items-center justify-between gap-3 p-3 rounded-xl border border-cyan bg-card-elevated text-left cursor-pointer shadow-[0_0_14px_rgba(0,200,255,0.16)]'
                          : 'w-full flex items-center justify-between gap-3 p-3 rounded-xl border border-cyan/20 bg-bg-secondary text-left hover:border-cyan/50 cursor-pointer'
                      }
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon className="w-4 h-4 text-cyan" aria-hidden="true" />
                        <span className="font-label text-label-md text-text-primary">
                          {method.label}
                        </span>
                      </span>
                      <span className="font-body text-body-sm text-text-secondary">
                        {method.note}
                      </span>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-md text-text-secondary">
                Gaming Handle / Name (Optional)
              </span>
              <input
                type="text"
                value={buyerHandle}
                onChange={(e) => {
                  setBuyerHandle(e.target.value);
                  if (validationError) setValidationError('');
                }}
                placeholder="e.g. @YourFFName"
                className="w-full px-3.5 py-2.5 rounded-lg bg-bg-secondary border border-cyan/25 text-text-primary placeholder:text-text-secondary/70 font-body text-body-md focus:border-cyan focus:ring-1 focus:ring-cyan focus:outline-none"
              />
            </label>

            {validationError && (
              <span className="font-body text-body-sm text-dark-error">{validationError}</span>
            )}

            <p className="font-body text-body-sm text-text-secondary">
              Your reservation creates a unique Order Reference for direct WhatsApp escrow handoff.
            </p>

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="flex-1 py-3 rounded-xl border border-cyan/25 bg-card-elevated text-text-primary font-label text-label-lg hover:border-cyan transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="flex-[1.5] btn-winter-3d py-3 rounded-xl font-label text-label-lg font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                <span>Confirm &amp; Open Handoff</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
