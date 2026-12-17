import { createClientFromRequest } from 'npm:@base44/sdk@0.8.67';
import { isCoachOrParent, isTrustedConnection, serverError } from '../../shared/security.ts';

// Fields of the player's profile a coach or parent may see.
const PLAYER_FIELDS = ['id', 'first_name', 'full_name', 'age', 'coaching_goal'];

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch(() => null);
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    if (!isCoachOrParent(user)) {
      return Response.json({ error: 'Only coaches and parents can access player data' }, { status: 403 });
    }

    const { playerId } = await req.json().catch(() => ({}));
    if (!playerId || typeof playerId !== 'string') {
      return Response.json({ error: 'playerId required' }, { status: 400 });
    }

    const svc = base44.asServiceRole.entities;

    // Access only through a trusted, accepted invitation for this exact player.
    const connections = await svc.PlayerConnection.filter({
      player_id: playerId,
      status: 'accepted',
      coach_parent_id: user.id
    });
    if (!connections.some((c) => isTrustedConnection(c, user))) {
      return Response.json({ error: 'You do not have access to this player' }, { status: 403 });
    }

    const mine = { created_by_id: playerId };
    const [playerRecord, rounds, reports, goals, journals, moduleProgress] = await Promise.all([
      svc.User.get(playerId).catch(() => null),
      svc.Round.filter(mine, '-date', 500),
      svc.FocusReport.filter(mine, '-report_date', 500),
      svc.Goal.filter(mine, '-created_date', 500),
      svc.JournalEntry.filter(mine, '-entry_date', 500),
      svc.ModuleProgress.filter(mine, '-created_date', 500),
    ]);

    const player = playerRecord
      ? Object.fromEntries(PLAYER_FIELDS.map((k) => [k, playerRecord[k] ?? null]))
      : null;

    return Response.json({ player, rounds, reports, goals, journals, moduleProgress });
  } catch (error) {
    return serverError('getPlayerData', error);
  }
});
