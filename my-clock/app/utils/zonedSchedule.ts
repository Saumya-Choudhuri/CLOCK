import { getProgressStorageKey, readProgressData } from "./progressStorage";

export interface TaskSession {
  startTime: number;
  endTime: number | null;
  duration: number; // milliseconds
}

export interface TaskNote {
  id: string;
  description: string;
  duration: number; // milliseconds
  createdAt: number;
}

export interface ZonedTask {
  id: string;
  name: string;
  sessions: TaskSession[];
  notes: TaskNote[];
  isRunning: boolean;
  currentSessionStart: number | null;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:MM (24h)
  durationMin: number;
  remind: boolean;
  completed: boolean;
  gcalSynced: boolean;
  gcalEventId?: string | null;
  gcalHtmlLink?: string | null;
}

export type InsightsPeriod = "7d" | "30d" | "all";
export type TimeFormat = "12h" | "24h";
export type ClockNumeralStyle =
  | "clock-style-sf"
  | "clock-style-bold"
  | "clock-style-mono"
  | "clock-style-serif";

export const pad2 = (n: number): string => String(n).padStart(2, "0");

export const toDateKey = (d: Date): string =>
  `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

export const addDays = (base: Date, delta: number): Date => {
  const d = new Date(base);
  d.setDate(d.getDate() + delta);
  return d;
};

export function addMinsToHHMM(hhmm: string, mins: number): string {
  const [h, m] = (hhmm || "09:00").split(":").map(Number);
  const safeH = Number.isFinite(h) ? h : 9;
  const safeM = Number.isFinite(m) ? m : 0;
  const total = (((safeH * 60 + safeM + mins) % 1440) + 1440) % 1440;
  return `${pad2(Math.floor(total / 60))}:${pad2(total % 60)}`;
}

export function formatClockTime(hhmm: string, format: TimeFormat): string {
  if (!hhmm) return "";
  const [h, m] = hhmm.split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return hhmm;
  if (format === "24h") return `${pad2(h)}:${pad2(m)}`;
  const h12 = ((h + 11) % 12) + 1;
  return `${h12}:${pad2(m)} ${h >= 12 ? "PM" : "AM"}`;
}

export function formatDurationLabel(mins: number): string {
  if (mins < 60) return `${mins} min`;
  const h = mins / 60;
  return h === 1 ? "1 hr" : `${h} hr`;
}

export function formatHumanSeconds(totalSec: number): string {
  const sec = Math.max(0, Math.round(totalSec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m`;
  return `${sec}s`;
}

export function formatHMS(totalSec: number): string {
  const sec = Math.max(0, Math.floor(totalSec));
  return `${pad2(Math.floor(sec / 3600))}:${pad2(
    Math.floor((sec % 3600) / 60)
  )}:${pad2(sec % 60)}`;
}

export function getNextRoundedHHMM(now = new Date()): string {
  const mins = now.getHours() * 60 + now.getMinutes();
  const next = Math.ceil((mins + 15) / 30) * 30;
  const wrapped = next % 1440;
  return `${pad2(Math.floor(wrapped / 60))}:${pad2(wrapped % 60)}`;
}

export function getTaskTotalMs(task: ZonedTask): number {
  const sessionMs = task.sessions.reduce(
    (sum, s) => sum + (Number.isFinite(s.duration) && s.duration > 0 ? s.duration : 0),
    0
  );
  const noteMs = task.notes.reduce(
    (sum, n) => sum + (Number.isFinite(n.duration) && n.duration > 0 ? n.duration : 0),
    0
  );
  return sessionMs + noteMs;
}

