"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { ZonedLogo } from "./ZonedLogo";

export type ActiveWorkspaceTab = "focus" | "schedule" | "insights";

interface TourStep {
  selector: string;
  title: string;
  body: string;
}

const TOUR_DEFINITIONS: Record<
  ActiveWorkspaceTab,
  { label: string; steps: TourStep[] }
> = {
  schedule: {
    label: "Schedule",
    steps: [
      {
        selector: "#ios-day-strip",
        title: "Pick a day",
        body: "Tap any date in the 7-day strip to see what is planned. A small dot marks days with pending tasks.",
      },
      {
        selector: "#btn-new-task",
        title: "Plan a time block",
        body: "Add a task with a start time and duration. Zoned alerts you 10 minutes before it begins.",
      },
      {
        selector: "#timetable-card",
        title: "Your timetable",
        body: "Tick the circle when a task is done, or press Start to jump straight into a focus timer.",
      },
      {
        selector: "#btn-gcal-status",
        title: "Sync to Google Calendar",
        body: "Connect your Google sign-in once so scheduled reminders are added straight to your Google Calendar.",
      },
      {
        selector: "#btn-test-alert",
        title: "See a reminder",
        body: "Preview how a 10-minute reminder banner and chime will appear before your task starts.",
      },
    ],
  },
  focus: {
    label: "Focus",
    steps: [
      {
        selector: "#focus-mode-seg",
        title: "Clock or Timer",
        body: "Switch between a calm full-screen clock and a non-destructive focus timer for your active task.",
      },
      {
        selector: "#focus-hero-digits",
        title: "Calm, readable time",
        body: "Clean SF numerals. Customize light/dark mode, 12/24-hour format, or font style from the settings icon.",
      },
      {
        selector: "#btn-zen-mode",
        title: "Zen mode",
        body: "Fades away all interface chrome so only time remains. Move your cursor to wake controls, or press Esc.",
      },
      {
        selector: "#focus-up-next",
        title: "Up next",
        body: "Your next scheduled block always stays visible here so you never lose track of your day.",
      },
    ],
  },
  insights: {
    label: "Insights",
    steps: [
      {
        selector: "#insights-period-seg",
        title: "Choose a range",
        body: "Review your focus hours across the last 7 days, 30 days, or all time.",
      },
      {
        selector: "#ins-chart-card",
        title: "Focus trend",
        body: "Each bar represents focused minutes recorded from your sessions. The highlighted bar is the current period.",
      },
      {
        selector: "#ins-breakdown-section",
        title: "Where time went",
        body: "Tasks ranked by focused time, with one-click PDF or Word report export whenever you need a summary.",
      },
    ],
  },
};

export const WELCOME_SEEN_KEY = "zoned_welcome_seen_v1";

interface WelcomeSheetProps {
  isOpen: boolean;
  onContinueWithTour: () => void;
  onSkip: () => void;
}

