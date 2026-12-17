import { createClientFromRequest } from 'npm:@base44/sdk@0.8.67';
import { isCoachOrParent, isTrustedConnection, serverError } from '../../shared/security.ts';

// Streak of consecutive submitted daily reports ending today or yesterday.
function computeStreak(reports: any[]): number {
  const days = new Set(reports.filter((r) => r.submitted && r.report_date).map((r) => String(r.report_date).slice(0, 10)));
  const day = (offset: number) => {
    const d = new Date();
    d.setUTCHours(0, 0, 0, 0);
    d.setUTCDate(d.getUTCDate() - offset);
    return d.toISOString().slice(0, 10);
  };
  let start = days.has(day(0)) ? 0 : days.has(day(1)) ? 1 : -1;
  if (start < 0) return 0;
  let streak = 0;
  while (days.has(day(start + streak))) streak++;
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
        streak: computeStreak(reports),
      };
    }));

    return Response.json({ players: players.filter(Boolean) });
  } catch (error) {
    return serverError('getRosterData', error);
  }
});
