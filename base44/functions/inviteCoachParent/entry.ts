import { createClientFromRequest } from 'npm:@base44/sdk@0.8.67';
import { hasActiveSubscription, serverError } from '../../shared/security.ts';

const INVITES_PER_DAY = 10;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch(() => null);
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.user_type === 'coach' || user.user_type === 'parent') {
      return Response.json({ error: 'Only players can send invitations' }, { status: 403 });
    }
    if (!hasActiveSubscription(user)) {
      return Response.json({ error: 'An active subscription is required to invite a coach or parent.' }, { status: 402 });
    }

    const { email, role } = await req.json().catch(() => ({}));
    if (!email || !role) return Response.json({ error: 'Email and role are required' }, { status: 400 });
    if (role !== 'parent' && role !== 'coach') return Response.json({ error: 'Role must be parent or coach' }, { status: 400 });

    const normalizedEmail = String(email).toLowerCase().trim();
    if (
      normalizedEmail.length > 254 ||
      !EMAIL_RE.test(normalizedEmail) ||
      normalizedEmail === String(user.email || '').toLowerCase()
    ) {
      return Response.json({ error: 'Please provide a valid email address' }, { status: 400 });
    }

    const svc = base44.asServiceRole.entities;

    // Rate limit so the invite mail can't be used to email arbitrary addresses at scale.
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const recentInvites = await svc.PlayerConnection.filter({ player_id: user.id, created_date: { $gte: since } });
    if (recentInvites.length >= INVITES_PER_DAY) {
      return Response.json(
        { error: 'You have reached the daily limit for invitations. Please try again tomorrow.' },
        { status: 429 }
      );
    }

    const existing = await svc.PlayerConnection.filter({ player_id: user.id, invited_email: normalizedEmail });
    if (existing.length > 0) {
      return Response.json({ error: 'You have already invited this person' }, { status: 400 });
    }

    // source: 'invite' marks this as a server-issued invitation; it is the only
    // kind of connection the data functions trust.
    await svc.PlayerConnection.create({
      player_id: user.id,
      player_name: user.first_name || user.full_name || 'Player',
      invited_email: normalizedEmail,
      role,
      status: 'pending',
      source: 'invite'
    });

    try {
      await base44.users.inviteUser(normalizedEmail, 'user');
    } catch (e) {
      // The person may already have an account — the connection links when they finish setup.
      console.log('inviteUser skipped:', (e as Error)?.message);
    }

    return Response.json({ success: true });
  } catch (error) {
    return serverError('inviteCoachParent', error);
  }
});
