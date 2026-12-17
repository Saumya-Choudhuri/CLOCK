"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { useAuth } from "@/app/context/AuthContext";
import { ZonedLogo } from "@/app/components/ZonedLogo";
import {
  SectionTour,
  WELCOME_SEEN_KEY,
  WelcomeSheet,
  type ActiveWorkspaceTab,
} from "@/app/components/ZonedGuides";
import { PaymentModal } from "@/app/components/PaymentModal";
import {
  startRazorpayCheckout,
  verifyRazorpayPayment,
  type RazorpayOrderData,
} from "@/app/utils/razorpayCheckout";
import {
  buildGoogleCalendarTemplateUrl,
  deleteGoogleCalendarEvent,
  GoogleCalendarAuthError,
  insertGoogleCalendarEvent,
} from "@/app/utils/googleCalendar";
import {
  addDays,
  addMinsToHHMM,
  computeInsightsSummary,
  exportFocusReport,
  formatClockTime,
  formatDurationLabel,
  formatHMS,
  formatHumanSeconds,
  getNextRoundedHHMM,
  getTaskTotalMs,
  loadZonedTasks,
  pad2,
  saveZonedTasks,
  toDateKey,
  type ClockNumeralStyle,
  type InsightsPeriod,
  type TimeFormat,
  type ZonedTask,
} from "@/app/utils/zonedSchedule";

const TRIAL_DAYS = 7;

function playGentleChime() {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    [587.33, 880].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + i * 0.13);
      gain.gain.setValueAtTime(0.0001, now + i * 0.13);
      gain.gain.exponentialRampToValueAtTime(0.06, now + i * 0.13 + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.13 + 0.42);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.13);
      osc.stop(now + i * 0.13 + 0.45);
    });
  } catch {
    // Audio playback blocked before user gesture; visual banner still shows
  }
}

