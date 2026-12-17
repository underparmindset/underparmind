// Google Calendar helpers shared by availability and booking.
// Scopes: calendar.events, calendar.freebusy, calendar.settings.readonly.

export const DEFAULT_TIMEZONE = 'America/Los_Angeles';

export async function getCoachTimezone(authHeader: Record<string, string>): Promise<string> {
  try {
    const res = await fetch('https://www.googleapis.com/calendar/v3/users/me/settings/timezone', { headers: authHeader });
    if (res.ok) {
      const data = await res.json();
      if (data?.value) return data.value;
    }
  } catch (e) {
    console.error('Timezone fetch error:', e);
  }
  return DEFAULT_TIMEZONE;
}
