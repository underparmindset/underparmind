import { format, parseISO, subDays } from "date-fns";

// Date-only fields ("2026-12-21") are calendar days. new Date() reads them as
// midnight UTC, which is the previous day in the Americas, so use parseDay.
const dayKey = (value) => String(value).slice(0, 10);

export function parseDay(value) {
  return parseISO(dayKey(value));
}

export function todayKey() {
  return format(new Date(), "yyyy-MM-dd");
}

/**
 * Consecutive days ending today, or yesterday when today isn't done yet.
 */
export function currentDayStreak(dates) {
  const days = new Set(dates.filter(Boolean).map(dayKey));
  const today = new Date();
  const hasDay = (daysAgo) => days.has(format(subDays(today, daysAgo), "yyyy-MM-dd"));

  const start = hasDay(0) ? 0 : 1;
  let streak = 0;
  while (hasDay(start + streak)) streak++;
  return streak;
}