export function normalizeStoredTask(
  raw: Record<string, unknown>,
  fallbackDateKey: string,
  index: number
): ZonedTask {
  const sessions: TaskSession[] = Array.isArray(raw.sessions)
    ? raw.sessions
        .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === "object"))
        .map((s) => ({
          startTime: typeof s.startTime === "number" ? s.startTime : Date.now(),
          endTime:
            typeof s.endTime === "number" || s.endTime === null ? s.endTime : null,
          duration:
            typeof s.duration === "number" && Number.isFinite(s.duration) && s.duration >= 0
              ? s.duration
              : 0,
        }))
    : [];

  const notes: TaskNote[] = Array.isArray(raw.notes)
    ? raw.notes
        .filter((n): n is Record<string, unknown> => Boolean(n && typeof n === "object"))
        .map((n, nIdx) => ({
          id: typeof n.id === "string" && n.id ? n.id : `note_${index}_${nIdx}`,
          description: typeof n.description === "string" ? n.description : "",
          duration:
            typeof n.duration === "number" && Number.isFinite(n.duration) && n.duration >= 0
              ? n.duration
              : 0,
          createdAt: typeof n.createdAt === "number" ? n.createdAt : Date.now(),
        }))
    : [];

  const latestSessionTs = sessions[sessions.length - 1]?.startTime;
  const inferredDate =
    typeof raw.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw.date)
      ? raw.date
      : typeof latestSessionTs === "number"
        ? toDateKey(new Date(latestSessionTs))
        : fallbackDateKey;

  const defaultHour = 9 + ((index * 2) % 10);
  const inferredStart =
    typeof raw.startTime === "string" && /^\d{2}:\d{2}$/.test(raw.startTime)
      ? raw.startTime
      : `${pad2(defaultHour)}:00`;

  return {
    id:
      typeof raw.id === "string" && raw.id
        ? raw.id
        : `task_${Date.now()}_${index}`,
    name:
      typeof raw.name === "string" && raw.name.trim()
        ? raw.name.trim().slice(0, 140)
        : "Focus Block",
    sessions,
    notes,
    isRunning: false,
    currentSessionStart: null,
    date: inferredDate,
    startTime: inferredStart,
    durationMin:
      typeof raw.durationMin === "number" &&
      Number.isFinite(raw.durationMin) &&
      raw.durationMin >= 5
        ? raw.durationMin
        : 60,
    remind: typeof raw.remind === "boolean" ? raw.remind : true,
    completed: typeof raw.completed === "boolean" ? raw.completed : false,
    gcalSynced: typeof raw.gcalSynced === "boolean" ? raw.gcalSynced : false,
    gcalEventId:
      typeof raw.gcalEventId === "string" ? raw.gcalEventId : null,
    gcalHtmlLink:
      typeof raw.gcalHtmlLink === "string" ? raw.gcalHtmlLink : null,
  };
}

export function loadZonedTasks(userId?: string | null): ZonedTask[] {
  if (typeof window === "undefined") return [];
  const todayKey = toDateKey(new Date());
  try {
    const { stored } = readProgressData(userId);
    if (!stored) return [];
    const parsed = JSON.parse(stored);
    if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.tasks)) {
      return [];
    }
    return parsed.tasks
      .filter((t: unknown): t is Record<string, unknown> => Boolean(t && typeof t === "object"))
      .map((t: Record<string, unknown>, i: number) => normalizeStoredTask(t, todayKey, i));
  } catch {
    try {
      window.localStorage.removeItem(getProgressStorageKey(userId));
    } catch {
      // Ignore
    }
    return [];
  }
}

export function saveZonedTasks(
  userId: string | null | undefined,
  tasks: ZonedTask[]
): void {
  if (typeof window === "undefined") return;
  const key = getProgressStorageKey(userId);
  try {
    const existingRaw = window.localStorage.getItem(key);
    const existing = existingRaw ? JSON.parse(existingRaw) : null;
    const payload =
      existing && typeof existing === "object"
        ? { ...existing, tasks }
        : { tasks };
    window.localStorage.setItem(key, JSON.stringify(payload));
  } catch {
    try {
      window.localStorage.setItem(key, JSON.stringify({ tasks }));
    } catch {
      // Ignore storage quota errors
    }
  }
}