export function WelcomeSheet({
  isOpen,
  onContinueWithTour,
  onSkip,
}: WelcomeSheetProps) {
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onSkip();
      if (e.key === "Enter") onContinueWithTour();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [isOpen, onContinueWithTour, onSkip]);

  if (!isOpen) return null;

  return (
    <div
      id="welcome-sheet"
      className="apple-sheet-wrap fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-0 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-title"
    >
      <div className="apple-sheet-backdrop absolute inset-0" onClick={onSkip} />
      <div
        className="apple-sheet-card safe-bottom-sheet relative w-full sm:max-w-[420px] max-h-[88dvh] overflow-y-auto rounded-t-[28px] sm:rounded-[28px] px-6 sm:px-8 pt-4 sm:pt-10 pb-6 sm:pb-8 text-center"
        style={{
          background: "var(--apple-bg-elevated)",
          boxShadow: "var(--apple-popover-shadow)",
          color: "var(--apple-ink)",
        }}
      >
        <div
          aria-hidden="true"
          className="sm:hidden w-9 h-1 rounded-full mx-auto mb-4"
          style={{ background: "var(--apple-hairline-strong)" }}
        />

        <div
          className="welcome-stagger mx-auto h-13 w-13 sm:h-14 sm:w-14 rounded-[15px] flex items-center justify-center mb-4 sm:mb-5 text-white"
          style={{
            background: "linear-gradient(180deg, #1987ff 0%, #0066d6 100%)",
            boxShadow: "0 8px 20px rgba(0, 113, 227, 0.24)",
            animationDelay: "0.08s",
          }}
        >
          <ZonedLogo size={30} monochrome />
        </div>

        <h2
          id="welcome-title"
          className="welcome-stagger text-[25px] sm:text-[28px] font-semibold tracking-[-0.03em] leading-tight"
          style={{ animationDelay: "0.14s" }}
        >
          Welcome to Zoned
        </h2>
        <p
          className="welcome-stagger mt-1.5 sm:mt-2 text-[14px] sm:text-[15px]"
          style={{
            color: "var(--apple-ink-secondary)",
            animationDelay: "0.20s",
          }}
        >
          Three simple things, all in one calm place.
        </p>

        <div className="mt-6 sm:mt-8 space-y-5 sm:space-y-6 text-left">
          <div
            className="welcome-stagger flex gap-3.5 sm:gap-4"
            style={{ animationDelay: "0.28s" }}
          >
            <svg
              viewBox="0 0 24 24"
              className="h-6 w-6 sm:h-7 sm:w-7 shrink-0 mt-0.5"
              fill="none"
              stroke="var(--apple-blue)"
              strokeWidth="1.6"
              aria-hidden="true"
            >
              <rect x="3.5" y="5" width="17" height="15" rx="3" />
              <path d="M3.5 10h17M8 3v4M16 3v4" strokeLinecap="round" />
            </svg>
            <div>
              <p className="text-[15px] font-semibold">Schedule your day</p>
              <p
                className="text-[13.5px] sm:text-[14px] leading-snug"
                style={{ color: "var(--apple-ink-secondary)" }}
              >
                Pick a day and add clean time blocks for your tasks.
              </p>
            </div>
          </div>

          <div
            className="welcome-stagger flex gap-3.5 sm:gap-4"
            style={{ animationDelay: "0.36s" }}
          >
            <svg
              viewBox="0 0 24 24"
              className="h-6 w-6 sm:h-7 sm:w-7 shrink-0 mt-0.5"
              fill="none"
              stroke="var(--apple-blue)"
              strokeWidth="1.6"
              aria-hidden="true"
            >
              <path
                d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15L6 16Z"
                strokeLinejoin="round"
              />
              <path d="M10 20.5a2 2 0 0 0 4 0" strokeLinecap="round" />
            </svg>
            <div>
              <p className="text-[15px] font-semibold">Get gentle reminders</p>
              <p
                className="text-[13.5px] sm:text-[14px] leading-snug"
                style={{ color: "var(--apple-ink-secondary)" }}
              >
                A quiet alert 10 minutes before each task—synced straight to your Google Calendar.
              </p>
            </div>
          </div>

          <div
            className="welcome-stagger flex gap-3.5 sm:gap-4"
            style={{ animationDelay: "0.44s" }}
          >
            <svg
              viewBox="0 0 24 24"
              className="h-6 w-6 sm:h-7 sm:w-7 shrink-0 mt-0.5"
              fill="none"
              stroke="var(--apple-blue)"
              strokeWidth="1.6"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="8.5" />
              <circle cx="12" cy="12" r="4" />
              <circle cx="12" cy="12" r="0.8" fill="var(--apple-blue)" />
            </svg>
            <div>
              <p className="text-[15px] font-semibold">Focus without noise</p>
              <p
                className="text-[13.5px] sm:text-[14px] leading-snug"
                style={{ color: "var(--apple-ink-secondary)" }}
              >
                A calm clock and timer, with Zen mode whenever you need deep focus.
              </p>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onContinueWithTour}
          className="welcome-stagger press mt-7 sm:mt-9 w-full py-3 rounded-[12px] text-[16px] font-semibold text-white cursor-pointer"
          style={{
            background: "var(--apple-blue)",
            animationDelay: "0.52s",
          }}
        >
          Take a Quick Tour
        </button>
        <button
          type="button"
          onClick={onSkip}
          className="welcome-stagger mt-3 py-1 text-[14px] cursor-pointer hover:opacity-70 transition-opacity"
          style={{
            color: "var(--apple-blue)",
            animationDelay: "0.56s",
          }}
        >
          Skip for now
        </button>
      </div>
    </div>
  );
}

interface SectionTourProps {
  activeTab: ActiveWorkspaceTab | null;
  onClose: (completed: boolean) => void;
}

