export const GOOGLE_CALENDAR_EVENTS_SCOPE =
  "https://www.googleapis.com/auth/calendar.events.owned";

const GCAL_PRIMARY_EVENTS_ENDPOINT =
  "https://www.googleapis.com/calendar/v3/calendars/primary/events";

const SAFE_EVENT_ID_RE = /^[a-zA-Z0-9_-]{3,256}$/;
const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_HHMM_RE = /^\d{2}:\d{2}$/;

export class GoogleCalendarAuthError extends Error {
  code: "TOKEN_EXPIRED" | "INSUFFICIENT_SCOPE";
  constructor(
    message: string,
    code: "TOKEN_EXPIRED" | "INSUFFICIENT_SCOPE" = "TOKEN_EXPIRED"
  ) {
    super(message);
    this.name = "GoogleCalendarAuthError";
    this.code = code;
  }
}

export interface CalendarTaskInput {
  name: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:MM
  durationMin: number;
  remind: boolean;
}

export interface SyncedCalendarEventResult {
  eventId: string;
  htmlLink: string;
}

const pad2 = (n: number) => String(n).padStart(2, "0");

function parseLocalStartEnd(input: CalendarTaskInput): { start: Date; end: Date } {
  if (!DATE_KEY_RE.test(input.date) || !TIME_HHMM_RE.test(input.startTime)) {
    throw new Error("Invalid task date or time format.");
  }
  const [year, month, day] = input.date.split("-").map(Number);
  const [hours, minutes] = input.startTime.split(":").map(Number);
  const safeDuration = Math.min(720, Math.max(5, Number(input.durationMin) || 60));

  const start = new Date(year, month - 1, day, hours, minutes, 0, 0);
  if (Number.isNaN(start.getTime())) {
    throw new Error("Invalid calendar start date.");
  }
  const end = new Date(start.getTime() + safeDuration * 60_000);
  return { start, end };
}

export function buildGoogleCalendarTemplateUrl(
  input: CalendarTaskInput,
  userEmail?: string | null
): string {
  const { start, end } = parseLocalStartEnd(input);
  const fmtLocal = (dt: Date) =>
    `${dt.getFullYear()}${pad2(dt.getMonth() + 1)}${pad2(dt.getDate())}T${pad2(
      dt.getHours()
    )}${pad2(dt.getMinutes())}00`;

  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: input.name.trim().slice(0, 200) || "Focus Session",
    dates: `${fmtLocal(start)}/${fmtLocal(end)}`,
    details: input.remind
      ? "Scheduled in Zoned · 10-minute focus reminder enabled."
      : "Scheduled in Zoned.",
  });

  if (userEmail && userEmail.includes("@")) {
    params.set("authuser", userEmail.trim());
  }

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export async function insertGoogleCalendarEvent(
  accessToken: string,
  input: CalendarTaskInput
): Promise<SyncedCalendarEventResult> {
  const trimmedToken = accessToken.trim();
  if (!trimmedToken) {
    throw new GoogleCalendarAuthError(
      "Google Calendar session expired. Please reconnect.",
      "TOKEN_EXPIRED"
    );
  }

  const { start, end } = parseLocalStartEnd(input);
  const timeZone =
    (typeof Intl !== "undefined" &&
      Intl.DateTimeFormat().resolvedOptions().timeZone) ||
    "UTC";

  const payload = {
    summary: input.name.trim().slice(0, 200) || "Focus Session",
    description: "Scheduled with Zoned",
    start: {
      dateTime: start.toISOString(),
      timeZone,
    },
    end: {
      dateTime: end.toISOString(),
      timeZone,
    },
    reminders: {
      useDefault: false,
      overrides: input.remind ? [{ method: "popup", minutes: 10 }] : [],
    },
  };

  const response = await fetch(GCAL_PRIMARY_EVENTS_ENDPOINT, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${trimmedToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  if (response.status === 401) {
    throw new GoogleCalendarAuthError(
      "Your Google Calendar authorization expired. Reconnect in one tap.",
      "TOKEN_EXPIRED"
    );
  }

  if (response.status === 403) {
    throw new GoogleCalendarAuthError(
      "Google Calendar permission was not granted. Please allow Calendar access.",
      "INSUFFICIENT_SCOPE"
    );
  }

  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.id) {
    throw new Error(
      data?.error?.message || "Unable to add event to Google Calendar."
    );
  }

  return {
    eventId: String(data.id),
    htmlLink:
      typeof data.htmlLink === "string"
        ? data.htmlLink
        : buildGoogleCalendarTemplateUrl(input),
  };
}

export async function deleteGoogleCalendarEvent(
  accessToken: string,
  eventId: string
): Promise<void> {
  const trimmedToken = accessToken.trim();
  const trimmedId = eventId.trim();

  if (!trimmedToken || !SAFE_EVENT_ID_RE.test(trimmedId)) {
    return;
  }

  const response = await fetch(
    `${GCAL_PRIMARY_EVENTS_ENDPOINT}/${encodeURIComponent(trimmedId)}`,
    {
      method: "DELETE",
      headers: {
        Authorization: `Bearer ${trimmedToken}`,
      },
    }
  );

  if (response.status === 401) {
    throw new GoogleCalendarAuthError(
      "Google Calendar session expired.",
      "TOKEN_EXPIRED"
    );
  }

  // 204 No Content, 404 Not Found, or 410 Gone all mean the event is removed
  if (
    !response.ok &&
    response.status !== 404 &&
    response.status !== 410
  ) {
    throw new Error("Unable to remove event from Google Calendar.");
  }
}