export interface InsightsBarPoint {
  label: string;
  mins: number;
}

export interface RankedTaskBreakdown {
  id: string;
  name: string;
  seconds: number;
  sessionsCount: number;
  percent: number;
}

export interface InsightsSummary {
  totalSeconds: number;
  totalSessions: number;
  topTaskName: string;
  series: InsightsBarPoint[];
  breakdown: RankedTaskBreakdown[];
}

export function computeInsightsSummary(
  tasks: ZonedTask[],
  period: InsightsPeriod,
  now = new Date()
): InsightsSummary {
  const DAY_MS = 86_400_000;
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  ).getTime();

  const cutoffMs =
    period === "7d"
      ? startOfToday - 6 * DAY_MS
      : period === "30d"
        ? startOfToday - 27 * DAY_MS
        : 0;

  let totalMs = 0;
  let totalSessions = 0;
  const perTaskMs = new Map<string, { name: string; ms: number; count: number }>();

  // Collect timestamped entries for chart buckets
  const entries: Array<{ ts: number; ms: number }> = [];

  for (const task of tasks) {
    let taskPeriodMs = 0;
    let taskPeriodCount = 0;

    for (const s of task.sessions) {
      if (!Number.isFinite(s.duration) || s.duration <= 0) continue;
      const ts = Number.isFinite(s.startTime) ? s.startTime : startOfToday;
      if (ts >= cutoffMs) {
        taskPeriodMs += s.duration;
        taskPeriodCount += 1;
        entries.push({ ts, ms: s.duration });
      }
    }

    for (const n of task.notes) {
      if (!Number.isFinite(n.duration) || n.duration <= 0) continue;
      const ts = Number.isFinite(n.createdAt) ? n.createdAt : startOfToday;
      if (ts >= cutoffMs) {
        taskPeriodMs += n.duration;
        entries.push({ ts, ms: n.duration });
      }
    }

    if (taskPeriodMs > 0) {
      totalMs += taskPeriodMs;
      totalSessions += taskPeriodCount;
      perTaskMs.set(task.id, {
        name: task.name,
        ms: taskPeriodMs,
        count: taskPeriodCount,
      });
    }
  }

  let series: InsightsBarPoint[] = [];
  if (period === "7d") {
    series = Array.from({ length: 7 }, (_, i) => {
      const dayDate = addDays(new Date(startOfToday), i - 6);
      const dayStart = dayDate.getTime();
      const dayEnd = dayStart + DAY_MS;
      const dayMs = entries
        .filter((e) => e.ts >= dayStart && e.ts < dayEnd)
        .reduce((sum, e) => sum + e.ms, 0);
      const label =
        i === 6
          ? "Today"
          : dayDate.toLocaleDateString(undefined, { weekday: "short" }).slice(0, 2);
      return { label, mins: Math.round(dayMs / 60_000) };
    });
  } else if (period === "30d") {
    series = Array.from({ length: 4 }, (_, i) => {
      const wkStart = startOfToday - (27 - i * 7) * DAY_MS;
      const wkEnd = wkStart + 7 * DAY_MS;
      const wkMs = entries
        .filter((e) => e.ts >= wkStart && e.ts < wkEnd)
        .reduce((sum, e) => sum + e.ms, 0);
      return {
        label: i === 3 ? "This Wk" : `Wk ${i + 1}`,
        mins: Math.round(wkMs / 60_000),
      };
    });
  } else {
    series = Array.from({ length: 4 }, (_, i) => {
      const monthDate = new Date(now.getFullYear(), now.getMonth() - (3 - i), 1);
      const nextMonth = new Date(
        now.getFullYear(),
        now.getMonth() - (3 - i) + 1,
        1
      );
      const mMs = entries
        .filter((e) => e.ts >= monthDate.getTime() && e.ts < nextMonth.getTime())
        .reduce((sum, e) => sum + e.ms, 0);
      return {
        label: monthDate.toLocaleDateString(undefined, { month: "short" }),
        mins: Math.round(mMs / 60_000),
      };
    });
  }

  const totalSeconds = Math.round(totalMs / 1000);
  const sorted = Array.from(perTaskMs.entries())
    .map(([id, v]) => ({
      id,
      name: v.name,
      seconds: Math.round(v.ms / 1000),
      sessionsCount: v.count,
      percent: totalMs > 0 ? Math.round((v.ms / totalMs) * 100) : 0,
    }))
    .sort((a, b) => b.seconds - a.seconds);

  return {
    totalSeconds,
    totalSessions,
    topTaskName: sorted[0]?.name || "—",
    series,
    breakdown: sorted,
  };
}

