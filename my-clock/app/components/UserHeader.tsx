"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/app/context/AuthContext";
import { useAuthModal } from "@/app/context/AuthModalContext";
import { PaymentModal } from "@/app/components/PaymentModal";
import {
  startRazorpayCheckout,
  verifyRazorpayPayment,
  type RazorpayOrderData,
} from "@/app/utils/razorpayCheckout";

const getErrorMessage = (error: unknown, fallback: string) =>
  error instanceof Error ? error.message : fallback;

interface UserHeaderProps {
  showBackToLanding?: boolean;
}

export function UserHeader({ showBackToLanding = true }: UserHeaderProps) {
  const {
    user,
    userData,
    signOutUser,
    activateMonthlyPremium,
    isGoogleCalendarConnected,
    connectGoogleCalendar,
    disconnectGoogleCalendar,
  } = useAuth();
  const { openLogin } = useAuthModal();
  const [showDropdown, setShowDropdown] = useState(false);
  const [upgradeLoading, setUpgradeLoading] = useState(false);
  const [upgradeError, setUpgradeError] = useState("");
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [razorpayOrder, setRazorpayOrder] = useState<RazorpayOrderData | null>(
    null
  );
  const dropdownRef = useRef<HTMLDivElement | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const TRIAL_DAYS = 7;

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!showDropdown) return;

    const handleOutsideClick = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null;
      if (!dropdownRef.current || !target) return;
      if (!dropdownRef.current.contains(target)) {
        setShowDropdown(false);
      }
    };

    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("touchstart", handleOutsideClick);

    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("touchstart", handleOutsideClick);
    };
  }, [showDropdown]);

  const handleSignOut = async () => {
    await signOutUser();
    setShowDropdown(false);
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
    setShowDropdown(false);
  };

  const handleOpenPaymentModal = async () => {
    if (!user) return;
    setUpgradeError("");
    setUpgradeLoading(true);
    try {
      const orderData = await startRazorpayCheckout({
        uid: user.uid,
        email: user.email || undefined,
        username: userData?.username || undefined,
      });
      setRazorpayOrder(orderData);
      setShowPaymentModal(true);
    } catch (error: unknown) {
      setUpgradeError(getErrorMessage(error, "Unable to start checkout."));
    } finally {
      setUpgradeLoading(false);
    }
  };

  const daysSinceSignup = userData && now > 0
    ? Math.floor((now - userData.signupDate) / (1000 * 60 * 60 * 24))
    : 0;
  const trialDaysLeft = Math.max(0, TRIAL_DAYS - daysSinceSignup);
  const premiumUntil = userData?.premiumUntil ?? 0;
  const isPremiumActive = Boolean(userData?.isPremium && premiumUntil > now);
  const premiumDaysLeft = isPremiumActive
    ? Math.max(0, Math.ceil((premiumUntil - now) / (1000 * 60 * 60 * 24)))
    : 0;

  const displayName =
    userData?.username ||
    user?.displayName?.split(" ")[0] ||
    user?.email?.split("@")[0] ||
    "Account";

  return (
    <>
      <div className="flex items-center gap-3">
        {showBackToLanding && (
          <Link
            href="/landing"
            className="text-[13px] font-medium transition-opacity hover:opacity-70"
            style={{ color: "var(--apple-ink-secondary, #6e6e73)" }}
          >
            Overview
          </Link>
        )}

        {!user ? (
          <button
            type="button"
            onClick={openLogin}
            className="text-[13px] font-medium cursor-pointer transition-opacity hover:opacity-75"
            style={{ color: "var(--apple-blue, #0071e3)" }}
          >
            Sign In
          </button>
        ) : (
          <div className="relative" ref={dropdownRef}>
            <button
              type="button"
              onClick={() => setShowDropdown((prev) => !prev)}
              className="inline-flex items-center gap-1.5 text-[13px] font-medium cursor-pointer transition-opacity hover:opacity-75"
              style={{ color: "var(--apple-blue, #0071e3)" }}
            >
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{
                  background: isGoogleCalendarConnected
                    ? "var(--apple-green, #34c759)"
                    : "var(--apple-ink-tertiary, #86868b)",
                }}
              />
              <span>{displayName}</span>
            </button>

            {showDropdown && (
              <div
                className="popover-enter absolute right-0 top-9 w-[276px] rounded-2xl glass-surface p-4 space-y-3 z-50"
                style={{
                  boxShadow: "var(--apple-popover-shadow)",
                  color: "var(--apple-ink)",
                }}
              >
                <div className="space-y-0.5">
                  <p className="text-[13px] font-semibold truncate">
                    {user.displayName || displayName}
                  </p>
                  {user.email && (
                    <p
                      className="text-[12px] truncate"
                      style={{ color: "var(--apple-ink-secondary)" }}
                    >
                      {user.email}
                    </p>
                  )}
                </div>

                <div
                  className="h-px"
                  style={{ background: "var(--apple-hairline)" }}
                />

                <div className="flex items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <p className="text-[13px] font-medium">Google Calendar</p>
                    <p
                      className="text-[11px]"
                      style={{ color: "var(--apple-ink-secondary)" }}
                    >
                      {isGoogleCalendarConnected
                        ? "Connected · Auto-syncing"
                        : "Connect for 10m alerts"}
                    </p>
                  </div>
                  <button
                    type="button"
                    data-on={String(isGoogleCalendarConnected)}
                    onClick={async () => {
                      if (isGoogleCalendarConnected) {
                        disconnectGoogleCalendar();
                      } else {
                        try {
                          await connectGoogleCalendar();
                        } catch {
                          // Handled in UI if dismissed
                        }
                      }
                    }}
                    aria-label="Toggle Google Calendar sync"
                    className="ios-switch shrink-0"
                    style={{
                      background: isGoogleCalendarConnected
                        ? "var(--apple-green)"
                        : "var(--apple-bg-fill)",
                    }}
                  />
                </div>

                <div
                  className="h-px"
                  style={{ background: "var(--apple-hairline)" }}
                />

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[12px]">
                    <span style={{ color: "var(--apple-ink-secondary)" }}>
                      {isPremiumActive ? "Zoned Pro" : "Free Trial"}
                    </span>
                    <span className="font-medium tabular-nums">
                      {isPremiumActive
                        ? `${premiumDaysLeft}d remaining`
                        : trialDaysLeft > 0
                          ? `${trialDaysLeft}d remaining`
                          : "Trial ended"}
                    </span>
                  </div>

                  {!isPremiumActive && (
                    <button
                      type="button"
                      onClick={handleOpenPaymentModal}
                      disabled={upgradeLoading}
                      className="press w-full py-2 rounded-full text-[12px] font-semibold text-white cursor-pointer transition-opacity hover:opacity-90 disabled:opacity-50"
                      style={{ background: "var(--apple-blue)" }}
                    >
                      {upgradeLoading ? "Preparing…" : "Upgrade to Pro · ₹299"}
                    </button>
                  )}

                  {upgradeError && (
                    <p
                      className="text-[11px]"
                      style={{ color: "var(--apple-red)" }}
                    >
                      {upgradeError}
                    </p>
                  )}
                </div>

                <div
                  className="h-px"
                  style={{ background: "var(--apple-hairline)" }}
                />

                <button
                  type="button"
                  onClick={handleSignOut}
                  className="text-[12px] font-medium cursor-pointer hover:opacity-75"
                  style={{ color: "var(--apple-red)" }}
                >
                  Sign Out
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      <PaymentModal
        isOpen={showPaymentModal}
        onClose={() => {
          setShowPaymentModal(false);
          setRazorpayOrder(null);
        }}
        onPaymentSuccess={handlePaymentSuccess}
        loading={upgradeLoading}
        error={upgradeError}
        orderId={razorpayOrder?.orderId}
        keyId={razorpayOrder?.keyId}
        userEmail={razorpayOrder?.userEmail}
        userName={razorpayOrder?.userName}
      />
    </>
  );
}
