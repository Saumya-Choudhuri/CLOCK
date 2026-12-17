"use client";

import React, { useState } from "react";
import { useAuth } from "@/app/context/AuthContext";
import {
  startRazorpayCheckout,
  verifyRazorpayPayment,
  type RazorpayOrderData,
} from "@/app/utils/razorpayCheckout";
import { PaymentModal } from "@/app/components/PaymentModal";

interface LoginSignupModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const getErrorMessage = (error: unknown, fallback: string) =>
  error instanceof Error ? error.message : fallback;

export function LoginSignupModal({ isOpen, onClose }: LoginSignupModalProps) {
  const { signInWithGoogle, activateMonthlyPremium } = useAuth();
  const [withCalendar, setWithCalendar] = useState(true);
  const [loading, setLoading] = useState(false);
  const [premiumLoading, setPremiumLoading] = useState(false);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [razorpayOrder, setRazorpayOrder] = useState<RazorpayOrderData | null>(
    null
  );
  const [error, setError] = useState("");

  if (!isOpen) return null;

  const handleGoogleSignIn = async () => {
    setLoading(true);
    setError("");
    try {
      await signInWithGoogle({ withCalendar });
      onClose();
    } catch (err: unknown) {
      setError(getErrorMessage(err, "Google sign-in failed."));
    } finally {
      setLoading(false);
    }
  };

  const handleMonthlyPremium = async () => {
    setPremiumLoading(true);
    setError("");
    try {
      const signedInUser = await signInWithGoogle({ withCalendar });
      const orderData = await startRazorpayCheckout({
        uid: signedInUser.uid,
        email: signedInUser.email || undefined,
      });
      setRazorpayOrder(orderData);
      setShowPaymentModal(true);
    } catch (err: unknown) {
      setError(getErrorMessage(err, "Unable to start Razorpay checkout."));
    } finally {
      setPremiumLoading(false);
    }
  };

  const handlePaymentSuccess = async (
    paymentId: string,
    orderId: string,
    signature: string
  ) => {
    await verifyRazorpayPayment({ paymentId, orderId, signature });
    await activateMonthlyPremium();
    setShowPaymentModal(false);
    setRazorpayOrder(null);
    onClose();
  };

  return (
    <>
      <div
        className="apple-sheet-wrap fixed inset-0 z-[65] flex items-end sm:items-center justify-center p-0 sm:p-6"
        role="dialog"
        aria-modal="true"
        aria-labelledby="login-modal-title"
      >
        <div
          className="apple-sheet-backdrop absolute inset-0"
          onClick={() => {
            if (!loading && !premiumLoading) onClose();
          }}
        />
        <div
          className="apple-sheet-card relative w-full sm:max-w-[404px] rounded-t-[26px] sm:rounded-[24px] p-6 sm:p-7 space-y-5"
          style={{
            background: "var(--apple-bg-elevated, #ffffff)",
            color: "var(--apple-ink, #1d1d1f)",
            boxShadow:
              "0 24px 60px rgba(0, 0, 0, 0.22), 0 0 0 0.5px rgba(0, 0, 0, 0.08)",
          }}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div
                className="h-10 w-10 rounded-[12px] flex items-center justify-center shrink-0"
                style={{
                  background: "var(--apple-bg-fill, rgba(118,118,128,0.10))",
                }}
              >
                <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M21.6 12.23c0-.72-.06-1.4-.19-2.05H12v3.88h5.38a4.6 4.6 0 0 1-2 3.02v2.5h3.23c1.89-1.74 2.99-4.3 2.99-7.35Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 22c2.7 0 4.96-.9 6.62-2.42l-3.23-2.5c-.9.6-2.04.96-3.39.96-2.6 0-4.81-1.76-5.6-4.12H3.06v2.58A9.99 9.99 0 0 0 12 22Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M6.4 13.92a5.98 5.98 0 0 1 0-3.84V7.5H3.06a9.99 9.99 0 0 0 0 9l3.34-2.58Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.96c1.47 0 2.79.5 3.83 1.5l2.87-2.87C16.96 2.98 14.7 2 12 2A9.99 9.99 0 0 0 3.06 7.5l3.34 2.58c.79-2.36 3-4.12 5.6-4.12Z"
                  />
                </svg>
              </div>
              <div>
                <h2
                  id="login-modal-title"
                  className="text-[19px] font-semibold tracking-[-0.02em]"
                >
                  Sign in with Google
                </h2>
                <p
                  className="text-[13px]"
                  style={{ color: "var(--apple-ink-secondary, #6e6e73)" }}
                >
                  Sync tasks, focus history &amp; calendar alerts
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="p-1.5 rounded-full hover:opacity-70 cursor-pointer"
              style={{ color: "var(--apple-ink-tertiary, #86868b)" }}
            >
              <svg
                viewBox="0 0 16 16"
                className="h-4 w-4"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
              >
                <path d="M4 4l8 8M12 4l-8 8" strokeLinecap="round" />
              </svg>
            </button>
          </div>

          <div
            className="rounded-2xl p-3.5 flex items-center justify-between gap-3"
            style={{
              background: "var(--apple-bg-fill, rgba(118,118,128,0.10))",
            }}
          >
            <div className="space-y-0.5">
              <p className="text-[13px] font-medium">
                Sync reminders to Google Calendar
              </p>
              <p
                className="text-[12px]"
                style={{ color: "var(--apple-ink-secondary, #6e6e73)" }}
              >
                Auto-add scheduled tasks &amp; 10-min alerts
              </p>
            </div>
            <button
              type="button"
              data-on={String(withCalendar)}
              onClick={() => setWithCalendar((prev) => !prev)}
              aria-label="Toggle Google Calendar permission"
              className="ios-switch shrink-0"
              style={{
                background: withCalendar
                  ? "var(--apple-green, #34c759)"
                  : "rgba(118,118,128,0.24)",
              }}
            />
          </div>

          {error && (
            <div
              className="rounded-xl px-3.5 py-2.5 text-[12px] leading-relaxed"
              style={{
                background: "rgba(255, 59, 48, 0.10)",
                color: "var(--apple-red, #ff3b30)",
              }}
            >
              {error}
            </div>
          )}

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={loading || premiumLoading}
              className="press w-full py-2.5 px-4 rounded-[12px] text-[15px] font-semibold text-white cursor-pointer transition-opacity hover:opacity-90 disabled:opacity-50"
              style={{ background: "var(--apple-blue, #0071e3)" }}
            >
              {loading ? "Signing in…" : "Continue with Google"}
            </button>

            <button
              type="button"
              onClick={handleMonthlyPremium}
              disabled={loading || premiumLoading}
              className="w-full py-2.5 px-4 rounded-[12px] text-[13px] font-medium cursor-pointer transition-opacity hover:opacity-80 disabled:opacity-50"
              style={{
                background: "var(--apple-bg-fill, rgba(118,118,128,0.10))",
                color: "var(--apple-ink, #1d1d1f)",
              }}
            >
              {premiumLoading
                ? "Preparing checkout…"
                : "Sign in & Upgrade to Monthly Pro (₹299)"}
            </button>
          </div>

          <p
            className="text-[12px] text-center"
            style={{ color: "var(--apple-ink-tertiary, #86868b)" }}
          >
            Includes 7-day free trial · Cancel or pause sync anytime
          </p>
        </div>
      </div>

      <PaymentModal
        isOpen={showPaymentModal}
        onClose={() => {
          setShowPaymentModal(false);
          setRazorpayOrder(null);
        }}
        onPaymentSuccess={handlePaymentSuccess}
        loading={premiumLoading}
        error={error}
        orderId={razorpayOrder?.orderId}
        keyId={razorpayOrder?.keyId}
        userEmail={razorpayOrder?.userEmail}
        userName={razorpayOrder?.userName}
      />
    </>
  );
}
