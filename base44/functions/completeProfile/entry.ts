import { createClientFromRequest } from 'npm:@base44/sdk@0.8.67';
import { normalizePhone, serverError } from '../../shared/security.ts';

// Saves the onboarding profile. user_type is locked against client edits, so
// it is set here — once, during first setup — and can't be changed afterwards
// to unlock the coach/parent views.
const ROLES = ['player', 'parent', 'coach'];
const GOALS = [
  'Improve my mental game',
  'Compete at the junior tour level',
  'Earn a college golf scholarship',
  'Pursue professional golf',
];

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch(() => null);
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const firstName = String(body.first_name || '').trim().slice(0, 60);
    if (!firstName) return Response.json({ error: 'First name is required.' }, { status: 400 });

    const rawPhone = String(body.phone || '').trim();
    const phone = rawPhone ? normalizePhone(rawPhone) : null;
    if (rawPhone && !phone) {
      return Response.json({ error: 'Enter a valid mobile number, for example (555) 123-4567 or +44 7700 900123.' }, { status: 400 });
    }
    const dob = /^\d{4}-\d{2}-\d{2}$/.test(String(body.date_of_birth || '')) ? body.date_of_birth : null;
    const smsOptIn = body.sms_opt_in === true && Boolean(phone);

    const update: Record<string, unknown> = {
      first_name: firstName,
      phone,
      date_of_birth: dob,
      sms_opt_in: smsOptIn,
      onboarded: true,
    };
    if (smsOptIn) update.sms_consent_at = new Date().toISOString();

    // The role can only be chosen during first setup.
    let role = user.user_type || 'player';
    if (!user.onboarded) {
      role = ROLES.includes(body.user_type) ? body.user_type : 'player';
      update.user_type = role;
    }

    if (role === 'player') {
      const age = parseInt(body.age, 10);
      update.age = Number.isFinite(age) && age >= 5 && age <= 99 ? age : null;
      update.coaching_goal = GOALS.includes(body.coaching_goal) ? body.coaching_goal : null;
    }

    await base44.asServiceRole.entities.User.update(user.id, update);
    return Response.json({ ok: true, user_type: role });
  } catch (error) {
    return serverError('completeProfile', error);
  }
});
