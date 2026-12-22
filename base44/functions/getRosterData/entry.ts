import { createClientFromRequest } from 'npm:@base44/sdk@0.8.67';
import { isCoachOrParent, isTrustedConnection, serverError } from '../../shared/security.ts';

const DAY_MS = 24 * 60 * 60 * 1000;
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

// The viewer's calendar day. Reports are saved under the local date, which can
// differ from UTC's by a day; anything further off falls back to UTC.
function resolveToday(value: unknown): number {
  const utcToday = Date.parse(isoDay(Date.now()));
  const day = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? Date.parse(value) : NaN;
  return Math.abs(day - utcToday) <= DAY_MS ? day : utcToday;
}

// Streak of consecutive submitted daily reports ending today or yesterday.
function computeStreak(reports: any[], today: number): number {
  const days = new Set(reports.filter((r) => r.submitted && r.report_date).map((r) => String(r.report_date).slice(0, 10)));
  const hasDay = (daysAgo: number) => days.has(isoDay(today - daysAgo * DAY_MS));
  const start = hasDay(0) ? 0 : 1;
  let streak = 0;
  while (hasDay(start + streak)) streak++;
  return streak;
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch(() => null);
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    if (!isCoachOrParent(user)) {
      return Response.json({ error: 'Only coaches and parents can access the roster' }, { status: 403 });
    }

    const body = await req.json().catch(() => null);
    const today = resolveToday(body?.today);

    const svc = base44.asServiceRole.entities;
    const connections = await svc.PlayerConnection.filter({ status: 'accepted', coach_parent_id: user.id });
    const playerIds = [...new Set(
      connections.filter((c) => isTrustedConnection(c, user)).map((c) => c.player_id)
    )];
    if (playerIds.length === 0) return Response.json({ players: [] });

    const players = await Promise.all(playerIds.map(async (id) => {
      const mine = { created_by_id: id };
      const [player, rounds, reports] = await Promise.all([
        svc.User.get(id).catch(() => null),
        svc.Round.filter(mine, '-date', 500),
        svc.FocusReport.filter(mine, '-report_date', 120),
      ]);
      if (!player) return null;
      const avgScore = rounds.length > 0
        ? (rounds.reduce((a, r) => a + (r.total_score || 0), 0) / rounds.length).toFixed(1)
        : null;
      return {
        id: player.id,
        first_name: player.first_name,
        full_name: player.full_name,
        age: player.age,
        coaching_goal: player.coaching_goal,
        rounds: rounds.length,
        avgScore,
        lastRound: rounds[0] || null,
        streak: computeStreak(reports, today),
      };
    }));

    return Response.json({ players: players.filter(Boolean) });
  } catch (error) {
    return serverError('getRosterData', error);
  }
});
