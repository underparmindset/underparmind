import { createClientFromRequest } from 'npm:@base44/sdk@0.8.67';
import { isCoachOrParent, serverError } from '../../shared/security.ts';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch(() => null);
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (!isCoachOrParent(user)) return Response.json({ linked: 0, playerIds: [] });

    const email = String(user.email || '').trim().toLowerCase();
    if (!email) return Response.json({ linked: 0, playerIds: [] });

    // Invites are stored lowercase; match on the normalized account email so
    // addresses with capitals still link.
    const pending = await base44.asServiceRole.entities.PlayerConnection.filter({
      invited_email: email,
      status: 'pending'
    });

    const playerIds: string[] = [];
    for (const conn of pending) {
      if (!conn.player_id || conn.player_id === user.id) continue;
      // Only server-issued invitations (or legacy rows the player made for
      // themselves) can be accepted — never a row this caller created.
      if (conn.created_by_id === user.id) continue;
      const serverIssued = conn.source === 'invite' || !conn.created_by_id || conn.created_by_id === conn.player_id;
      if (!serverIssued) continue;

      await base44.asServiceRole.entities.PlayerConnection.update(conn.id, {
        status: 'accepted',
        coach_parent_id: user.id
      });
      playerIds.push(conn.player_id);
    }

    return Response.json({ linked: playerIds.length, playerIds });
  } catch (error) {
    return serverError('acceptPendingConnections', error);
  }
});
