import { createClientFromRequest } from 'npm:@base44/sdk@0.8.67';
import { isTrustedConnection, serverError } from '../../shared/security.ts';

const PAGE = 500;

// Admin-only, read-only report of accepted coach/parent links that
// isTrustedConnection refuses: rows that may come from the old "edit player_id"
// hole, plus older links that no longer pass the check and need a new invite.
// Access through these rows is already blocked. Changes nothing.
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch(() => null);
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const svc = base44.asServiceRole.entities;
    const rows: any[] = [];
    for (let skip = 0; ; skip += PAGE) {
      const page = await svc.PlayerConnection.list('-created_date', PAGE, skip);
      rows.push(...page);
      if (page.length < PAGE) break;
    }

    const coaches = new Map<string, any>();
    const refused: any[] = [];
    for (const c of rows.filter((r) => r.status === 'accepted')) {
      const id = c.coach_parent_id;
      if (id && !coaches.has(id)) coaches.set(id, await svc.User.get(id).catch(() => null));
      const coach = id ? coaches.get(id) : null;
      if (isTrustedConnection(c, coach)) continue;

      let reason = 'invited email does not match the linked account';
      if (!coach) reason = 'linked coach/parent account not found';
      else if (c.created_by_id && c.created_by_id === id) reason = 'created by the linked coach/parent';
      else if (c.source !== 'invite' && c.created_by_id && c.created_by_id !== c.player_id) {
        reason = 'created by someone other than the player';
      }
      refused.push({
        id: c.id,
        reason,
        player_id: c.player_id,
        player_name: c.player_name,
        coach_parent_id: id,
        invited_email: c.invited_email,
        role: c.role,
        created_by_id: c.created_by_id,
        created_date: c.created_date,
        updated_date: c.updated_date,
      });
    }

    return Response.json({ total_connections: rows.length, refused_count: refused.length, refused });
  } catch (error) {
    return serverError('auditPlayerConnections', error);
  }
});