export function SectionTour({ activeTab, onClose }: SectionTourProps) {
  const [stepIdx, setStepIdx] = useState(0);
  const [spotRect, setSpotRect] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
    visible: boolean;
  }>({ left: 0, top: 0, width: 0, height: 0, visible: false });
  const [cardPos, setCardPos] = useState<{ left: number; top: number }>({
    left: 16,
    top: 84,
  });
  const cardRef = useRef<HTMLDivElement | null>(null);

  const def = activeTab ? TOUR_DEFINITIONS[activeTab] : null;
  const currentStep = def?.steps[stepIdx] ?? null;

  useEffect(() => {
    setStepIdx(0);
  }, [activeTab]);

  const computePositions = useCallback(() => {
    if (!currentStep) return;
    const target = document.querySelector(currentStep.selector);
    const cardEl = cardRef.current;
    const cw = cardEl?.offsetWidth || 300;
    const ch = cardEl?.offsetHeight || 176;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const bottomSafe = vw < 640 ? 74 : 16;

    if (!target) {
      setSpotRect((prev) => ({ ...prev, visible: false }));
      setCardPos({
        left: Math.max(12, vw / 2 - cw / 2),
        top: Math.max(68, (vh - bottomSafe) / 2 - ch / 2),
      });
      return;
    }

    const r = target.getBoundingClientRect();
    const pad = 8;
    const spotLeft = Math.max(6, r.left - pad);
    const spotRight = Math.min(vw - 6, r.right + pad);
    setSpotRect({
      left: spotLeft,
      top: r.top - pad,
      width: Math.max(0, spotRight - spotLeft),
      height: r.height + pad * 2,
      visible: r.width > 0 && r.height > 0,
    });

    let top = r.bottom + pad + 12;
    if (top + ch > vh - bottomSafe) {
      top = r.top - pad - 12 - ch;
    }
    if (top < 60) {
      top = Math.max(60, vh - ch - bottomSafe);
    }

    let left = r.left + r.width / 2 - cw / 2;
    left = Math.min(Math.max(12, left), vw - cw - 12);
    setCardPos({ left, top });
  }, [currentStep]);

  useEffect(() => {
    if (!currentStep) return;
    const target = document.querySelector(currentStep.selector);
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    computePositions();
    const t1 = window.setTimeout(computePositions, 160);
    const t2 = window.setTimeout(computePositions, 360);

    window.addEventListener("resize", computePositions);
    window.addEventListener("scroll", computePositions, { passive: true });
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.removeEventListener("resize", computePositions);
      window.removeEventListener("scroll", computePositions);
    };
  }, [currentStep, computePositions]);

  const handleNext = useCallback(() => {
    if (!def) return;
    if (stepIdx < def.steps.length - 1) {
      setStepIdx((i) => i + 1);
    } else {
      onClose(true);
    }
  }, [def, stepIdx, onClose]);

  useEffect(() => {
    if (!def) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose(false);
      } else if (e.key === "Enter" || e.key === "ArrowRight") {
        e.preventDefault();
        handleNext();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [def, handleNext, onClose]);

  if (!def || !currentStep) return null;

  return (
    <div
      id="tour-layer"
      className="tour-layer-enter fixed inset-0 z-[55]"
      role="dialog"
      aria-live="polite"
      aria-label={`${def.label} quick guide`}
    >
      <div
        className="fixed inset-0"
        onClick={() => onClose(false)}
        aria-hidden="true"
      />
      <div
        className="tour-spot"
        style={{
          left: `${spotRect.left}px`,
          top: `${spotRect.top}px`,
          width: `${spotRect.width}px`,
          height: `${spotRect.height}px`,
          opacity: spotRect.visible ? 1 : 0,
        }}
      />

      <div
        ref={cardRef}
        key={`${activeTab}-${stepIdx}`}
        className="tour-card card-swap glass-surface fixed w-[304px] max-w-[calc(100vw-24px)] rounded-[18px] p-5"
        style={{
          left: `${cardPos.left}px`,
          top: `${cardPos.top}px`,
          boxShadow: "var(--apple-popover-shadow)",
          color: "var(--apple-ink)",
        }}
      >
        <div className="flex items-center justify-between text-[12px] font-medium">
          <span style={{ color: "var(--apple-blue)" }}>{def.label} guide</span>
          <span
            className="tabular-nums"
            style={{ color: "var(--apple-ink-tertiary)" }}
          >
            {stepIdx + 1} of {def.steps.length}
          </span>
        </div>

        <h3 className="mt-2 text-[17px] font-semibold tracking-[-0.02em]">
          {currentStep.title}
        </h3>
        <p
          className="mt-1 text-[14px] leading-snug"
          style={{ color: "var(--apple-ink-secondary)" }}
        >
          {currentStep.body}
        </p>

        <div className="mt-4 flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            {def.steps.map((_, idx) => (
              <span
                key={idx}
                className="tour-dot"
                style={{
                  width: idx === stepIdx ? "16px" : "6px",
                  opacity: idx === stepIdx ? 1 : 0.3,
                }}
              />
            ))}
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onClose(false)}
              className="text-[13px] cursor-pointer hover:opacity-70 transition-opacity"
              style={{ color: "var(--apple-ink-secondary)" }}
            >
              Skip
            </button>
            <button
              type="button"
              onClick={handleNext}
              className="press px-4 py-1.5 rounded-full text-[13px] font-semibold text-white cursor-pointer"
              style={{ background: "var(--apple-blue)" }}
            >
              {stepIdx === def.steps.length - 1 ? "Done" : "Next"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
