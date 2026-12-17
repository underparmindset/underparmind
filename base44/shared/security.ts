// Shared server-side checks used by several backend functions.

// A user whose subscription currently grants access to player features.
export function hasActiveSubscription(user: any): boolean {
  if (!user) return false;
  if (user.role === 'admin') return true;
  return user.subscription_status === 'active' || user.subscription_status === 'trialing';
}

export function isCoachOrParent(user: any): boolean {
  return user?.user_type === 'coach' || user?.user_type === 'parent';
}

const lower = (v: unknown) => String(v || '').trim().toLowerCase();

// Whether a PlayerConnection may be trusted to link `coach` to the player.
//
// Clients can no longer create or edit connections (admin-only RLS), so every
// new row comes from inviteCoachParent and carries source: 'invite'. Rows made
// before that change are trusted only if they cannot be the result of the
// "edit player_id" attack: the creator must not be the coach, must be the player
// themselves or absent (server-made), and the coach must be the person whose
// email was invited.
export function isTrustedConnection(conn: any, coach: any): boolean {
  if (!conn || !coach) return false;
  if (conn.status !== 'accepted' || conn.coach_parent_id !== coach.id || !conn.player_id) return false;
  if (conn.created_by_id && conn.created_by_id === coach.id) return false;
  if (lower(conn.invited_email) !== lower(coach.email)) return false;
  if (conn.source === 'invite') return true;
  return !conn.created_by_id || conn.created_by_id === conn.player_id;
}

// Generic error response: details go to the logs, never to the client.
export function serverError(label: string, error: unknown, status = 500): Response {
  console.error(`${label}:`, error);
  return Response.json({ error: 'Something went wrong. Please try again.' }, { status });
}

// Remove characters that could form HTML/markup when a value is placed in an
// email template, and cap its length.
export function plainText(value: unknown, max = 300): string {
  return String(value ?? '').replace(/[<>]/g, '').slice(0, max);
}

// Mask a phone number for logs: keep only the last 2 digits.
export function maskPhone(phone: unknown): string {
  const s = String(phone || '');
  return s.length > 2 ? `***${s.slice(-2)}` : '***';
}

// Normalize a phone number to E.164 (+15551234567). US/Canada 10-digit numbers
// get +1. Returns null when the input can't be a valid mobile number.
export function normalizePhone(raw: unknown): string | null {
  const s = String(raw ?? '').trim();
  if (!s) return null;
  const hasPlus = s.startsWith('+');
  const digits = s.replace(/\D/g, '');
  if (!hasPlus) {
    if (digits.length === 10) return `+1${digits}`;
    if (digits.length === 11 && digits.startsWith('1')) return `+${digits}`;
    return null;
  }
  return digits.length >= 8 && digits.length <= 15 && !digits.startsWith('0') ? `+${digits}` : null;
}

// Whether we may text this user: they opted in AND confirmed, by code, the
// number currently on their profile. Returns the number to text, or null.
export function textableNumber(user: any): string | null {
  if (!user || user.sms_opt_in !== true || !user.phone_verified_number) return null;
  return normalizePhone(user.phone) === user.phone_verified_number ? user.phone_verified_number : null;
}