export default function Home() {
  const {
    user,
    userData,
    isFirebaseReady,
    signInWithGoogle,
    connectGoogleCalendar,
    disconnectGoogleCalendar,
    clearExpiredCalendarToken,
    getGoogleCalendarToken,
    isGoogleCalendarConnected,
    gcalAutoSync,
    setGcalAutoSync,
    signOutUser,
    activateMonthlyPremium,
  } = useAuth();

  const progressKey = user?.uid ?? userData?.uid ?? null;

  // Hydration & live clock
  const [mounted, setMounted] = useState(false);
  const [nowDate, setNowDate] = useState<Date>(() => new Date(2026, 11, 16, 9, 0, 0));

  // Navigation & motion keys
  const [tab, setTab] = useState<ActiveWorkspaceTab>("schedule");
  const [viewAnimKey, setViewAnimKey] = useState(0);
  const [rowAnimKey, setRowAnimKey] = useState(0);
  const [focusMode, setFocusMode] = useState<"clock" | "timer">("clock");
  const [zen, setZen] = useState(false);
  const [zenAwake, setZenAwake] = useState(false);

  // Appearance & preferences
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [timeFormat, setTimeFormat] = useState<TimeFormat>("12h");
  const [clockStyle, setClockStyle] =
    useState<ClockNumeralStyle>("clock-style-sf");
  const [globalReminders, setGlobalReminders] = useState(true);

  // Popovers & sheets
  const [openPopover, setOpenPopover] = useState<"settings" | "account" | null>(
    null
  );
  const [welcomeOpen, setWelcomeOpen] = useState(false);
  const [tourTab, setTourTab] = useState<ActiveWorkspaceTab | null>(null);
  const [autoTours, setAutoTours] = useState(false);
  const seenToursRef = useRef<Partial<Record<ActiveWorkspaceTab, boolean>>>({});

  // Google Calendar sheets
  const [gcalSheetOpen, setGcalSheetOpen] = useState(false);
  const [consentScope, setConsentScope] = useState(true);
  const [gcalConnecting, setGcalConnecting] = useState(false);
  const [gcalSheetError, setGcalSheetError] = useState("");
  const [pendingSyncTaskId, setPendingSyncTaskId] = useState<string | null>(
    null
  );
  const [previewEventTaskId, setPreviewEventTaskId] = useState<string | null>(
    null
  );

  // Schedule & Tasks
  const [tasks, setTasks] = useState<ZonedTask[]>([]);
  const [tasksLoaded, setTasksLoaded] = useState(false);
  const [selectedDate, setSelectedDate] = useState<string>("");
  const [composerOpen, setComposerOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newTime, setNewTime] = useState("16:00");
  const [newDuration, setNewDuration] = useState(60);
  const [composerRemind, setComposerRemind] = useState(true);
  const [composerGCal, setComposerGCal] = useState(false);

  // Focus Timer & Note composer
  const [activeTaskId, setActiveTaskId] = useState<string>("");
  const [running, setRunning] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteText, setNoteText] = useState("");
  const runAnchorRef = useRef<{ startedAtMs: number; baseSec: number } | null>(
    null
  );

  // Reminder banner & toast
  const [activeNotifTask, setActiveNotifTask] = useState<{
    id: string;
    name: string;
    subtitle: string;
  } | null>(null);
  const firedAlertsRef = useRef<Set<string>>(new Set());
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Insights & animated total counter
  const [period, setPeriod] = useState<InsightsPeriod>("7d");
  const [animatedTotalSec, setAnimatedTotalSec] = useState(0);
  const [exportingFormat, setExportingFormat] = useState<"pdf" | "docx" | null>(
    null
  );

  // Razorpay Pro Upgrade
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [razorpayOrder, setRazorpayOrder] = useState<RazorpayOrderData | null>(
    null
  );
  const [upgradeLoading, setUpgradeLoading] = useState(false);
  const [upgradeError, setUpgradeError] = useState("");

  // Refs for nav underline & click-outside
  const navFocusRef = useRef<HTMLButtonElement | null>(null);
  const navScheduleRef = useRef<HTMLButtonElement | null>(null);
  const navInsightsRef = useRef<HTMLButtonElement | null>(null);
  const settingsWrapRef = useRef<HTMLDivElement | null>(null);
  const zenWakeTimerRef = useRef<number | null>(null);
  const [navIndicator, setNavIndicator] = useState<{
    left: number;
    width: number;
    ready: boolean;
  }>({ left: 0, width: 0, ready: false });

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg(null);
    }, 2600);
  }, []);

  // Client mount & saved preferences
  useEffect(() => {
    const initialNow = new Date();
    setNowDate(initialNow);
    setSelectedDate(toDateKey(initialNow));
    setNewTime(getNextRoundedHHMM(initialNow));
    setMounted(true);

    try {
      const savedTheme = window.localStorage.getItem("clock_theme");
      if (savedTheme === "light" || savedTheme === "dark") {
        setTheme(savedTheme);
      } else if (
        window.matchMedia &&
        window.matchMedia("(prefers-color-scheme: dark)").matches
      ) {
        setTheme("dark");
      }

      const savedFormat = window.localStorage.getItem("clock_time_format");
      if (savedFormat === "12h" || savedFormat === "24h") {
        setTimeFormat(savedFormat);
      }

      const savedStyle = window.localStorage.getItem("zoned_numeral_style");
      if (
        savedStyle === "clock-style-sf" ||
        savedStyle === "clock-style-bold" ||
        savedStyle === "clock-style-mono" ||
        savedStyle === "clock-style-serif"
      ) {
        setClockStyle(savedStyle);
      }

      const savedRem = window.localStorage.getItem("zoned_global_reminders");
      if (savedRem === "false") {
        setGlobalReminders(false);
      }

      const seenWelcome = window.localStorage.getItem(WELCOME_SEEN_KEY);
      if (!seenWelcome) {
        window.setTimeout(() => setWelcomeOpen(true), 320);
      }
    } catch {
      // Safe fallback defaults
    }
  }, []);

  // Sync theme to documentElement & localStorage
  useEffect(() => {
    if (!mounted) return;
    document.documentElement.dataset.theme = theme;
    if (document.body) {
      document.body.dataset.theme = theme;
    }
    try {
      window.localStorage.setItem("clock_theme", theme);
    } catch {
      // Ignore
    }
  }, [theme, mounted]);

  useEffect(() => {
    if (!mounted) return;
    try {
      window.localStorage.setItem("clock_time_format", timeFormat);
      window.localStorage.setItem("zoned_numeral_style", clockStyle);
      window.localStorage.setItem(
        "zoned_global_reminders",
        String(globalReminders)
      );
    } catch {
      // Ignore
    }
  }, [timeFormat, clockStyle, globalReminders, mounted]);

  // Keep composer Google Calendar switch aligned with user's auto-sync state
  useEffect(() => {
    setComposerGCal(Boolean(user && isGoogleCalendarConnected && gcalAutoSync));
  }, [user, isGoogleCalendarConnected, gcalAutoSync]);

  // Load tasks when user/guest key changes
  useEffect(() => {
    if (!mounted) return;
    const loaded = loadZonedTasks(progressKey);
    setTasks(loaded);
    setTasksLoaded(true);
    setActiveTaskId((prev) => {
      if (prev && loaded.some((t) => t.id === prev)) return prev;
      const firstPending = loaded.find((t) => !t.completed);
      return firstPending?.id || loaded[0]?.id || "";
    });
  }, [progressKey, mounted]);

  // Persist tasks on change
  useEffect(() => {
    if (!mounted || !tasksLoaded) return;
    saveZonedTasks(progressKey, tasks);
  }, [tasks, progressKey, mounted, tasksLoaded]);

  // Sliding nav underline calculation
  const updateNavIndicator = useCallback(() => {
    const map: Record<
      ActiveWorkspaceTab,
      React.RefObject<HTMLButtonElement | null>
    > = {
      focus: navFocusRef,
      schedule: navScheduleRef,
      insights: navInsightsRef,
    };
    const btn = map[tab].current;
    if (!btn) return;
    setNavIndicator({
      left: btn.offsetLeft,
      width: btn.offsetWidth,
      ready: true,
    });
  }, [tab]);

  useEffect(() => {
    if (!mounted) return;
    updateNavIndicator();
    window.addEventListener("resize", updateNavIndicator);
    return () => window.removeEventListener("resize", updateNavIndicator);
  }, [mounted, updateNavIndicator]);

  // Live 1-second clock, wall-clock timer tick, and 10-minute reminder check
  const todayKey = useMemo(() => toDateKey(nowDate), [nowDate]);
  const tomorrowKey = useMemo(() => toDateKey(addDays(nowDate, 1)), [nowDate]);

  useEffect(() => {
    if (!mounted) return;
    const tick = () => {
      const current = new Date();
      setNowDate(current);

      if (running && runAnchorRef.current) {
        const deltaSec = Math.floor(
          (Date.now() - runAnchorRef.current.startedAtMs) / 1000
        );
        setElapsedSec(runAnchorRef.current.baseSec + Math.max(0, deltaSec));
      }
    };

    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [mounted, running]);

  // Automatic 10-minute & start-time reminder check
  useEffect(() => {
    if (!mounted || !globalReminders) return;
    const currentKey = toDateKey(nowDate);
    const currentMinutes = nowDate.getHours() * 60 + nowDate.getMinutes();

    for (const t of tasks) {
      if (t.completed || !t.remind || t.date !== currentKey) continue;
      const [th, tm] = t.startTime.split(":").map(Number);
      if (!Number.isFinite(th) || !Number.isFinite(tm)) continue;
      const startMins = th * 60 + tm;
      const diff = startMins - currentMinutes;

      if (diff === 10 || diff === 0) {
        const alertKey = `${t.id}_${currentKey}_${diff}`;
        if (!firedAlertsRef.current.has(alertKey)) {
          firedAlertsRef.current.add(alertKey);
          setActiveNotifTask({
            id: t.id,
            name: t.name,
            subtitle:
              diff === 10
                ? `Starts in 10 min (${formatClockTime(t.startTime, timeFormat)}) · ${formatDurationLabel(t.durationMin)}`
                : `Starting now (${formatClockTime(t.startTime, timeFormat)}) · ${formatDurationLabel(t.durationMin)}`,
          });
          playGentleChime();
          break;
        }
      }
    }
  }, [nowDate, tasks, globalReminders, timeFormat, mounted]);

  // Close popovers on outside click & Escape key
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (
        openPopover &&
        settingsWrapRef.current &&
        target &&
        !settingsWrapRef.current.contains(target)
      ) {
        setOpenPopover(null);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (zen) {
          setZen(false);
          setZenAwake(false);
        }
        setOpenPopover(null);
        setComposerOpen(false);
        setNoteOpen(false);
        setActiveNotifTask(null);
        setGcalSheetOpen(false);
        setPreviewEventTaskId(null);
      }
    };

    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [openPopover, zen]);

  const switchTab = useCallback(
    (nextTab: ActiveWorkspaceTab) => {
      setTab(nextTab);
      setOpenPopover(null);
      setTourTab(null);
      setViewAnimKey((k) => k + 1);
      if (nextTab === "schedule") {
        setRowAnimKey((k) => k + 1);
      }
      window.scrollTo({ top: 0, behavior: "smooth" });

      if (autoTours && !welcomeOpen && !seenToursRef.current[nextTab]) {
        window.setTimeout(() => {
          seenToursRef.current[nextTab] = true;
          setTourTab(nextTab);
        }, 620);
      }
    },
    [autoTours, welcomeOpen]
  );

  // Insights summary + count-up animation
  const insights = useMemo(
    () => computeInsightsSummary(tasks, period, nowDate),
    [tasks, period, nowDate]
  );

  useEffect(() => {
    if (tab !== "insights") return;
    const target = insights.totalSeconds;
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      setAnimatedTotalSec(target);
      return;
    }

    let rafId = 0;
    const start = performance.now();
    const dur = 820;
    const step = (now: number) => {
      const p = Math.min(1, (now - start) / dur);
      const eased = 1 - Math.pow(1 - p, 3);
      setAnimatedTotalSec(Math.round(target * eased));
      if (p < 1) rafId = window.requestAnimationFrame(step);
    };
    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [tab, period, insights.totalSeconds]);

  // Sync a single task to Google Calendar via REST API
  const syncTaskWithGoogleApi = useCallback(
    async (task: ZonedTask, tokenOverride?: string): Promise<ZonedTask> => {
      const token = tokenOverride || getGoogleCalendarToken();
      if (!token) {
        throw new GoogleCalendarAuthError(
          "Connect Google Calendar to sync automatically.",
          "TOKEN_EXPIRED"
        );
      }
      const res = await insertGoogleCalendarEvent(token, {
        name: task.name,
        date: task.date,
        startTime: task.startTime,
        durationMin: task.durationMin,
        remind: task.remind,
      });
      return {
        ...task,
        gcalSynced: true,
        gcalEventId: res.eventId,
        gcalHtmlLink: res.htmlLink,
      };
    },
    [getGoogleCalendarToken]
  );

  // Google Calendar Connect Sheet actions
  const openConnectCalendarSheet = useCallback((taskId?: string) => {
    setOpenPopover(null);
    setTourTab(null);
    setGcalSheetError("");
    setConsentScope(true);
    setPendingSyncTaskId(taskId || null);
    setGcalSheetOpen(true);
  }, []);

  const handleConfirmGoogleConnect = async (withCalendar: boolean) => {
    setGcalSheetError("");
    setGcalConnecting(true);
    const shouldSyncCalendar = withCalendar && consentScope;

    try {
      if (shouldSyncCalendar) {
        const token = await connectGoogleCalendar();
        // Sync pendingSyncTaskId or all upcoming tasks with reminders
        const toSync = tasks.filter(
          (t) =>
            !t.gcalSynced &&
            !t.completed &&
            (pendingSyncTaskId ? t.id === pendingSyncTaskId : t.remind)
        );

        if (toSync.length > 0) {
          const syncedMap = new Map<string, ZonedTask>();
          for (const item of toSync) {
            try {
              const updated = await syncTaskWithGoogleApi(item, token);
              syncedMap.set(item.id, updated);
            } catch {
              // Individual task sync failure does not block others
            }
          }
          if (syncedMap.size > 0) {
            setTasks((prev) =>
              prev.map((t) => syncedMap.get(t.id) ?? t)
            );
          }
        }

        setPendingSyncTaskId(null);
        setGcalSheetOpen(false);
        showToast("Google Calendar connected · Reminders synced");
      } else {
        await signInWithGoogle({ withCalendar: false });
        setPendingSyncTaskId(null);
        setGcalSheetOpen(false);
        showToast("Signed in with Google");
      }
    } catch (err: unknown) {
      setGcalSheetError(
        err instanceof Error ? err.message : "Unable to connect Google account."
      );
    } finally {
      setGcalConnecting(false);
    }
  };

  // Schedule actions
  const activeSelectedDate = selectedDate || todayKey;

  const dayTasks = useMemo(
    () =>
      tasks
        .filter((t) => t.date === activeSelectedDate)
        .sort((a, b) => a.startTime.localeCompare(b.startTime)),
    [tasks, activeSelectedDate]
  );

  const handleCreateTask = async () => {
    const trimmed = newTitle.trim();
    if (!trimmed) return;

    const baseTask: ZonedTask = {
      id: `t_${Date.now()}`,
      name: trimmed.slice(0, 140),
      sessions: [],
      notes: [],
      isRunning: false,
      currentSessionStart: null,
      date: activeSelectedDate,
      startTime: newTime || "16:00",
      durationMin: Number(newDuration) || 60,
      remind: composerRemind,
      completed: false,
      gcalSynced: false,
      gcalEventId: null,
      gcalHtmlLink: null,
    };

    setComposerOpen(false);
    setNewTitle("");
    setRowAnimKey((k) => k + 1);
    setTasks((prev) => [...prev, baseTask]);
    setActiveTaskId(baseTask.id);

    if (composerGCal && user && isGoogleCalendarConnected) {
      try {
        const synced = await syncTaskWithGoogleApi(baseTask);
        setTasks((prev) =>
          prev.map((t) => (t.id === baseTask.id ? synced : t))
        );
        showToast(
          `Scheduled for ${formatClockTime(baseTask.startTime, timeFormat)} · Added to Google Calendar`
        );
        return;
      } catch (err: unknown) {
        if (err instanceof GoogleCalendarAuthError) {
          clearExpiredCalendarToken();
          showToast("Task saved · Reconnect Google Calendar to sync");
          return;
        }
      }
    }

    showToast(`Scheduled for ${formatClockTime(baseTask.startTime, timeFormat)}`);
  };

  const handleToggleTaskDone = (id: string) => {
    setTasks((prev) =>
      prev.map((t) => (t.id === id ? { ...t, completed: !t.completed } : t))
    );
  };

  const handleToggleTaskRemind = (id: string) => {
    let nextVal = true;
    setTasks((prev) =>
      prev.map((t) => {
        if (t.id !== id) return t;
        nextVal = !t.remind;
        return { ...t, remind: nextVal };
      })
    );
    showToast(nextVal ? "10-minute reminder enabled" : "Reminder muted");
  };

  const handleRemoveTask = async (id: string) => {
    const target = tasks.find((t) => t.id === id);
    setTasks((prev) => {
      const next = prev.filter((t) => t.id !== id);
      if (activeTaskId === id) {
        setActiveTaskId(next[0]?.id || "");
      }
      return next;
    });

    if (target?.gcalSynced && target.gcalEventId) {
      const token = getGoogleCalendarToken();
      if (token) {
        try {
          await deleteGoogleCalendarEvent(token, target.gcalEventId);
        } catch {
          // Non-blocking remote cleanup
        }
      }
    }
  };

  const handleTaskCalendarAction = async (task: ZonedTask) => {
    if (task.gcalSynced) {
      setPreviewEventTaskId(task.id);
      return;
    }

    if (!isFirebaseReady) {
      // Even without local Firebase env keys, open the Calendar preview card with live template link
      setPreviewEventTaskId(task.id);
      return;
    }

    if (!user || !isGoogleCalendarConnected) {
      openConnectCalendarSheet(task.id);
      return;
    }

    try {
      const synced = await syncTaskWithGoogleApi(task);
      setTasks((prev) => prev.map((t) => (t.id === task.id ? synced : t)));
      showToast(`Added "${task.name}" to Google Calendar`);
    } catch (err: unknown) {
      if (err instanceof GoogleCalendarAuthError) {
        clearExpiredCalendarToken();
        openConnectCalendarSheet(task.id);
        return;
      }
      showToast(
        err instanceof Error ? err.message : "Could not sync to Google Calendar."
      );
    }
  };

  const handleUnsyncTask = async (task: ZonedTask) => {
    if (task.gcalEventId) {
      const token = getGoogleCalendarToken();
      if (token) {
        try {
          await deleteGoogleCalendarEvent(token, task.gcalEventId);
        } catch {
          // Ignore
        }
      }
    }
    setTasks((prev) =>
      prev.map((t) =>
        t.id === task.id
          ? { ...t, gcalSynced: false, gcalEventId: null, gcalHtmlLink: null }
          : t
      )
    );
    setPreviewEventTaskId(null);
    showToast("Removed from Google Calendar");
  };

  // Focus Timer handlers
  const handleToggleTimer = useCallback(() => {
    if (running) {
      setRunning(false);
      runAnchorRef.current = null;
    } else {
      runAnchorRef.current = {
        startedAtMs: Date.now(),
        baseSec: elapsedSec,
      };
      setRunning(true);
    }
  }, [running, elapsedSec]);

  const handleStartFocusForTask = (taskId: string) => {
    setActiveTaskId(taskId);
    setFocusMode("timer");
    setTab("focus");
    setViewAnimKey((k) => k + 1);
    if (!running) {
      runAnchorRef.current = {
        startedAtMs: Date.now(),
        baseSec: elapsedSec,
      };
      setRunning(true);
    }
    const target = tasks.find((t) => t.id === taskId);
    if (target) {
      showToast(`Focusing on ${target.name}`);
    }
  };

  const handleSaveSession = () => {
    if (elapsedSec <= 0) return;
    setRunning(false);
    runAnchorRef.current = null;

    const durationMs = elapsedSec * 1000;
    const endTime = Date.now();
    const startTime = endTime - durationMs;

    const targetTask = tasks.find((t) => t.id === activeTaskId) || tasks[0];
    if (!targetTask) {
      const created: ZonedTask = {
        id: `t_${Date.now()}`,
        name: "Focus Session",
        sessions: [{ startTime, endTime, duration: durationMs }],
        notes: [],
        isRunning: false,
        currentSessionStart: null,
        date: todayKey,
        startTime: getNextRoundedHHMM(nowDate),
        durationMin: Math.max(15, Math.round(elapsedSec / 60) || 30),
        remind: false,
        completed: false,
        gcalSynced: false,
      };
      setTasks([created]);
      setActiveTaskId(created.id);
      setElapsedSec(0);
      showToast(`Saved ${formatHumanSeconds(elapsedSec)} session`);
      return;
    }

    const savedName = targetTask.name;
    setTasks((prev) =>
      prev.map((t) =>
        t.id === targetTask.id
          ? {
              ...t,
              sessions: [
                ...t.sessions,
                { startTime, endTime, duration: durationMs },
              ],
            }
          : t
      )
    );
    setElapsedSec(0);
    showToast(`Saved ${formatHumanSeconds(elapsedSec)} to ${savedName}`);
  };

  const handleResetTimer = () => {
    setRunning(false);
    runAnchorRef.current = null;
    setElapsedSec(0);
  };

  const handleSaveNote = () => {
    const desc = noteText.trim();
    if (!desc) return;
    const targetTask = tasks.find((t) => t.id === activeTaskId) || tasks[0];
    if (!targetTask) return;

    const noteEntry = {
      id: `note_${Date.now()}`,
      description: desc.slice(0, 300),
      duration: 0,
      createdAt: Date.now(),
    };

    setTasks((prev) =>
      prev.map((t) =>
        t.id === targetTask.id ? { ...t, notes: [...t.notes, noteEntry] } : t
      )
    );
    setNoteText("");
    setNoteOpen(false);
    showToast("Session note saved");
  };

  // Preview Reminder Notification
  const handlePreviewNotification = () => {
    const candidate =
      tasks.find((t) => !t.completed && t.remind) ||
      tasks.find((t) => !t.completed) ||
      tasks[0];

    setActiveNotifTask({
      id: candidate?.id || "",
      name: candidate?.name || "System Design Notes",
      subtitle: candidate
        ? `Scheduled for ${formatClockTime(candidate.startTime, timeFormat)} · ${formatDurationLabel(candidate.durationMin)}`
        : "Starts in 10 min · 1 hr focus block",
    });
    playGentleChime();
  };

  // Zen mode
  const handleToggleZen = () => {
    setZen((prev) => {
      const next = !prev;
      if (next) {
        setZenAwake(true);
        if (zenWakeTimerRef.current) window.clearTimeout(zenWakeTimerRef.current);
        zenWakeTimerRef.current = window.setTimeout(
          () => setZenAwake(false),
          1500
        );
      } else {
        setZenAwake(false);
        if (zenWakeTimerRef.current) window.clearTimeout(zenWakeTimerRef.current);
      }
      return next;
    });
  };

  const handleFocusStageMouseMove = () => {
    if (!zen) return;
    setZenAwake(true);
    if (zenWakeTimerRef.current) window.clearTimeout(zenWakeTimerRef.current);
    zenWakeTimerRef.current = window.setTimeout(() => setZenAwake(false), 2000);
  };

  // Razorpay Pro Upgrade handlers
  const handleOpenUpgrade = async () => {
    if (!user) {
      openConnectCalendarSheet();
      return;
    }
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
      setOpenPopover(null);
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Unable to start Razorpay checkout.";
      setUpgradeError(msg);
      showToast(msg);
    } finally {
      setUpgradeLoading(false);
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
    showToast("Zoned Monthly Pro is now active");
  };

  // Derived display values
  const liveClockParts = useMemo(() => {
    let h = nowDate.getHours();
    const m = nowDate.getMinutes();
    const s = nowDate.getSeconds();
    let period = "";
    if (timeFormat === "12h") {
      period = h >= 12 ? "PM" : "AM";
      h = ((h + 11) % 12) + 1;
    }
    return {
      digits: `${pad2(h)}:${pad2(m)}:${pad2(s)}`,
      period,
    };
  }, [nowDate, timeFormat]);

  const liveClockDate = useMemo(
    () =>
      nowDate.toLocaleDateString(undefined, {
        weekday: "long",
        month: "long",
        day: "numeric",
      }),
    [nowDate]
  );

  const selectedDateObj = useMemo(() => {
    const [y, m, d] = (activeSelectedDate || "2026-12-16")
      .split("-")
      .map(Number);
    return new Date(y, (m || 1) - 1, d || 1);
  }, [activeSelectedDate]);

  const scheduleDateKicker = useMemo(
    () =>
      selectedDateObj.toLocaleDateString(undefined, {
        weekday: "long",
        month: "long",
        day: "numeric",
      }),
    [selectedDateObj]
  );

  const scheduleHeading = useMemo(() => {
    if (activeSelectedDate === todayKey) return "Today";
    if (activeSelectedDate === tomorrowKey) return "Tomorrow";
    return selectedDateObj.toLocaleDateString(undefined, { weekday: "long" });
  }, [activeSelectedDate, todayKey, tomorrowKey, selectedDateObj]);

  const upNextTask = useMemo(
    () =>
      tasks
        .filter((t) => !t.completed && t.date >= todayKey)
        .sort((a, b) =>
          `${a.date}${a.startTime}`.localeCompare(`${b.date}${b.startTime}`)
        )[0] || null,
    [tasks, todayKey]
  );

  const todayFocusTotalSec = useMemo(() => {
    const startOfToday = new Date(
      nowDate.getFullYear(),
      nowDate.getMonth(),
      nowDate.getDate()
    ).getTime();
    let ms = 0;
    for (const t of tasks) {
      for (const s of t.sessions) {
        if (s.startTime >= startOfToday && s.duration > 0) ms += s.duration;
      }
      for (const n of t.notes) {
        if (n.createdAt >= startOfToday && n.duration > 0) ms += n.duration;
      }
    }
    return Math.round(ms / 1000) + elapsedSec;
  }, [tasks, nowDate, elapsedSec]);

  const previewEventTask = useMemo(
    () => tasks.find((t) => t.id === previewEventTaskId) || null,
    [tasks, previewEventTaskId]
  );

  const accountDisplayName =
    userData?.username ||
    user?.displayName?.split(" ")[0] ||
    user?.email?.split("@")[0] ||
    "Account";

  const nowEpoch = nowDate.getTime();
  const isPremiumActive = Boolean(
    userData?.isPremium && userData.premiumUntil && userData.premiumUntil > nowEpoch
  );
  const premiumDaysLeft =
    isPremiumActive && userData?.premiumUntil
      ? Math.max(0, Math.ceil((userData.premiumUntil - nowEpoch) / 86_400_000))
      : 0;
  const trialDaysLeft = userData
    ? Math.max(
        0,
        TRIAL_DAYS - Math.floor((nowEpoch - userData.signupDate) / 86_400_000)
      )
    : TRIAL_DAYS;

  const syncedUpcomingCount = useMemo(
    () => tasks.filter((t) => t.gcalSynced && !t.completed).length,
    [tasks]
  );

  // Insights SVG Chart geometry
  const chartGeometry = useMemo(() => {
    const series = insights.series;
    const maxVal = Math.max(...series.map((d) => d.mins), 60);
    const barW = 28;
    const gap = series.length > 5 ? 36 : 58;
    const padX = 18;
    const chartH = 148;
    const totalW =
      padX * 2 + series.length * barW + Math.max(0, series.length - 1) * gap;
    const midY = Math.round((chartH - 26) / 2);
    return { series, maxVal, barW, gap, padX, chartH, totalW, midY };
  }, [insights.series]);

  return (
    <div
      id="app"
      className="apple-app min-h-screen flex flex-col transition-colors duration-300"
      data-mode={theme}
      style={{ background: "var(--apple-bg)", color: "var(--apple-ink)" }}
    >
      {/* Apple-style Slim Translucent Global Navigation (52px) */}
      <header
        className="sticky top-0 z-30 glass-bar border-b transition-colors duration-300"
        style={{ borderColor: "var(--apple-hairline)" }}
      >
        <div className="max-w-[980px] mx-auto px-4 sm:px-8 h-[52px] flex items-center justify-between gap-3 sm:gap-4">
          {/* Brand Logo + Wordmark */}
          <button
            type="button"
            id="brand-zoned"
            onClick={() => switchTab("focus")}
            className="flex items-center gap-2 text-[17px] font-semibold tracking-[-0.025em] cursor-pointer hover:opacity-75 transition-opacity shrink-0"
            style={{ color: "var(--apple-ink)" }}
          >
            <ZonedLogo size={21} />
            <span>Zoned</span>
          </button>

          {/* Centered Links + Sliding Underline (Tablet & Desktop; Mobile uses bottom iOS tab bar) */}
          <nav
            aria-label="Primary"
            className="hidden sm:flex relative items-center gap-9"
          >
            <button
              ref={navFocusRef}
              type="button"
              id="nav-focus"
              onClick={() => switchTab("focus")}
              aria-current={tab === "focus" ? "page" : undefined}
              className="text-[13px] tracking-[-0.01em] py-1 transition-colors cursor-pointer whitespace-nowrap"
              style={{
                color:
                  tab === "focus"
                    ? "var(--apple-ink)"
                    : "var(--apple-ink-secondary)",
              }}
            >
              Focus
            </button>
            <button
              ref={navScheduleRef}
              type="button"
              id="nav-schedule"
              onClick={() => switchTab("schedule")}
              aria-current={tab === "schedule" ? "page" : undefined}
              className="text-[13px] tracking-[-0.01em] py-1 transition-colors cursor-pointer whitespace-nowrap"
              style={{
                color:
                  tab === "schedule"
                    ? "var(--apple-ink)"
                    : "var(--apple-ink-secondary)",
              }}
            >
              Schedule
            </button>
            <button
              ref={navInsightsRef}
              type="button"
              id="nav-insights"
              onClick={() => switchTab("insights")}
              aria-current={tab === "insights" ? "page" : undefined}
              className="text-[13px] tracking-[-0.01em] py-1 transition-colors cursor-pointer whitespace-nowrap"
              style={{
                color:
                  tab === "insights"
                    ? "var(--apple-ink)"
                    : "var(--apple-ink-secondary)",
              }}
            >
              Insights
            </button>

            <span
              aria-hidden="true"
              className="apple-nav-indicator"
              style={{
                width: `${navIndicator.width}px`,
                transform: `translateX(${navIndicator.left}px)`,
                opacity: navIndicator.ready ? 1 : 0,
              }}
            />
          </nav>

          {/* Right Actions: Quick Guide + Appearance + Account */}
          <div
            ref={settingsWrapRef}
            className="flex items-center gap-2 sm:gap-3.5 relative shrink-0"
          >
            <button
              type="button"
              id="btn-help"
              onClick={() => {
                setOpenPopover(null);
                if (zen) setZen(false);
                seenToursRef.current[tab] = true;
                setTourTab(tab);
              }}
              aria-label="Show a quick guide for this section"
              title="Quick guide"
              className="press p-2 sm:p-1.5 rounded-full transition-opacity hover:opacity-70 cursor-pointer"
              style={{ color: "var(--apple-ink-secondary)" }}
            >
              <svg
                viewBox="0 0 20 20"
                className="h-[18px] w-[18px] sm:h-[17px] sm:w-[17px]"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                aria-hidden="true"
              >
                <circle cx="10" cy="10" r="7.75" />
                <path
                  d="M7.9 7.7a2.15 2.15 0 0 1 4.2.6c0 1.45-2.1 1.8-2.1 3.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <circle
                  cx="10"
                  cy="14.1"
                  r="0.6"
                  fill="currentColor"
                  stroke="none"
                />
              </svg>
            </button>

            <button
              type="button"
              id="btn-settings"
              onClick={() =>
                setOpenPopover((p) => (p === "settings" ? null : "settings"))
              }
              aria-label="Appearance settings"
              className="press p-2 sm:p-1.5 rounded-full transition-opacity hover:opacity-70 cursor-pointer"
              style={{ color: "var(--apple-ink-secondary)" }}
            >
              <svg
                viewBox="0 0 20 20"
                className="h-[18px] w-[18px] sm:h-[17px] sm:w-[17px]"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
              >
                <path d="M3 6h9m4 0h1M3 14h2m4 0h8" strokeLinecap="round" />
                <circle cx="14" cy="6" r="2" />
                <circle cx="7" cy="14" r="2" />
              </svg>
            </button>

            <button
              type="button"
              id="btn-account"
              onClick={() =>
                setOpenPopover((p) => (p === "account" ? null : "account"))
              }
              className="press px-2.5 py-1 sm:px-0 sm:py-0 rounded-full text-[13px] font-medium transition-opacity hover:opacity-75 cursor-pointer whitespace-nowrap"
              style={{
                color: "var(--apple-blue)",
                background: "var(--apple-blue-soft)",
              }}
            >
              <span className="sm:px-2.5 sm:py-1 inline-flex items-center">
                {user ? (
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{
                        background: isGoogleCalendarConnected
                          ? "var(--apple-green)"
                          : "var(--apple-ink-tertiary)",
                      }}
                    />
                    <span className="max-w-[92px] sm:max-w-[108px] truncate">
                      {accountDisplayName}
                    </span>
                  </span>
                ) : (
                  "Sign In"
                )}
              </span>
            </button>

            {/* Appearance Popover */}
            {openPopover === "settings" && (
              <div
                id="popover-settings"
                className="popover-enter absolute right-0 top-11 w-[min(284px,calc(100vw-24px))] rounded-2xl glass-surface p-4 space-y-4 z-50"
                style={{ boxShadow: "var(--apple-popover-shadow)" }}
              >
                <div
                  className="text-[11px] font-semibold uppercase tracking-[0.06em]"
                  style={{ color: "var(--apple-ink-tertiary)" }}
                >
                  Appearance
                </div>

                {/* Theme */}
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[13px]">Theme</span>
                  <div
                    className="inline-flex p-[2px] rounded-[9px]"
                    style={{ background: "var(--apple-bg-fill)" }}
                  >
                    {(["light", "dark"] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setTheme(m)}
                        className="px-3 py-1 rounded-[7px] text-[12px] font-medium transition-all cursor-pointer capitalize"
                        style={{
                          background:
                            theme === m
                              ? "var(--apple-bg-elevated)"
                              : "transparent",
                          boxShadow:
                            theme === m ? "var(--apple-seg-shadow)" : "none",
                          color:
                            theme === m
                              ? "var(--apple-ink)"
                              : "var(--apple-ink-secondary)",
                        }}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Time Format */}
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[13px]">Clock</span>
                  <div
                    className="inline-flex p-[2px] rounded-[9px]"
                    style={{ background: "var(--apple-bg-fill)" }}
                  >
                    {(["12h", "24h"] as const).map((fmt) => (
                      <button
                        key={fmt}
                        type="button"
                        onClick={() => setTimeFormat(fmt)}
                        className="px-3 py-1 rounded-[7px] text-[12px] font-medium transition-all cursor-pointer"
                        style={{
                          background:
                            timeFormat === fmt
                              ? "var(--apple-bg-elevated)"
                              : "transparent",
                          boxShadow:
                            timeFormat === fmt
                              ? "var(--apple-seg-shadow)"
                              : "none",
                          color:
                            timeFormat === fmt
                              ? "var(--apple-ink)"
                              : "var(--apple-ink-secondary)",
                        }}
                      >
                        {fmt === "12h" ? "12-Hr" : "24-Hr"}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Numeral Style */}
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[13px]">Numerals</span>
                  <select
                    aria-label="Clock numeral style"
                    value={clockStyle}
                    onChange={(e) =>
                      setClockStyle(e.target.value as ClockNumeralStyle)
                    }
                    className="text-[13px] font-medium rounded-lg px-2.5 py-1.5 cursor-pointer"
                    style={{
                      background: "var(--apple-bg-fill)",
                      color: "var(--apple-ink)",
                    }}
                  >
                    <option value="clock-style-sf">SF Default</option>
                    <option value="clock-style-bold">Bold Display</option>
                    <option value="clock-style-mono">Monospace</option>
                    <option value="clock-style-serif">Editorial Serif</option>
                  </select>
                </div>

                <div
                  className="h-px"
                  style={{ background: "var(--apple-hairline)" }}
                />

                {/* Global Reminder Toggle */}
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-[13px]">Task Reminders</div>
                    <div
                      className="text-[11px]"
                      style={{ color: "var(--apple-ink-secondary)" }}
                    >
                      10 min before scheduled time
                    </div>
                  </div>
                  <button
                    type="button"
                    data-on={String(globalReminders)}
                    onClick={() => setGlobalReminders((v) => !v)}
                    aria-label="Toggle task reminders"
                    className="ios-switch"
                    style={{
                      background: globalReminders
                        ? "var(--apple-green)"
                        : "var(--apple-bg-fill)",
                    }}
                  />
                </div>

                <div
                  className="h-px"
                  style={{ background: "var(--apple-hairline)" }}
                />

                <div className="flex items-center justify-between text-[12px]">
                  <Link
                    href="/landing"
                    prefetch={false}
                    className="hover:opacity-75 transition-opacity"
                    style={{ color: "var(--apple-ink-secondary)" }}
                  >
                    About Zoned
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenPopover(null);
                      setWelcomeOpen(true);
                    }}
                    className="cursor-pointer hover:opacity-75 transition-opacity"
                    style={{ color: "var(--apple-blue)" }}
                  >
                    Welcome Guide
                  </button>
                </div>
              </div>
            )}

            {/* Account & Google Calendar Sync Popover */}
            {openPopover === "account" && (
              <div
                id="popover-account"
                className="popover-enter absolute right-0 top-11 w-[min(284px,calc(100vw-24px))] rounded-2xl glass-surface p-4 space-y-3 z-50"
                style={{ boxShadow: "var(--apple-popover-shadow)" }}
              >
                {!user ? (
                  <div className="space-y-3">
                    <div className="space-y-1">
                      <p className="text-[13px] font-semibold">
                        Sign in with Google
                      </p>
                      <p
                        className="text-[12px] leading-relaxed"
                        style={{ color: "var(--apple-ink-secondary)" }}
                      >
                        Sync your timetable across devices and automatically add
                        task reminders to your Google Calendar.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openConnectCalendarSheet()}
                      className="press w-full py-2 px-3 rounded-full text-[13px] font-medium text-white transition-opacity hover:opacity-90 cursor-pointer flex items-center justify-center gap-2"
                      style={{ background: "var(--apple-blue)" }}
                    >
                      <svg
                        viewBox="0 0 24 24"
                        className="h-3.5 w-3.5 shrink-0"
                        aria-hidden="true"
                      >
                        <path
                          fill="#ffffff"
                          d="M21.6 12.23c0-.72-.06-1.4-.19-2.05H12v3.88h5.38a4.6 4.6 0 0 1-2 3.02v2.5h3.23c1.89-1.74 2.99-4.3 2.99-7.35Z"
                        />
                        <path
                          fill="#ffffff"
                          fillOpacity="0.88"
                          d="M12 22c2.7 0 4.96-.9 6.62-2.42l-3.23-2.5c-.9.6-2.04.96-3.39.96-2.6 0-4.81-1.76-5.6-4.12H3.06v2.58A9.99 9.99 0 0 0 12 22Z"
                        />
                        <path
                          fill="#ffffff"
                          fillOpacity="0.78"
                          d="M6.4 13.92a5.98 5.98 0 0 1 0-3.84V7.5H3.06a9.99 9.99 0 0 0 0 9l3.34-2.58Z"
                        />
                        <path
                          fill="#ffffff"
                          fillOpacity="0.94"
                          d="M12 5.96c1.47 0 2.79.5 3.83 1.5l2.87-2.87C16.96 2.98 14.7 2 12 2A9.99 9.99 0 0 0 3.06 7.5l3.34 2.58c.79-2.36 3-4.12 5.6-4.12Z"
                        />
                      </svg>
                      <span>Continue with Google</span>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="space-y-0.5">
                      <p className="text-[13px] font-semibold truncate">
                        {user.displayName || accountDisplayName}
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
                        <p className="text-[13px] font-medium">
                          Google Calendar
                        </p>
                        <p
                          className="text-[11px]"
                          style={{ color: "var(--apple-ink-secondary)" }}
                        >
                          {isGoogleCalendarConnected && gcalAutoSync
                            ? "Auto-adding reminders"
                            : isGoogleCalendarConnected
                              ? "Connected · Paused"
                              : "Tap to grant Calendar sync"}
                        </p>
                      </div>
                      <button
                        type="button"
                        data-on={String(
                          Boolean(isGoogleCalendarConnected && gcalAutoSync)
                        )}
                        onClick={async () => {
                          if (!isGoogleCalendarConnected) {
                            openConnectCalendarSheet();
                          } else {
                            const next = !gcalAutoSync;
                            setGcalAutoSync(next);
                            showToast(
                              next
                                ? "Google Calendar auto-sync enabled"
                                : "Google Calendar auto-sync paused"
                            );
                          }
                        }}
                        aria-label="Toggle Google Calendar auto-sync"
                        className="ios-switch"
                        style={{
                          background:
                            isGoogleCalendarConnected && gcalAutoSync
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
                            ? `${premiumDaysLeft}d left`
                            : trialDaysLeft > 0
                              ? `${trialDaysLeft}d left`
                              : "Trial ended"}
                        </span>
                      </div>

                      {!isPremiumActive && (
                        <button
                          type="button"
                          onClick={handleOpenUpgrade}
                          disabled={upgradeLoading}
                          className="press w-full py-2 rounded-full text-[12px] font-semibold text-white cursor-pointer hover:opacity-90 disabled:opacity-50"
                          style={{ background: "var(--apple-blue)" }}
                        >
                          {upgradeLoading
                            ? "Preparing…"
                            : "Upgrade to Pro · ₹299"}
                        </button>
                      )}
                    </div>

                    <div
                      className="h-px"
                      style={{ background: "var(--apple-hairline)" }}
                    />

                    <div className="flex items-center justify-between">
                      <button
                        type="button"
                        onClick={async () => {
                          await signOutUser();
                          setOpenPopover(null);
                          showToast("Signed out");
                        }}
                        className="text-[12px] font-medium cursor-pointer hover:opacity-75"
                        style={{ color: "var(--apple-red)" }}
                      >
                        Sign Out
                      </button>

                      {isGoogleCalendarConnected && (
                        <button
                          type="button"
                          onClick={() => {
                            disconnectGoogleCalendar();
                            showToast("Google Calendar disconnected");
                          }}
                          className="text-[11px] cursor-pointer hover:opacity-75"
                          style={{ color: "var(--apple-ink-tertiary)" }}
                        >
                          Unlink Calendar
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      {/* macOS Notification Center Style Reminder Banner */}
      {activeNotifTask && (
        <div
          id="mac-notification"
          className="fixed top-[66px] right-4 sm:right-6 z-50 w-[calc(100%-2rem)] max-w-[356px] notif-enter"
        >
          <div
            className="rounded-[20px] glass-surface p-3.5 space-y-3"
            style={{ boxShadow: "var(--apple-notif-shadow)" }}
          >
            <div className="flex items-start gap-3">
              <div
                className="h-10 w-10 rounded-[11px] flex items-center justify-center shrink-0 text-white"
                style={{
                  background:
                    "linear-gradient(180deg, #2c2c2e 0%, #141416 100%)",
                }}
              >
                <ZonedLogo size={22} monochrome />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-semibold tracking-[-0.01em]">
                    Zoned
                  </span>
                  <span
                    className="text-[11px]"
                    style={{ color: "var(--apple-ink-tertiary)" }}
                  >
                    now
                  </span>
                </div>
                <p className="text-[13px] font-medium mt-0.5 truncate">
                  {activeNotifTask.name}
                </p>
                <p
                  className="text-[12px] mt-0.5"
                  style={{ color: "var(--apple-ink-secondary)" }}
                >
                  {activeNotifTask.subtitle}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => {
                  const id = activeNotifTask.id;
                  setActiveNotifTask(null);
                  if (id && tasks.some((t) => t.id === id)) {
                    handleStartFocusForTask(id);
                  } else {
                    setFocusMode("timer");
                    switchTab("focus");
                  }
                }}
                className="press flex-1 py-1.5 rounded-lg text-[12px] font-medium text-white transition-opacity hover:opacity-90 cursor-pointer"
                style={{ background: "var(--apple-blue)" }}
              >
                Start Focus
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveNotifTask(null);
                  showToast("Snoozed for 5 minutes");
                }}
                className="px-3 py-1.5 rounded-lg text-[12px] font-medium transition-opacity hover:opacity-80 cursor-pointer"
                style={{
                  background: "var(--apple-bg-fill)",
                  color: "var(--apple-ink)",
                }}
              >
                Snooze 5m
              </button>
              <button
                type="button"
                onClick={() => setActiveNotifTask(null)}
                aria-label="Dismiss reminder"
                className="p-1.5 rounded-lg transition-opacity hover:opacity-70 cursor-pointer"
                style={{ color: "var(--apple-ink-tertiary)" }}
              >
                <svg
                  viewBox="0 0 16 16"
                  className="h-3.5 w-3.5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                >
                  <path d="M4 4l8 8M12 4l-8 8" strokeLinecap="round" />
                </svg>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Container */}
      <main className="flex-1 w-full max-w-[980px] mx-auto px-4 sm:px-8 pt-5 pb-24 sm:py-12 flex flex-col">
        {/* ==================== TAB 1: FOCUS ==================== */}
        {tab === "focus" && (
          <section
            key={`focus-${viewAnimKey}`}
            id="view-focus"
            className="view-enter flex-1 flex flex-col justify-between min-h-[calc(100dvh-154px)] sm:min-h-[520px]"
          >
            <div
              id="focus-stage"
              onMouseMove={handleFocusStageMouseMove}
              className={`focus-stage-inner flex-1 flex flex-col justify-between items-center text-center ${
                zen ? "zen-active" : ""
              } ${zenAwake ? "zen-awake" : ""}`}
            >
              {/* Top Segmented Mode Switch + Zen Button */}
              <div className="w-full flex items-center justify-between zen-fade">
                <div className="w-16" aria-hidden="true" />

                <div
                  id="focus-mode-seg"
                  className="inline-flex p-[3px] rounded-[10px]"
                  style={{ background: "var(--apple-bg-fill)" }}
                >
                  {(["clock", "timer"] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setFocusMode(m)}
                      className="px-4 py-1.5 sm:py-1 rounded-[8px] text-[13px] font-medium transition-all cursor-pointer capitalize"
                      style={{
                        background:
                          focusMode === m
                            ? "var(--apple-bg-elevated)"
                            : "transparent",
                        boxShadow:
                          focusMode === m ? "var(--apple-seg-shadow)" : "none",
                        color:
                          focusMode === m
                            ? "var(--apple-ink)"
                            : "var(--apple-ink-secondary)",
                      }}
                    >
                      {m}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  id="btn-zen-mode"
                  onClick={handleToggleZen}
                  className="text-[13px] font-medium transition-opacity hover:opacity-70 cursor-pointer w-16 text-right py-1"
                  style={{ color: "var(--apple-ink-secondary)" }}
                >
                  {zen ? "Exit Zen" : "Zen"}
                </button>
              </div>

              {/* Centerpiece Numerals */}
              <div
                id="focus-hero-digits"
                className="my-auto py-8 sm:py-12 w-full flex flex-col items-center justify-center"
              >
                {focusMode === "clock" ? (
                  <div className="space-y-3 w-full">
                    <div
                      id="clock-digits"
                      className={`hero-digits-enter ${clockStyle} tabular-nums whitespace-nowrap text-[clamp(2.55rem,11.8vw,7.25rem)] leading-none select-none`}
                    >
                      <span>{mounted ? liveClockParts.digits : "09:00:00"}</span>
                      {(mounted ? liveClockParts.period : "AM") && (
                        <span
                          className="ml-1.5 sm:ml-2.5 text-[0.36em] font-medium tracking-[0.02em] align-baseline"
                          style={{ color: "var(--apple-ink-secondary)" }}
                        >
                          {mounted ? liveClockParts.period : "AM"}
                        </span>
                      )}
                    </div>
                    <p
                      className="text-[15px] sm:text-[17px] font-normal tracking-[-0.01em]"
                      style={{ color: "var(--apple-ink-secondary)" }}
                    >
                      {mounted ? liveClockDate : "Loading date…"}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-5 sm:space-y-6 w-full max-w-md">
                    <div className="zen-fade">
                      <select
                        aria-label="Active focus task"
                        value={activeTaskId}
                        onChange={(e) => setActiveTaskId(e.target.value)}
                        className="text-[16px] sm:text-[14px] font-medium px-3.5 py-1.5 rounded-full cursor-pointer max-w-[min(300px,calc(100vw-40px))] truncate"
                        style={{
                          background: "var(--apple-bg-fill)",
                          color: "var(--apple-ink)",
                        }}
                      >
                        {tasks.filter((t) => !t.completed).length > 0 ? (
                          tasks
                            .filter((t) => !t.completed)
                            .map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.name}
                              </option>
                            ))
                        ) : (
                          <option value="">General Focus Session</option>
                        )}
                      </select>
                    </div>

                    <div
                      id="timer-digits"
                      className={`hero-digits-enter ${clockStyle} tabular-nums whitespace-nowrap text-[clamp(2.7rem,12.5vw,7rem)] leading-none select-none`}
                    >
                      {formatHMS(elapsedSec)}
                    </div>

                    <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3 pt-2 zen-fade">
                      <button
                        type="button"
                        onClick={handleToggleTimer}
                        className="press px-7 py-2.5 rounded-full text-[15px] font-medium text-white transition-all hover:opacity-90 cursor-pointer"
                        style={{
                          background: running
                            ? "var(--apple-ink)"
                            : "var(--apple-blue)",
                        }}
                      >
                        {running
                          ? "Pause"
                          : elapsedSec > 0
                            ? "Resume"
                            : "Start"}
                      </button>

                      {elapsedSec > 0 && (
                        <>
                          <button
                            type="button"
                            onClick={handleSaveSession}
                            className="press px-5 py-2.5 rounded-full text-[14px] font-medium transition-opacity hover:opacity-80 cursor-pointer"
                            style={{
                              background: "var(--apple-bg-fill)",
                              color: "var(--apple-ink)",
                            }}
                          >
                            Save Session
                          </button>
                          <button
                            type="button"
                            onClick={handleResetTimer}
                            className="px-4 py-2.5 rounded-full text-[14px] font-medium transition-opacity hover:opacity-75 cursor-pointer"
                            style={{ color: "var(--apple-ink-secondary)" }}
                          >
                            Reset
                          </button>
                        </>
                      )}

                      {tasks.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setNoteOpen((v) => !v)}
                          className="px-4 py-2.5 rounded-full text-[13px] font-medium transition-opacity hover:opacity-75 cursor-pointer"
                          style={{ color: "var(--apple-blue)" }}
                        >
                          {noteOpen ? "Close Note" : "+ Note"}
                        </button>
                      )}
                    </div>

                    {noteOpen && (
                      <div
                        className="composer-enter zen-fade rounded-2xl p-3 flex items-center gap-2 text-left"
                        style={{
                          background: "var(--apple-bg-elevated)",
                          boxShadow:
                            "0 0 0 0.5px var(--apple-hairline-strong)",
                        }}
                      >
                        <input
                          type="text"
                          value={noteText}
                          maxLength={300}
                          onChange={(e) => setNoteText(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") handleSaveNote();
                          }}
                          placeholder="Add a quick note to this task…"
                          className="flex-1 min-w-0 bg-transparent text-[16px] sm:text-[13px] focus:outline-none focus-visible:!outline-none px-1.5"
                          style={{ color: "var(--apple-ink)" }}
                        />
                        <button
                          type="button"
                          onClick={handleSaveNote}
                          className="press px-4 py-2 sm:py-1.5 rounded-full text-[13px] sm:text-[12px] font-semibold text-white cursor-pointer shrink-0"
                          style={{ background: "var(--apple-blue)" }}
                        >
                          Save
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Quiet Up-Next Footer */}
              <div
                className="w-full flex flex-wrap items-center justify-between gap-2.5 pt-3.5 sm:pt-4 border-t text-[13px] zen-fade"
                style={{ borderColor: "var(--apple-hairline)" }}
              >
                <div id="focus-up-next" className="text-left min-w-0">
                  {upNextTask ? (
                    <span>
                      <span style={{ color: "var(--apple-ink-secondary)" }}>
                        Up next ·{" "}
                      </span>
                      <span className="font-medium">{upNextTask.name}</span>
                      <span style={{ color: "var(--apple-ink-secondary)" }}>
                        {" "}
                        at {formatClockTime(upNextTask.startTime, timeFormat)}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleStartFocusForTask(upNextTask.id)}
                        className="ml-2 font-medium hover:underline cursor-pointer"
                        style={{ color: "var(--apple-blue)" }}
                      >
                        Start
                      </button>
                    </span>
                  ) : (
                    <span style={{ color: "var(--apple-ink-secondary)" }}>
                      No upcoming tasks scheduled.{" "}
                      <button
                        type="button"
                        onClick={() => switchTab("schedule")}
                        className="font-medium hover:underline cursor-pointer"
                        style={{ color: "var(--apple-blue)" }}
                      >
                        Plan a block
                      </button>
                    </span>
                  )}
                </div>

                <div
                  className="shrink-0"
                  style={{ color: "var(--apple-ink-secondary)" }}
                >
                  Today ·{" "}
                  <span
                    className="tabular-nums font-medium"
                    style={{ color: "var(--apple-ink)" }}
                  >
                    {formatHumanSeconds(todayFocusTotalSec)}
                  </span>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* ==================== TAB 2: SCHEDULE ==================== */}
        {tab === "schedule" && (
          <section
            key={`schedule-${viewAnimKey}`}
            id="view-schedule"
            className="view-enter max-w-[680px] w-full mx-auto space-y-7"
          >
            {/* Editorial Header */}
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p
                  className="text-[13px] font-medium"
                  style={{ color: "var(--apple-ink-secondary)" }}
                >
                  {mounted ? scheduleDateKicker : "Today"}
                </p>
                <h1 className="sf-display text-[34px] sm:text-[40px] font-semibold leading-[1.08] mt-1">
                  {mounted ? scheduleHeading : "Today"}
                </h1>
              </div>

              <div className="flex items-center gap-4 pb-1">
                <button
                  type="button"
                  id="btn-test-alert"
                  onClick={handlePreviewNotification}
                  className="text-[13px] font-medium transition-opacity hover:opacity-70 cursor-pointer"
                  style={{ color: "var(--apple-ink-secondary)" }}
                >
                  Test Alert
                </button>
                <button
                  type="button"
                  id="btn-new-task"
                  onClick={() => setComposerOpen(true)}
                  className="press px-4 py-1.5 rounded-full text-[13px] font-medium text-white transition-all hover:opacity-90 cursor-pointer flex items-center gap-1"
                  style={{ background: "var(--apple-blue)" }}
                >
                  <svg
                    viewBox="0 0 16 16"
                    className="h-3.5 w-3.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path d="M8 3.25v9.5M3.25 8h9.5" strokeLinecap="round" />
                  </svg>
                  <span>New Task</span>
                </button>
              </div>
            </div>

            {/* iOS Calendar Borderless 7-Day Strip */}
            <div
              id="ios-day-strip"
              className="grid grid-cols-7 py-2 border-y"
              style={{ borderColor: "var(--apple-hairline)" }}
            >
              {Array.from({ length: 7 }, (_, i) => {
                const dt = addDays(nowDate, i);
                const key = toDateKey(dt);
                const isSelected = key === activeSelectedDate;
                const isToday = key === todayKey;
                const hasPending = tasks.some(
                  (t) => t.date === key && !t.completed
                );
                const weekday = mounted
                  ? dt.toLocaleDateString(undefined, { weekday: "narrow" })
                  : ["W", "T", "F", "S", "S", "M", "T"][i];
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setSelectedDate(key);
                      setRowAnimKey((k) => k + 1);
                    }}
                    className="flex flex-col items-center gap-1.5 py-1.5 cursor-pointer group"
                  >
                    <span
                      className="text-[11px] font-medium"
                      style={{
                        color: isToday
                          ? "var(--apple-blue)"
                          : "var(--apple-ink-tertiary)",
                      }}
                    >
                      {weekday}
                    </span>
                    <span
                      className="h-9 w-9 rounded-full flex items-center justify-center text-[15px] tabular-nums transition-all"
                      style={{
                        background: isSelected
                          ? "var(--apple-blue)"
                          : "transparent",
                        color: isSelected
                          ? "#ffffff"
                          : isToday
                            ? "var(--apple-blue)"
                            : "var(--apple-ink)",
                        fontWeight: isSelected || isToday ? 600 : 400,
                      }}
                    >
                      {dt.getDate()}
                    </span>
                    <span
                      className="h-1 w-1 rounded-full"
                      style={{
                        background: hasPending
                          ? isSelected
                            ? "var(--apple-blue)"
                            : "var(--apple-ink-tertiary)"
                          : "transparent",
                      }}
                    />
                  </button>
                );
              })}
            </div>

            {/* Inline Task Composer */}
            {composerOpen && (
              <div
                id="inline-composer"
                className="composer-enter rounded-2xl p-4 sm:p-5 space-y-4"
                style={{
                  background: "var(--apple-bg-elevated)",
                  boxShadow: "0 0 0 0.5px var(--apple-hairline-strong)",
                }}
              >
                <input
                  id="input-task-title"
                  type="text"
                  autoFocus
                  maxLength={140}
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void handleCreateTask();
                  }}
                  placeholder="Task title"
                  className="w-full bg-transparent text-[16px] font-medium focus:outline-none focus-visible:!outline-none pb-2.5 border-b"
                  style={{
                    color: "var(--apple-ink)",
                    borderColor: "var(--apple-hairline)",
                  }}
                />

                <div className="space-y-4">
                  <div
                    className="grid grid-cols-1 sm:grid-cols-2 sm:gap-x-6 sm:gap-y-3 divide-y sm:divide-y-0 text-[14px] sm:text-[13px]"
                    style={{ borderColor: "var(--apple-hairline)" }}
                  >
                    <label
                      className="flex items-center justify-between gap-3 py-2.5 sm:py-0"
                      style={{
                        color: "var(--apple-ink-secondary)",
                        borderColor: "var(--apple-hairline)",
                      }}
                    >
                      <span>Time</span>
                      <input
                        type="time"
                        value={newTime}
                        onChange={(e) => setNewTime(e.target.value)}
                        className="rounded-lg px-2.5 py-1 text-[16px] sm:text-[13px] font-medium tabular-nums cursor-pointer"
                        style={{
                          background: "var(--apple-bg-fill)",
                          color: "var(--apple-ink)",
                        }}
                      />
                    </label>

                    <label
                      className="flex items-center justify-between gap-3 py-2.5 sm:py-0"
                      style={{
                        color: "var(--apple-ink-secondary)",
                        borderColor: "var(--apple-hairline)",
                      }}
                    >
                      <span>Duration</span>
                      <select
                        value={newDuration}
                        onChange={(e) => setNewDuration(Number(e.target.value))}
                        className="rounded-lg px-2.5 py-1 text-[16px] sm:text-[13px] font-medium cursor-pointer"
                        style={{
                          background: "var(--apple-bg-fill)",
                          color: "var(--apple-ink)",
                        }}
                      >
                        <option value={15}>15 min</option>
                        <option value={30}>30 min</option>
                        <option value={45}>45 min</option>
                        <option value={60}>1 hr</option>
                        <option value={90}>1.5 hr</option>
                        <option value={120}>2 hr</option>
                      </select>
                    </label>

                    <div
                      className="flex items-center justify-between gap-3 py-2.5 sm:py-0"
                      style={{ borderColor: "var(--apple-hairline)" }}
                    >
                      <span style={{ color: "var(--apple-ink-secondary)" }}>
                        Remind 10m before
                      </span>
                      <button
                        type="button"
                        data-on={String(composerRemind)}
                        onClick={() => setComposerRemind((v) => !v)}
                        aria-label="Toggle reminder for new task"
                        className="ios-switch"
                        style={{
                          background: composerRemind
                            ? "var(--apple-green)"
                            : "var(--apple-bg-fill)",
                        }}
                      />
                    </div>

                    <div
                      className="flex items-center justify-between gap-3 pt-2.5 pb-0.5 sm:py-0"
                      style={{ borderColor: "var(--apple-hairline)" }}
                    >
                      <span style={{ color: "var(--apple-ink-secondary)" }}>
                        Google Calendar
                      </span>
                      <button
                        type="button"
                        data-on={String(
                          Boolean(
                            user && isGoogleCalendarConnected && composerGCal
                          )
                        )}
                        onClick={() => {
                          if (!user || !isGoogleCalendarConnected) {
                            openConnectCalendarSheet();
                            return;
                          }
                          setComposerGCal((v) => !v);
                        }}
                        aria-label="Toggle Google Calendar sync for new task"
                        className="ios-switch"
                        style={{
                          background:
                            user && isGoogleCalendarConnected && composerGCal
                              ? "var(--apple-green)"
                              : "var(--apple-bg-fill)",
                        }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setComposerOpen(false);
                        setNewTitle("");
                      }}
                      className="flex-1 sm:flex-initial py-2 sm:py-1.5 px-4 rounded-full text-[14px] sm:text-[13px] font-medium cursor-pointer"
                      style={{
                        background: "var(--apple-bg-fill)",
                        color: "var(--apple-ink-secondary)",
                      }}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCreateTask()}
                      className="press flex-1 sm:flex-initial py-2 sm:py-1.5 px-5 rounded-full text-[14px] sm:text-[13px] font-semibold text-white cursor-pointer"
                      style={{ background: "var(--apple-blue)" }}
                    >
                      Add Task
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Apple Inset-Grouped Timetable Surface */}
            <div
              id="timetable-card"
              className="rounded-2xl overflow-hidden transition-colors"
              style={{
                background: "var(--apple-bg-elevated)",
                boxShadow: "0 0 0 0.5px var(--apple-hairline)",
              }}
            >
              {dayTasks.length === 0 ? (
                <div className="py-14 px-6 text-center space-y-2">
                  <p className="text-[15px] font-medium">No tasks scheduled</p>
                  <p
                    className="text-[13px]"
                    style={{ color: "var(--apple-ink-secondary)" }}
                  >
                    Add a time block to get a gentle reminder 10 minutes before
                    it starts.
                  </p>
                </div>
              ) : (
                dayTasks.map((t, idx) => {
                  const endHHMM = addMinsToHHMM(t.startTime, t.durationMin);
                  const isLast = idx === dayTasks.length - 1;
                  const trackedSec = Math.round(getTaskTotalMs(t) / 1000);
                  return (
                    <div
                      key={`${t.id}-${rowAnimKey}`}
                      className="task-row row-enter relative px-4 sm:px-5 py-3.5 flex items-start sm:items-center gap-3 sm:gap-3.5 transition-colors"
                      style={{ animationDelay: `${idx * 45}ms` }}
                    >
                      {/* iOS Reminders Circle Checkbox */}
                      <button
                        type="button"
                        onClick={() => handleToggleTaskDone(t.id)}
                        aria-label={`Complete ${t.name}`}
                        className="mt-0.5 sm:mt-0 h-[22px] w-[22px] rounded-full border-[1.5px] flex items-center justify-center shrink-0 transition-all cursor-pointer"
                        style={{
                          borderColor: t.completed
                            ? "var(--apple-blue)"
                            : "var(--apple-ink-tertiary)",
                          background: t.completed
                            ? "var(--apple-blue)"
                            : "transparent",
                          color: "#ffffff",
                        }}
                      >
                        {t.completed && (
                          <svg
                            viewBox="0 0 14 14"
                            className="h-3 w-3"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2.2"
                          >
                            <path
                              d="M2.8 7.3L5.6 10l5.6-6"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                        )}
                      </button>

                      {/* Responsive Two-Tier Mobile / Single-Row Desktop Body */}
                      <div className="flex-1 min-w-0 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-3">
                        {/* Title + Metadata */}
                        <div className="flex-1 min-w-0">
                          <div
                            className="text-[15px] font-medium tracking-[-0.015em] leading-snug line-clamp-2 sm:truncate transition-opacity"
                            style={{
                              color: t.completed
                                ? "var(--apple-ink-tertiary)"
                                : "var(--apple-ink)",
                              textDecoration: t.completed
                                ? "line-through"
                                : "none",
                            }}
                          >
                            {t.name}
                          </div>
                          <div
                            className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-1 sm:mt-0.5 text-[12px] tabular-nums"
                            style={{ color: "var(--apple-ink-secondary)" }}
                          >
                            <span className="whitespace-nowrap">
                              {formatClockTime(t.startTime, timeFormat)} –{" "}
                              {formatClockTime(endHHMM, timeFormat)}
                            </span>
                            <span style={{ color: "var(--apple-ink-tertiary)" }}>
                              ·
                            </span>
                            <span
                              className="inline-flex items-center gap-1 whitespace-nowrap"
                              style={{
                                color:
                                  t.remind && !t.completed
                                    ? "var(--apple-ink-secondary)"
                                    : "var(--apple-ink-tertiary)",
                              }}
                            >
                              <svg
                                viewBox="0 0 16 16"
                                className="h-3 w-3 shrink-0"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="1.45"
                              >
                                <path
                                  d="M4.2 6.5a3.8 3.8 0 0 1 7.6 0c0 2.5.9 3.6 1.4 4.2H2.8c.5-.6 1.4-1.7 1.4-4.2Z"
                                  strokeLinejoin="round"
                                />
                                <path
                                  d="M6.6 12.7a1.5 1.5 0 0 0 2.8 0"
                                  strokeLinecap="round"
                                />
                                {!t.remind && (
                                  <path
                                    d="M2.5 2.5l11 11"
                                    strokeLinecap="round"
                                  />
                                )}
                              </svg>
                              <span>{t.remind ? "10m alert" : "Muted"}</span>
                            </span>

                            {trackedSec > 0 && (
                              <>
                                <span
                                  style={{ color: "var(--apple-ink-tertiary)" }}
                                >
                                  ·
                                </span>
                                <span className="whitespace-nowrap">
                                  {formatHumanSeconds(trackedSec)} focused
                                </span>
                              </>
                            )}

                            {t.gcalSynced && (
                              <>
                                <span
                                  style={{ color: "var(--apple-ink-tertiary)" }}
                                >
                                  ·
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setPreviewEventTaskId(t.id)}
                                  className="inline-flex items-center gap-1 hover:underline cursor-pointer whitespace-nowrap"
                                  style={{ color: "var(--apple-blue)" }}
                                >
                                  <svg
                                    viewBox="0 0 16 16"
                                    className="h-3 w-3 shrink-0"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="1.5"
                                    aria-hidden="true"
                                  >
                                    <rect
                                      x="2.25"
                                      y="3.25"
                                      width="11.5"
                                      height="10.5"
                                      rx="2.1"
                                    />
                                    <path
                                      d="M2.25 6.5h11.5M5.5 2v2.3M10.5 2v2.3"
                                      strokeLinecap="round"
                                    />
                                    <path
                                      d="M5.7 10.1l1.55 1.55 3.1-3.1"
                                      strokeLinecap="round"
                                      strokeLinejoin="round"
                                    />
                                  </svg>
                                  <span>Synced</span>
                                </button>
                              </>
                            )}
                          </div>
                        </div>

                        {/* Actions Bar */}
                        <div className="flex items-center justify-between sm:justify-end gap-1.5 sm:gap-2 shrink-0 pt-0.5 sm:pt-0">
                          <div className="flex items-center gap-1 sm:gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleTaskCalendarAction(t)}
                              title={
                                t.gcalSynced
                                  ? "Synced · View Google Calendar event"
                                  : "Add to Google Calendar"
                              }
                              aria-label={
                                t.gcalSynced
                                  ? "View Google Calendar event"
                                  : "Add to Google Calendar"
                              }
                              className="row-secondary p-2 sm:p-1.5 rounded-full transition-opacity hover:opacity-70 cursor-pointer"
                              style={{
                                color: t.gcalSynced
                                  ? "var(--apple-blue)"
                                  : "var(--apple-ink-secondary)",
                              }}
                            >
                              <svg
                                viewBox="0 0 16 16"
                                className="h-4 w-4"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="1.45"
                                aria-hidden="true"
                              >
                                <rect
                                  x="2.25"
                                  y="3.25"
                                  width="11.5"
                                  height="10.5"
                                  rx="2.1"
                                />
                                <path
                                  d="M2.25 6.5h11.5M5.5 2v2.3M10.5 2v2.3"
                                  strokeLinecap="round"
                                />
                                {t.gcalSynced ? (
                                  <path
                                    d="M5.7 10.1l1.55 1.55 3.1-3.1"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                  />
                                ) : (
                                  <path
                                    d="M8 8.3v3.4M6.3 10h3.4"
                                    strokeLinecap="round"
                                  />
                                )}
                              </svg>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleToggleTaskRemind(t.id)}
                              title={
                                t.remind ? "Mute reminder" : "Enable reminder"
                              }
                              aria-label={
                                t.remind ? "Mute reminder" : "Enable reminder"
                              }
                              className="row-secondary p-2 sm:p-1.5 rounded-full transition-opacity hover:opacity-70 cursor-pointer"
                              style={{ color: "var(--apple-ink-secondary)" }}
                            >
                              <svg
                                viewBox="0 0 16 16"
                                className="h-4 w-4"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="1.45"
                              >
                                <path
                                  d="M4.2 6.5a3.8 3.8 0 0 1 7.6 0c0 2.5.9 3.6 1.4 4.2H2.8c.5-.6 1.4-1.7 1.4-4.2Z"
                                  strokeLinejoin="round"
                                />
                                <path
                                  d="M6.6 12.7a1.5 1.5 0 0 0 2.8 0"
                                  strokeLinecap="round"
                                />
                                {!t.remind && (
                                  <path
                                    d="M2.5 2.5l11 11"
                                    strokeLinecap="round"
                                  />
                                )}
                              </svg>
                            </button>

                            <button
                              type="button"
                              onClick={() => void handleRemoveTask(t.id)}
                              title="Delete task"
                              aria-label={`Delete ${t.name}`}
                              className="row-secondary p-2 sm:p-1.5 rounded-full transition-opacity hover:opacity-70 cursor-pointer sm:order-last"
                              style={{ color: "var(--apple-ink-tertiary)" }}
                            >
                              <svg
                                viewBox="0 0 16 16"
                                className="h-3.5 w-3.5"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="1.5"
                              >
                                <path
                                  d="M4 4l8 8M12 4l-8 8"
                                  strokeLinecap="round"
                                />
                              </svg>
                            </button>
                          </div>

                          {!t.completed && (
                            <button
                              type="button"
                              onClick={() => handleStartFocusForTask(t.id)}
                              className="press px-3.5 py-1.5 sm:py-1 rounded-full text-[13px] font-medium transition-colors cursor-pointer"
                              style={{
                                background: "var(--apple-blue-soft)",
                                color: "var(--apple-blue)",
                              }}
                            >
                              Start
                            </button>
                          )}
                        </div>
                      </div>

                      {!isLast && (
                        <div
                          className="absolute bottom-0 right-0 left-[50px] sm:left-[54px] h-px"
                          style={{ background: "var(--apple-hairline)" }}
                        />
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Quiet Bottom Footer: Inline Add Trigger + Google Calendar Sync Status */}
            <div className="flex flex-wrap items-center justify-between gap-3 px-2">
              {!composerOpen && (
                <button
                  type="button"
                  id="quiet-add-trigger"
                  onClick={() => setComposerOpen(true)}
                  className="text-left py-1.5 text-[14px] font-medium inline-flex items-center gap-2 transition-opacity hover:opacity-75 cursor-pointer"
                  style={{ color: "var(--apple-blue)" }}
                >
                  <svg
                    viewBox="0 0 18 18"
                    className="h-4 w-4"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                  >
                    <circle cx="9" cy="9" r="7.5" />
                    <path d="M9 5.5v7M5.5 9h7" strokeLinecap="round" />
                  </svg>
                  <span>Add to timetable</span>
                </button>
              )}

              <button
                type="button"
                id="btn-gcal-status"
                onClick={() => {
                  if (!user || !isGoogleCalendarConnected) {
                    openConnectCalendarSheet();
                  } else {
                    setOpenPopover("account");
                  }
                }}
                className="ml-auto py-1.5 text-[13px] font-medium inline-flex items-center gap-2 transition-opacity hover:opacity-75 cursor-pointer"
                style={{ color: "var(--apple-ink-secondary)" }}
              >
                {user && isGoogleCalendarConnected ? (
                  <>
                    <span
                      className="h-2 w-2 rounded-full shrink-0"
                      style={{ background: "var(--apple-green)" }}
                    />
                    <span>
                      Google Calendar synced
                      {syncedUpcomingCount ? ` (${syncedUpcomingCount})` : ""}
                      {user.email ? ` · ${user.email}` : ""}
                    </span>
                  </>
                ) : (
                  <>
                    <svg
                      viewBox="0 0 16 16"
                      className="h-3.5 w-3.5 shrink-0"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      aria-hidden="true"
                    >
                      <rect
                        x="2.25"
                        y="3.25"
                        width="11.5"
                        height="10.5"
                        rx="2.2"
                      />
                      <path
                        d="M2.25 6.5h11.5M5.5 2v2.4M10.5 2v2.4"
                        strokeLinecap="round"
                      />
                    </svg>
                    <span>
                      {user
                        ? "Enable Google Calendar sync"
                        : "Sync with Google Calendar"}
                    </span>
                  </>
                )}
              </button>
            </div>
          </section>
        )}

        {/* ==================== TAB 3: INSIGHTS ==================== */}
        {tab === "insights" && (
          <section
            key={`insights-${viewAnimKey}`}
            id="view-insights"
            className="view-enter max-w-[680px] w-full mx-auto space-y-7"
          >
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p
                  className="text-[13px] font-medium"
                  style={{ color: "var(--apple-ink-secondary)" }}
                >
                  Focus Summary
                </p>
                <h1 className="sf-display text-[34px] sm:text-[40px] font-semibold leading-[1.08] mt-1">
                  Insights
                </h1>
              </div>

              <div
                id="insights-period-seg"
                className="inline-flex p-[3px] rounded-[10px]"
                style={{ background: "var(--apple-bg-fill)" }}
              >
                {(
                  [
                    { id: "7d", label: "Week" },
                    { id: "30d", label: "Month" },
                    { id: "all", label: "All Time" },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setPeriod(item.id)}
                    className="px-3.5 py-1 rounded-[8px] text-[12px] font-medium transition-all cursor-pointer"
                    style={{
                      background:
                        period === item.id
                          ? "var(--apple-bg-elevated)"
                          : "transparent",
                      boxShadow:
                        period === item.id ? "var(--apple-seg-shadow)" : "none",
                      color:
                        period === item.id
                          ? "var(--apple-ink)"
                          : "var(--apple-ink-secondary)",
                    }}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 3 Clean Metric Cards — 2-up on mobile, 3-up on sm+ */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-3.5">
              <div
                className="rounded-2xl p-4 sm:p-5"
                style={{
                  background: "var(--apple-bg-elevated)",
                  boxShadow: "0 0 0 0.5px var(--apple-hairline)",
                }}
              >
                <p
                  className="text-[12px] font-medium"
                  style={{ color: "var(--apple-ink-secondary)" }}
                >
                  Total Focus
                </p>
                <p
                  id="ins-total"
                  className="sf-display text-[24px] sm:text-[28px] font-semibold tabular-nums mt-1"
                >
                  {formatHumanSeconds(animatedTotalSec)}
                </p>
              </div>
              <div
                className="rounded-2xl p-4 sm:p-5"
                style={{
                  background: "var(--apple-bg-elevated)",
                  boxShadow: "0 0 0 0.5px var(--apple-hairline)",
                }}
              >
                <p
                  className="text-[12px] font-medium"
                  style={{ color: "var(--apple-ink-secondary)" }}
                >
                  Sessions
                </p>
                <p className="sf-display text-[24px] sm:text-[28px] font-semibold tabular-nums mt-1">
                  {insights.totalSessions}
                </p>
              </div>
              <div
                className="col-span-2 sm:col-span-1 rounded-2xl p-4 sm:p-5"
                style={{
                  background: "var(--apple-bg-elevated)",
                  boxShadow: "0 0 0 0.5px var(--apple-hairline)",
                }}
              >
                <p
                  className="text-[12px] font-medium"
                  style={{ color: "var(--apple-ink-secondary)" }}
                >
                  Top Task
                </p>
                <p className="text-[16px] font-semibold mt-1.5 sm:mt-2 truncate">
                  {insights.topTaskName}
                </p>
              </div>
            </div>

            {/* Screen Time Bar Chart */}
            <div
              id="ins-chart-card"
              className="rounded-2xl p-4 sm:p-6 space-y-4"
              style={{
                background: "var(--apple-bg-elevated)",
                boxShadow: "0 0 0 0.5px var(--apple-hairline)",
              }}
            >
              <div className="flex items-center justify-between">
                <h2 className="text-[15px] font-semibold">Daily Focus</h2>
                <span
                  className="text-[12px]"
                  style={{ color: "var(--apple-ink-secondary)" }}
                >
                  Minutes per period
                </span>
              </div>

              <div id="ins-chart" className="w-full pt-1">
                <svg
                  viewBox={`0 0 ${chartGeometry.totalW} ${
                    chartGeometry.chartH + 4
                  }`}
                  className="w-full h-auto overflow-visible"
                >
                  <line
                    x1={0}
                    y1={chartGeometry.midY}
                    x2={chartGeometry.totalW}
                    y2={chartGeometry.midY}
                    stroke="var(--apple-hairline)"
                    strokeDasharray="3 3"
                  />
                  <line
                    x1={0}
                    y1={chartGeometry.chartH - 24}
                    x2={chartGeometry.totalW}
                    y2={chartGeometry.chartH - 24}
                    stroke="var(--apple-hairline)"
                  />
                  {chartGeometry.series.map((d, i) => {
                    const h = Math.max(
                      4,
                      Math.round(
                        (d.mins / chartGeometry.maxVal) *
                          (chartGeometry.chartH - 34)
                      )
                    );
                    const x =
                      chartGeometry.padX +
                      i * (chartGeometry.barW + chartGeometry.gap);
                    const y = chartGeometry.chartH - 24 - h;
                    const isLast = i === chartGeometry.series.length - 1;
                    return (
                      <g key={`${period}-${d.label}-${i}`}>
                        <rect
                          className="bar-grow"
                          style={{ animationDelay: `${100 + i * 55}ms` }}
                          x={x}
                          y={y}
                          width={chartGeometry.barW}
                          height={h}
                          rx={6}
                          fill="var(--apple-blue)"
                          opacity={
                            d.mins === 0 ? 0.14 : isLast ? 1 : 0.36
                          }
                        />
                        <text
                          x={x + chartGeometry.barW / 2}
                          y={chartGeometry.chartH - 3}
                          textAnchor="middle"
                          fontSize={13.5}
                          fontWeight={isLast ? 600 : 400}
                          fill="var(--apple-ink-secondary)"
                        >
                          {d.label}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            </div>

            {/* Inset-Grouped Task Breakdown + Report Export */}
            <div id="ins-breakdown-section" className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                <h2
                  className="text-[13px] font-semibold"
                  style={{ color: "var(--apple-ink-secondary)" }}
                >
                  Most Focused
                </h2>

                <div className="flex items-center gap-3 text-[12.5px] sm:text-[12px] font-medium">
                  <button
                    type="button"
                    disabled={exportingFormat !== null}
                    onClick={async () => {
                      setExportingFormat("pdf");
                      try {
                        await exportFocusReport(insights, period, "pdf");
                        showToast("Downloaded PDF focus report");
                      } catch {
                        showToast("Unable to generate PDF report");
                      } finally {
                        setExportingFormat(null);
                      }
                    }}
                    className="py-1 cursor-pointer hover:opacity-75 transition-opacity disabled:opacity-50"
                    style={{ color: "var(--apple-blue)" }}
                  >
                    {exportingFormat === "pdf" ? "Exporting…" : "Export PDF"}
                  </button>
                  <span style={{ color: "var(--apple-ink-tertiary)" }}>·</span>
                  <button
                    type="button"
                    disabled={exportingFormat !== null}
                    onClick={async () => {
                      setExportingFormat("docx");
                      try {
                        await exportFocusReport(insights, period, "docx");
                        showToast("Downloaded Word focus report");
                      } catch {
                        showToast("Unable to generate Word report");
                      } finally {
                        setExportingFormat(null);
                      }
                    }}
                    className="py-1 cursor-pointer hover:opacity-75 transition-opacity disabled:opacity-50"
                    style={{ color: "var(--apple-blue)" }}
                  >
                    {exportingFormat === "docx" ? "Exporting…" : "Export Word"}
                  </button>
                </div>
              </div>

              <div
                id="ins-breakdown"
                className="rounded-2xl overflow-hidden"
                style={{
                  background: "var(--apple-bg-elevated)",
                  boxShadow: "0 0 0 0.5px var(--apple-hairline)",
                }}
              >
                {insights.breakdown.length === 0 ? (
                  <div
                    className="py-10 px-6 text-center text-[13px]"
                    style={{ color: "var(--apple-ink-secondary)" }}
                  >
                    Complete a focus timer session to see your task breakdown
                    here.
                  </div>
                ) : (
                  insights.breakdown.map((item, idx) => {
                    const isLast = idx === insights.breakdown.length - 1;
                    return (
                      <div
                        key={item.id}
                        className="relative px-4 sm:px-5 py-3.5 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-3 text-[14px]">
                          <span className="font-medium truncate">
                            {item.name}
                          </span>
                          <span
                            className="tabular-nums text-[13px] shrink-0"
                            style={{ color: "var(--apple-ink-secondary)" }}
                          >
                            {formatHumanSeconds(item.seconds)}
                          </span>
                        </div>
                        <div
                          className="w-full h-[5px] rounded-full overflow-hidden"
                          style={{ background: "var(--apple-bg-fill)" }}
                        >
                          <div
                            className="h-full rounded-full fill-x"
                            style={{
                              width: `${Math.max(4, item.percent)}%`,
                              background: "var(--apple-blue)",
                              animationDelay: `${180 + idx * 70}ms`,
                            }}
                          />
                        </div>
                        {!isLast && (
                          <div
                            className="absolute bottom-0 right-0 left-4 sm:left-5 h-px"
                            style={{ background: "var(--apple-hairline)" }}
                          />
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </section>
        )}
      </main>

      {/* Native iOS Translucent Bottom Tab Bar (Mobile < 640px) */}
      <nav
        id="mobile-bottom-tabs"
        aria-label="Mobile workspace navigation"
        className={`sm:hidden fixed bottom-0 inset-x-0 z-40 glass-bar border-t safe-bottom-tabs transition-opacity duration-300 ${
          zen && !zenAwake && tab === "focus"
            ? "opacity-0 pointer-events-none"
            : "opacity-100"
        }`}
        style={{ borderColor: "var(--apple-hairline)" }}
      >
        <div className="grid grid-cols-3 h-[56px] max-w-md mx-auto px-2">
          <button
            type="button"
            id="mobile-nav-focus"
            onClick={() => switchTab("focus")}
            aria-current={tab === "focus" ? "page" : undefined}
            className="flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors"
            style={{
              color:
                tab === "focus"
                  ? "var(--apple-blue)"
                  : "var(--apple-ink-secondary)",
            }}
          >
            <svg
              viewBox="0 0 22 22"
              className="h-[21px] w-[21px]"
              fill="none"
              stroke="currentColor"
              strokeWidth={tab === "focus" ? "1.9" : "1.55"}
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="8" />
              <path
                d="M11 6.75V11l2.8 1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span className="text-[11px] font-medium tracking-[-0.01em]">
              Focus
            </span>
          </button>

          <button
            type="button"
            id="mobile-nav-schedule"
            onClick={() => switchTab("schedule")}
            aria-current={tab === "schedule" ? "page" : undefined}
            className="flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors"
            style={{
              color:
                tab === "schedule"
                  ? "var(--apple-blue)"
                  : "var(--apple-ink-secondary)",
            }}
          >
            <svg
              viewBox="0 0 22 22"
              className="h-[21px] w-[21px]"
              fill="none"
              stroke="currentColor"
              strokeWidth={tab === "schedule" ? "1.9" : "1.55"}
              aria-hidden="true"
            >
              <rect x="3.25" y="4.5" width="15.5" height="14" rx="2.75" />
              <path
                d="M3.25 8.75h15.5M7.5 2.75v3.25M14.5 2.75v3.25"
                strokeLinecap="round"
              />
            </svg>
            <span className="text-[11px] font-medium tracking-[-0.01em]">
              Schedule
            </span>
          </button>

          <button
            type="button"
            id="mobile-nav-insights"
            onClick={() => switchTab("insights")}
            aria-current={tab === "insights" ? "page" : undefined}
            className="flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors"
            style={{
              color:
                tab === "insights"
                  ? "var(--apple-blue)"
                  : "var(--apple-ink-secondary)",
            }}
          >
            <svg
              viewBox="0 0 22 22"
              className="h-[21px] w-[21px]"
              fill="none"
              stroke="currentColor"
              strokeWidth={tab === "insights" ? "1.9" : "1.55"}
              aria-hidden="true"
            >
              <path
                d="M5 17.25v-5.5M11 17.25V4.75M17 17.25v-8.5"
                strokeLinecap="round"
              />
            </svg>
            <span className="text-[11px] font-medium tracking-[-0.01em]">
              Insights
            </span>
          </button>
        </div>
      </nav>

      {/* Google Sign-In & Calendar Auto-Sync Sheet */}
      {gcalSheetOpen && (
        <div
          id="gcal-sheet"
          className="apple-sheet-wrap fixed inset-0 z-[58] flex items-end sm:items-center justify-center p-0 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="gcal-sheet-title"
        >
          <div
            className="apple-sheet-backdrop absolute inset-0"
            onClick={() => {
              if (!gcalConnecting) setGcalSheetOpen(false);
            }}
          />
          <div
            className="apple-sheet-card safe-bottom-sheet relative w-full sm:max-w-[404px] max-h-[88dvh] overflow-y-auto rounded-t-[26px] sm:rounded-[24px] px-6 pt-4 pb-6 sm:p-7 space-y-5"
            style={{
              background: "var(--apple-bg-elevated)",
              boxShadow: "var(--apple-popover-shadow)",
              color: "var(--apple-ink)",
            }}
          >
            <div
              aria-hidden="true"
              className="sm:hidden w-9 h-1 rounded-full mx-auto -mb-1"
              style={{ background: "var(--apple-hairline-strong)" }}
            />
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div
                  className="h-10 w-10 rounded-[12px] flex items-center justify-center shrink-0"
                  style={{ background: "var(--apple-bg-fill)" }}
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
                  <h3
                    id="gcal-sheet-title"
                    className="text-[18px] font-semibold tracking-[-0.02em]"
                  >
                    Connect Google Calendar
                  </h3>
                  <p
                    className="text-[13px]"
                    style={{ color: "var(--apple-ink-secondary)" }}
                  >
                    Uses your Firebase Google sign-in
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setGcalSheetOpen(false)}
                aria-label="Close"
                className="p-1.5 rounded-full hover:opacity-70 cursor-pointer"
                style={{ color: "var(--apple-ink-tertiary)" }}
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
              className="rounded-2xl p-3.5 space-y-3.5"
              style={{ background: "var(--apple-bg-fill)" }}
            >
              {user && (
                <>
                  <div className="flex items-center gap-3">
                    <div
                      className="h-9 w-9 rounded-full flex items-center justify-center text-[13px] font-semibold text-white shrink-0"
                      style={{ background: "var(--apple-blue)" }}
                    >
                      {accountDisplayName.slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-[14px] font-semibold truncate">
                        {user.displayName || accountDisplayName}
                      </p>
                      <p
                        className="text-[12px] truncate"
                        style={{ color: "var(--apple-ink-secondary)" }}
                      >
                        {user.email || "Signed in with Google"}
                      </p>
                    </div>
                  </div>
                  <div
                    className="h-px"
                    style={{ background: "var(--apple-hairline)" }}
                  />
                </>
              )}

              <div className="flex items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="text-[13px] font-medium">
                    Add tasks &amp; 10-min reminders
                  </p>
                  <p
                    className="text-[12px]"
                    style={{ color: "var(--apple-ink-secondary)" }}
                  >
                    Syncs directly to your primary Google Calendar
                  </p>
                </div>
                <button
                  type="button"
                  data-on={String(consentScope)}
                  onClick={() => setConsentScope((v) => !v)}
                  aria-label="Allow Google Calendar events permission"
                  className="ios-switch"
                  style={{
                    background: consentScope
                      ? "var(--apple-green)"
                      : "rgba(118,118,128,0.24)",
                  }}
                />
              </div>
            </div>

            {gcalSheetError && (
              <div
                className="rounded-xl px-3.5 py-2.5 text-[12px] leading-relaxed"
                style={{
                  background: "rgba(255, 59, 48, 0.10)",
                  color: "var(--apple-red)",
                }}
              >
                {gcalSheetError}
              </div>
            )}

            {isFirebaseReady ? (
              <div className="space-y-2.5 pt-1">
                <button
                  type="button"
                  disabled={gcalConnecting}
                  onClick={() => void handleConfirmGoogleConnect(true)}
                  className="press w-full py-3 sm:py-2.5 rounded-[12px] text-[15px] font-semibold text-white cursor-pointer disabled:opacity-50"
                  style={{ background: "var(--apple-blue)" }}
                >
                  {gcalConnecting
                    ? "Connecting…"
                    : consentScope
                      ? "Allow & Sync Calendar"
                      : "Continue with Google"}
                </button>
                {!user && consentScope && (
                  <button
                    type="button"
                    disabled={gcalConnecting}
                    onClick={() => void handleConfirmGoogleConnect(false)}
                    className="w-full py-1.5 text-[13px] font-medium cursor-pointer hover:opacity-75 transition-opacity"
                    style={{ color: "var(--apple-ink-secondary)" }}
                  >
                    Sign in without Calendar sync
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-3 pt-1">
                <p
                  className="text-[12px] leading-relaxed"
                  style={{ color: "var(--apple-ink-secondary)" }}
                >
                  Firebase client keys are configured via deployment environment
                  variables. You can also add any scheduled task directly using
                  the calendar icon on each row.
                </p>
                <button
                  type="button"
                  onClick={() => setGcalSheetOpen(false)}
                  className="press w-full py-3 sm:py-2.5 rounded-[12px] text-[14px] font-semibold text-white cursor-pointer"
                  style={{ background: "var(--apple-blue)" }}
                >
                  Got It
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Synced / Quick-Add Google Calendar Event Preview Modal */}
      {previewEventTask && (
        <div
          id="gcal-event-modal"
          className="apple-sheet-wrap fixed inset-0 z-[58] flex items-end sm:items-center justify-center p-0 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="gcal-ev-title"
        >
          <div
            className="apple-sheet-backdrop absolute inset-0"
            onClick={() => setPreviewEventTaskId(null)}
          />
          <div
            className="apple-sheet-card safe-bottom-sheet relative w-full sm:max-w-[392px] max-h-[88dvh] overflow-y-auto rounded-t-[26px] sm:rounded-[24px] px-6 pt-4 pb-6 sm:p-6 space-y-4"
            style={{
              background: "var(--apple-bg-elevated)",
              boxShadow: "var(--apple-popover-shadow)",
              color: "var(--apple-ink)",
            }}
          >
            <div
              aria-hidden="true"
              className="sm:hidden w-9 h-1 rounded-full mx-auto -mb-0.5"
              style={{ background: "var(--apple-hairline-strong)" }}
            />
            <div className="flex items-center justify-between gap-3">
              <span
                className="inline-flex items-center gap-1.5 text-[12px] font-semibold"
                style={{
                  color: previewEventTask.gcalSynced
                    ? "var(--apple-green)"
                    : "var(--apple-blue)",
                }}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{
                    background: previewEventTask.gcalSynced
                      ? "var(--apple-green)"
                      : "var(--apple-blue)",
                  }}
                />
                <span>
                  {previewEventTask.gcalSynced
                    ? "Synced to Google Calendar"
                    : "Google Calendar Event"}
                </span>
              </span>

              <button
                type="button"
                onClick={() => setPreviewEventTaskId(null)}
                aria-label="Close"
                className="p-1.5 rounded-full hover:opacity-70 cursor-pointer"
                style={{ color: "var(--apple-ink-tertiary)" }}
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

            <div className="space-y-1">
              <h3
                id="gcal-ev-title"
                className="text-[19px] font-semibold tracking-[-0.02em]"
              >
                {previewEventTask.name}
              </h3>
              <p
                className="text-[13px] tabular-nums"
                style={{ color: "var(--apple-ink-secondary)" }}
              >
                {previewEventTask.date} ·{" "}
                {formatClockTime(previewEventTask.startTime, timeFormat)} –{" "}
                {formatClockTime(
                  addMinsToHHMM(
                    previewEventTask.startTime,
                    previewEventTask.durationMin
                  ),
                  timeFormat
                )}{" "}
                ({formatDurationLabel(previewEventTask.durationMin)})
              </p>
            </div>

            <div
              className="rounded-2xl p-3.5 space-y-2.5 text-[13px]"
              style={{ background: "var(--apple-bg-fill)" }}
            >
              <div className="flex items-center justify-between gap-2">
                <span style={{ color: "var(--apple-ink-secondary)" }}>
                  Calendar
                </span>
                <span className="font-medium truncate max-w-[200px]">
                  {user?.email || "Primary Google Calendar"}
                </span>
              </div>
              <div
                className="h-px"
                style={{ background: "var(--apple-hairline)" }}
              />
              <div className="flex items-center justify-between gap-2">
                <span style={{ color: "var(--apple-ink-secondary)" }}>
                  Alert
                </span>
                <span className="font-medium">
                  {previewEventTask.remind
                    ? "10 minutes before"
                    : "No alert set"}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2.5 pt-1">
              <a
                href={
                  previewEventTask.gcalHtmlLink ||
                  buildGoogleCalendarTemplateUrl(previewEventTask, user?.email)
                }
                target="_blank"
                rel="noopener noreferrer"
                className="press flex-1 py-3 sm:py-2.5 rounded-[11px] text-[13px] font-semibold text-white text-center cursor-pointer"
                style={{ background: "var(--apple-blue)" }}
              >
                Open in Google Calendar ↗
              </a>

              {previewEventTask.gcalSynced && (
                <button
                  type="button"
                  onClick={() => void handleUnsyncTask(previewEventTask)}
                  className="px-3.5 py-3 sm:py-2.5 rounded-[11px] text-[13px] font-medium cursor-pointer hover:opacity-75"
                  style={{
                    background: "var(--apple-bg-fill)",
                    color: "var(--apple-ink-secondary)",
                  }}
                >
                  Unsync
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Welcome Sheet & Spotlight Section Guide */}
      <WelcomeSheet
        isOpen={welcomeOpen}
        onContinueWithTour={() => {
          setWelcomeOpen(false);
          setAutoTours(true);
          try {
            window.localStorage.setItem(WELCOME_SEEN_KEY, "1");
          } catch {
            // Ignore
          }
          window.setTimeout(() => {
            seenToursRef.current[tab] = true;
            setTourTab(tab);
          }, 320);
        }}
        onSkip={() => {
          setWelcomeOpen(false);
          setAutoTours(false);
          try {
            window.localStorage.setItem(WELCOME_SEEN_KEY, "1");
          } catch {
            // Ignore
          }
          showToast("Tap ? anytime for a quick section guide");
        }}
      />

      <SectionTour
        activeTab={tourTab}
        onClose={(completed) => {
          setTourTab(null);
          if (completed) {
            showToast("All set · Tap ? anytime for help");
          }
        }}
      />

      {/* Razorpay Pro Upgrade Modal */}
      <PaymentModal
        isOpen={showPaymentModal}
        onClose={() => {
          setShowPaymentModal(false);
          setRazorpayOrder(null);
          setUpgradeError("");
        }}
        onPaymentSuccess={handlePaymentSuccess}
        loading={upgradeLoading}
        error={upgradeError}
        orderId={razorpayOrder?.orderId}
        keyId={razorpayOrder?.keyId}
        userEmail={razorpayOrder?.userEmail}
        userName={razorpayOrder?.userName}
      />

      {/* Quiet Status Toast (sits above mobile bottom tab bar on phones) */}
      {toastMsg && (
        <div
          id="toast"
          role="status"
          aria-live="polite"
          className="toast-enter fixed bottom-[72px] sm:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full glass-surface text-[13px] font-medium max-w-[calc(100vw-2rem)] text-center"
          style={{
            boxShadow: "var(--apple-popover-shadow)",
            color: "var(--apple-ink)",
          }}
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}