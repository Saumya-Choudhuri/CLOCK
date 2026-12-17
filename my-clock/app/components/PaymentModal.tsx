"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { loadRazorpayScript } from "@/app/utils/razorpayCheckout";

interface PaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  onPaymentSuccess: (
    paymentId: string,
    orderId: string,
    signature: string
  ) => Promise<void>;
  loading?: boolean;
  error?: string;
  orderId?: string;
  keyId?: string;
  userEmail?: string;
  userName?: string;
}

type RazorpayHandlerResponse = {
  razorpay_payment_id: string;
  razorpay_order_id?: string;
  razorpay_signature?: string;
};

export function PaymentModal({
  isOpen,
  onClose,
  onPaymentSuccess,
  loading = false,
  error,
  orderId,
  keyId,
  userEmail,
  userName,
}: PaymentModalProps) {
  const [processing, setProcessing] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    if (!isOpen) return;
    setLocalError(null);
    loadRazorpayScript().catch(() => {
      // Handled when user clicks Pay
    });
  }, [isOpen]);

  const handlePaymentClick = async () => {
    if (!orderId || !keyId) {
      return;
    }

    setProcessing(true);
    setLocalError(null);

    if (!window.Razorpay) {
      const loaded = await loadRazorpayScript();
      if (!loaded || !window.Razorpay) {
        setLocalError(
          "Unable to load the Razorpay checkout portal. If you have an ad-blocker enabled (uBlock Origin, Brave Shields), please allow checkout.razorpay.com and try again."
        );
        setProcessing(false);
        return;
      }
    }

    const options = {
      key: keyId,
      order_id: orderId,
      amount: 29900,
      currency: "INR",
      name: "Zoned",
      description: "Monthly Pro — INR 299 for 30 days",
      image: "/zoned-logo.svg",
      prefill: {
        email: userEmail || "",
        contact: "",
        name: userName || "User",
      },
      handler: async (response: RazorpayHandlerResponse) => {
        try {
          if (!response.razorpay_payment_id || !response.razorpay_signature) {
            setLocalError("Incomplete payment response received from Razorpay.");
            return;
          }
          await onPaymentSuccess(
            response.razorpay_payment_id,
            response.razorpay_order_id || orderId,
            response.razorpay_signature
          );
        } catch (err: unknown) {
          setLocalError(
            err instanceof Error ? err.message : "Payment verification failed."
          );
        } finally {
          setProcessing(false);
        }
      },
      modal: {
        ondismiss: () => {
          setProcessing(false);
        },
      },
    };

    try {
      const RazorpayCtor = window.Razorpay;
      if (!RazorpayCtor) {
        throw new Error("Razorpay checkout is unavailable.");
      }
      const razorpay = new RazorpayCtor(options);
      razorpay.open();
    } catch (err: unknown) {
      setLocalError(
        err instanceof Error
          ? err.message
          : "Failed to initialize Razorpay checkout."
      );
      setProcessing(false);
    }
  };

  if (!isOpen || !mounted) return null;

  const activeError = error || localError;

  return createPortal(
    <div
      className="apple-sheet-wrap fixed inset-0 z-[70] flex items-end sm:items-center justify-center p-0 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="payment-modal-title"
    >
      <div
        className="apple-sheet-backdrop absolute inset-0"
        onClick={() => {
          if (!loading && !processing) onClose();
        }}
      />
      <div
        className="apple-sheet-card relative w-full sm:max-w-[408px] rounded-t-[26px] sm:rounded-[24px] p-6 sm:p-7 space-y-5"
        style={{
          background: "var(--apple-bg-elevated, #ffffff)",
          color: "var(--apple-ink, #1d1d1f)",
          boxShadow: "0 24px 60px rgba(0, 0, 0, 0.22), 0 0 0 0.5px rgba(0,0,0,0.08)",
        }}
      >
        <div className="space-y-1">
          <p
            className="text-[12px] font-semibold uppercase tracking-[0.06em]"
            style={{ color: "var(--apple-blue, #0071e3)" }}
          >
            Zoned Pro
          </p>
          <h2
            id="payment-modal-title"
            className="text-[22px] font-semibold tracking-[-0.025em]"
          >
            Upgrade to Monthly Pro
          </h2>
          <p
            className="text-[13px] leading-relaxed"
            style={{ color: "var(--apple-ink-secondary, #6e6e73)" }}
          >
            Unlock unlimited daily tasks, Google Calendar sync, and full focus history for 30 days.
          </p>
        </div>

        <div
          className="rounded-2xl p-4 flex items-baseline justify-between"
          style={{ background: "var(--apple-bg-fill, rgba(118,118,128,0.10))" }}
        >
          <div>
            <span className="text-[28px] font-semibold tracking-[-0.03em] tabular-nums">
              ₹299
            </span>
            <span
              className="text-[13px] ml-1.5"
              style={{ color: "var(--apple-ink-secondary, #6e6e73)" }}
            >
              / 30 days
            </span>
          </div>
          <span
            className="text-[12px] font-medium"
            style={{ color: "var(--apple-ink-secondary, #6e6e73)" }}
          >
            One-time · No auto-debit
          </span>
        </div>

        <ul
          className="text-[13px] space-y-2"
          style={{ color: "var(--apple-ink-secondary, #6e6e73)" }}
        >
          <li className="flex items-center gap-2.5">
            <span style={{ color: "var(--apple-blue, #0071e3)" }}>✓</span>
            <span>Unlimited scheduled time blocks &amp; notes</span>
          </li>
          <li className="flex items-center gap-2.5">
            <span style={{ color: "var(--apple-blue, #0071e3)" }}>✓</span>
            <span>Direct Google Calendar &amp; 10-minute alert sync</span>
          </li>
          <li className="flex items-center gap-2.5">
            <span style={{ color: "var(--apple-blue, #0071e3)" }}>✓</span>
            <span>Full Insights history with PDF &amp; Word export</span>
          </li>
        </ul>

        {activeError && (
          <div
            className="rounded-xl px-3.5 py-2.5 text-[12px] leading-relaxed break-words"
            style={{
              background: "rgba(255, 59, 48, 0.10)",
              color: "var(--apple-red, #ff3b30)",
            }}
          >
            {activeError}
          </div>
        )}

        <div className="flex items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={onClose}
            disabled={loading || processing}
            className="flex-1 py-2.5 rounded-[12px] text-[14px] font-medium cursor-pointer transition-opacity hover:opacity-75 disabled:opacity-50"
            style={{
              background: "var(--apple-bg-fill, rgba(118,118,128,0.10))",
              color: "var(--apple-ink, #1d1d1f)",
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handlePaymentClick}
            disabled={loading || processing || !orderId}
            className="press flex-1 py-2.5 rounded-[12px] text-[14px] font-semibold text-white cursor-pointer transition-opacity hover:opacity-90 disabled:opacity-50"
            style={{ background: "var(--apple-blue, #0071e3)" }}
          >
            {loading
              ? "Preparing…"
              : processing
                ? "Verifying…"
                : "Pay ₹299"}
          </button>
        </div>

        <p
          className="text-[11px] text-center"
          style={{ color: "var(--apple-ink-tertiary, #86868b)" }}
        >
          Encrypted HMAC-SHA256 verified checkout powered by Razorpay
        </p>
      </div>
    </div>,
    document.body
  );
}
