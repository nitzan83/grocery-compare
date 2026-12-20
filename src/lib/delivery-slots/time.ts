const JERUSALEM = "Asia/Jerusalem";

export type JerusalemParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  weekday: string;
  isoDate: string;
};

export function jerusalemParts(date: Date): JerusalemParts {
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: JERUSALEM,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
    hourCycle: "h23",
  });
  const parts = Object.fromEntries(fmt.formatToParts(date).map((part) => [part.type, part.value]));
  const year = Number(parts.year);
  const month = Number(parts.month);
  const day = Number(parts.day);
  return {
    year,
    month,
    day,
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    weekday: parts.weekday ?? "",
    isoDate: `${parts.year}-${parts.month}-${parts.day}`,
  };
}

export function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

export function formatHourMinute(date: Date): string {
  const parts = jerusalemParts(date);
  return `${pad2(parts.hour)}:${pad2(parts.minute)}`;
}

/** Treat a timestamp that is labeled Z but actually Israel-local as Jerusalem wall time. */
export function parseIsraelLocalStamp(value: string): Date | null {
  const match = value.match(
    /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/,
  );
  if (!match) {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? new Date(parsed) : null;
  }
  const iso = `${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}:${match[6] ?? "00"}`;
  const utcGuess = Date.parse(`${iso}+02:00`);
  if (!Number.isFinite(utcGuess)) return null;
  const guess = new Date(utcGuess);
  const parts = jerusalemParts(guess);
  const wantedHour = Number(match[4]);
  const wantedMinute = Number(match[5]);
  if (parts.hour === wantedHour && parts.minute === wantedMinute && parts.isoDate === `${match[1]}-${match[2]}-${match[3]}`) {
    return guess;
  }
  const winter = Date.parse(`${iso}+03:00`);
  return Number.isFinite(winter) ? new Date(winter) : guess;
}

export function combineIsraelDateAndHour(date: string, hour: string): Date | null {
  const day = date.slice(0, 10);
  const time = hour.trim();
  const match = time.match(/^(\d{1,2}):(\d{2})/);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !match) return null;
  return parseIsraelLocalStamp(`${day}T${pad2(Number(match[1]))}:${match[2]}:00`);
}

export function epochMsToDate(value: unknown): Date | null {
  const ms = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  if (!Number.isFinite(ms) || ms < 1_000_000_000) return null;
  return new Date(ms > 1_000_000_000_000 ? ms : ms * 1000);
}

export function addCalendarDays(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  const utc = Date.UTC(year, month - 1, day + days);
  const next = new Date(utc);
  return `${next.getUTCFullYear()}-${pad2(next.getUTCMonth() + 1)}-${pad2(next.getUTCDate())}`;
}

const WEEKDAY_HE: Record<string, string> = {
  Sun: "יום א׳",
  Mon: "יום ב׳",
  Tue: "יום ג׳",
  Wed: "יום ד׳",
  Thu: "יום ה׳",
  Fri: "יום ו׳",
  Sat: "שבת",
};

export function relativeDayLabel(date: Date, now = new Date()): string {
  const today = jerusalemParts(now).isoDate;
  const target = jerusalemParts(date).isoDate;
  if (target === today) return "היום";
  if (target === addCalendarDays(today, 1)) return "מחר";
  return WEEKDAY_HE[jerusalemParts(date).weekday] ?? target;
}

export function formatSlotWindow(start: Date, end: Date, now = new Date()): string {
  return `${relativeDayLabel(start, now)} ${formatHourMinute(start)}–${formatHourMinute(end)}`;
}
