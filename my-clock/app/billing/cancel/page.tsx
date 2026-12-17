"use client";

import Link from "next/link";

export default function BillingCancelPage() {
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
          Checkout Canceled
        </h1>
        <p
          className="text-[14px] leading-relaxed"
          style={{ color: "var(--apple-ink-secondary, #6e6e73)" }}
        >
          Your Razorpay checkout was canceled and no charge was made. You can try again anytime.
        </p>
        <div className="pt-2">
          <Link
            href="/"
            className="inline-flex items-center justify-center px-6 py-2.5 rounded-full text-[14px] font-semibold text-white transition-opacity hover:opacity-90"
            style={{ background: "var(--apple-blue, #0071e3)" }}
          >
            Return to Zoned
          </Link>
        </div>
      </div>
    </main>
  );
}
