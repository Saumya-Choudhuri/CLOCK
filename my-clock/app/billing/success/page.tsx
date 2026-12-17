"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { useAuth } from "@/app/context/AuthContext";
import { verifyRazorpayPayment } from "@/app/utils/razorpayCheckout";

type VerificationStatus = "loading" | "success" | "error";

const getErrorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "Payment verification failed.";

function BillingSuccessContent() {
  const searchParams = useSearchParams();
  const paymentId =
    searchParams.get("razorpay_payment_id") || searchParams.get("payment_id");
  const orderId =
    searchParams.get("razorpay_order_id") || searchParams.get("order_id");
  const signature =
    searchParams.get("razorpay_signature") || searchParams.get("signature");
  const { user, loading, activateMonthlyPremium } = useAuth();
  const [status, setStatus] = useState<VerificationStatus>("loading");
  const [message, setMessage] = useState("Verifying your payment…");
  const appliedRef = useRef(false);

  useEffect(() => {
    if (appliedRef.current) return;

    if (!paymentId || !orderId || !signature) {
      setStatus("error");
      setMessage("Missing payment verification parameters. Please contact support.");
      return;
    }

    if (loading) return;

    if (!user) {
      setStatus("error");
      setMessage("Please sign in to apply Monthly Pro to your account.");
      return;
    }

    const runVerify = async () => {
      appliedRef.current = true;
      try {
        await verifyRazorpayPayment({ paymentId, orderId, signature });
        await activateMonthlyPremium();
        setStatus("success");
        setMessage("Payment verified. Monthly Pro is now active on your account.");
      } catch (error: unknown) {
        setStatus("error");
        setMessage(getErrorMessage(error));
      }
    };

    runVerify();
  }, [paymentId, orderId, signature, loading, user, activateMonthlyPremium]);

  return (
    <main
      className="apple-app min-h-screen flex items-center justify-center px-6 py-16"
      style={{ background: "var(--apple-bg, #f5f5f7)", color: "var(--apple-ink, #1d1d1f)" }}
    >
      <div
        className="w-full max-w-md rounded-[24px] p-8 text-center space-y-4"
        style={{
          background: "var(--apple-bg-elevated, #ffffff)",
          boxShadow: "0 18px 44px rgba(0, 0, 0, 0.08), 0 0 0 0.5px rgba(0, 0, 0, 0.08)",
        }}
      >
        <h1 className="text-[24px] font-semibold tracking-[-0.025em]">
          Payment Status
        </h1>
        <p
          className="text-[14px] leading-relaxed"
          style={{ color: "var(--apple-ink-secondary, #6e6e73)" }}
        >
          {message}
        </p>

        <div className="pt-2">
          <Link
            href="/"
            className="inline-flex items-center justify-center px-6 py-2.5 rounded-full text-[14px] font-semibold text-white transition-opacity hover:opacity-90"
            style={{ background: "var(--apple-blue, #0071e3)" }}
          >
            {status === "success" ? "Open Zoned" : "Return to Zoned"}
          </Link>
        </div>
      </div>
    </main>
  );
}

export default function BillingSuccessPage() {
  return (
    <Suspense
      fallback={
        <main
          className="apple-app min-h-screen flex items-center justify-center px-6 py-16"
          style={{ background: "#f5f5f7", color: "#1d1d1f" }}
        >
          <div className="w-full max-w-md rounded-[24px] bg-white p-8 text-center space-y-3 shadow-sm">
            <h1 className="text-[24px] font-semibold tracking-[-0.025em]">
              Payment Status
            </h1>
            <p className="text-[14px] text-[#6e6e73]">Loading payment details…</p>
          </div>
        </main>
      }
    >
      <BillingSuccessContent />
    </Suspense>
  );
}