export async function exportFocusReport(
  summary: InsightsSummary,
  period: InsightsPeriod,
  format: "pdf" | "docx"
): Promise<void> {
  const periodLabel =
    period === "7d" ? "Last 7 Days" : period === "30d" ? "Last 30 Days" : "All Time";
  const dateStamp = toDateKey(new Date());

  if (format === "pdf") {
    const { default: jsPDF } = await import("jspdf");
    const pdf = new jsPDF({ unit: "pt", format: "a4" });
    let y = 52;
    pdf.setFontSize(20);
    pdf.text("Zoned Focus Report", 44, y);
    y += 22;
    pdf.setFontSize(11);
    pdf.setTextColor(110, 110, 115);
    pdf.text(`${periodLabel} · Generated ${dateStamp}`, 44, y);
    y += 28;
    pdf.setTextColor(29, 29, 31);
    pdf.setFontSize(12);
    pdf.text(
      `Total Focus: ${formatHumanSeconds(summary.totalSeconds)}   |   Sessions: ${summary.totalSessions}   |   Top Task: ${summary.topTaskName}`,
      44,
      y
    );
    y += 30;
    pdf.setFontSize(13);
    pdf.text("Task Breakdown", 44, y);
    y += 18;
    pdf.setFontSize(11);
    if (summary.breakdown.length === 0) {
      pdf.text("No recorded focus sessions in this range.", 44, y);
    } else {
      for (const item of summary.breakdown) {
        if (y > 760) {
          pdf.addPage();
          y = 52;
        }
        pdf.text(
          `• ${item.name} — ${formatHumanSeconds(item.seconds)} (${item.percent}%, ${item.sessionsCount} sessions)`,
          44,
          y
        );
        y += 18;
      }
    }
    pdf.save(`zoned-focus-report-${dateStamp}.pdf`);
    return;
  }

  const { Document, HeadingLevel, Packer, Paragraph, TextRun } = await import(
    "docx"
  );
  const children = [
    new Paragraph({
      text: "Zoned Focus Report",
      heading: HeadingLevel.HEADING_1,
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: `${periodLabel} · Generated ${dateStamp}`,
          color: "6E6E73",
        }),
      ],
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: `Total Focus: ${formatHumanSeconds(summary.totalSeconds)} | Sessions: ${summary.totalSessions} | Top Task: ${summary.topTaskName}`,
          bold: true,
        }),
      ],
    }),
    new Paragraph({
      text: "Task Breakdown",
      heading: HeadingLevel.HEADING_2,
    }),
    ...(summary.breakdown.length === 0
      ? [new Paragraph({ text: "No recorded focus sessions in this range." })]
      : summary.breakdown.map(
          (item) =>
            new Paragraph({
              text: `${item.name} — ${formatHumanSeconds(item.seconds)} (${item.percent}%, ${item.sessionsCount} sessions)`,
            })
        )),
  ];

  const doc = new Document({ sections: [{ children }] });
  const blob = await Packer.toBlob(doc);
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `zoned-focus-report-${dateStamp}.docx`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
