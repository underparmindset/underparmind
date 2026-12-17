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
