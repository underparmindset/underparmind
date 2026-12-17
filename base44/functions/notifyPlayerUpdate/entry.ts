import { createClientFromRequest } from 'npm:@base44/sdk@0.8.67';
import { APP_URL } from '../../shared/stripeConfig.ts';
import { isTrustedConnection, maskPhone, plainText, serverError, textableNumber } from '../../shared/security.ts';

const SMS_FOOTER = ' Reply STOP to opt out.';

export default async function (req: Request) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch(() => null);
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const { type, record_id } = await req.json().catch(() => ({}));
    if (!type || !record_id) {
      return Response.json({ error: 'type and record_id required' }, { status: 400 });
    }

    const svc = base44.asServiceRole;
    let playerId: string | null = null;
    let eventTitle = '';
    let eventLine = '';
    let extraLine = '';

    if (type === 'gym') {
      const progress = await svc.entities.ModuleProgress.get(record_id).catch(() => null);
      if (!progress || !progress.completed) {
        return Response.json({ ok: true, skipped: 'not a completion event' });
      }
      playerId = progress.created_by_id;
      const mod = await svc.entities.GymModule.get(progress.module_id).catch(() => null);
      const dayNames: Record<number, string> = { 1: 'Monday', 2: 'Tuesday', 3: 'Wednesday', 4: 'Thursday', 5: 'Friday' };
      const weekLabel = mod ? (mod.week_label || ('Week ' + mod.week_number)) : '';
      const dayLabel = mod ? (dayNames[mod.day_number] || ('Day ' + mod.day_number)) : '';
      eventTitle = 'Mental Gym session completed';
      eventLine = mod ? `${weekLabel} · ${dayLabel}: ${mod.title}` : 'A Mental Gym session was completed';
      extraLine = mod ? mod.summary : '';
    } else if (type === 'goal') {
      const goal = await svc.entities.Goal.get(record_id).catch(() => null);
      if (!goal) return Response.json({ ok: true, skipped: 'goal not found' });
      playerId = goal.created_by_id;
      const statusLabel = goal.status === 'hit' ? 'Goal achieved' : goal.status === 'missed' ? 'Goal missed' : 'In progress';
      eventTitle = goal.status === 'hit' ? 'Goal achieved' : (goal.status === 'missed' ? 'Goal missed' : 'New goal set');
      eventLine = goal.goal_text;
      extraLine = `${statusLabel} · Horizon: ${goal.horizon}`;
    } else {
      return Response.json({ error: 'Unknown notification type' }, { status: 400 });
    }

    if (!playerId) return Response.json({ ok: true, skipped: 'no player on record' });

    // Player-written text is placed in an email template and an SMS: strip markup and cap length.
    eventTitle = plainText(eventTitle, 80);
    eventLine = plainText(eventLine, 200);
    extraLine = plainText(extraLine, 200);

    let playerName = 'Your player';
    const player = await svc.entities.User.get(playerId).catch(() => null);
    if (player) playerName = plainText(player.first_name || player.full_name || playerName, 60);

    // Only coaches/parents linked through a trusted, accepted invitation are notified.
    const connections = await svc.entities.PlayerConnection.filter({ player_id: playerId, status: 'accepted' });
    const coachIds = [...new Set(connections.map((c) => c.coach_parent_id).filter(Boolean))];
    const coaches = (await Promise.all(coachIds.map((id) => svc.entities.User.get(id).catch(() => null)))).filter(Boolean);
    const recipients = coaches.filter((coach) =>
      coach.email && connections.some((c) => isTrustedConnection(c, coach))
    );

    if (recipients.length === 0) {
      return Response.json({ ok: true, sent: 0, reason: 'no connected parents/coaches' });
    }

    const emailResults = await Promise.allSettled(recipients.map((rc) =>
      svc.integrations.Core.SendEmail({
        to: rc.email,
        template_name: 'PlayerProgressUpdate',
        variables: {
          player_name: playerName,
          event_title: eventTitle,
          event_line: eventLine,
          extra_line: extraLine,
          cta_label: 'View player dashboard',
          cta_url: `${APP_URL}/player/${encodeURIComponent(playerId!)}`
        }
      })
    ));
    const emailsSent = emailResults.filter((r) => r.status === 'fulfilled').length;
    emailResults.filter((r) => r.status === 'rejected').forEach((r: any) => console.error('Email send failed:', r.reason));

    // SMS only to recipients who opted in and confirmed their number by code.
    const accountSid = Deno.env.get('TWILIO_ACCOUNT_SID');
    const authToken = Deno.env.get('TWILIO_AUTH_TOKEN');
    const fromNumber = Deno.env.get('TWILIO_PHONE_NUMBER');
    let smsSent = 0;
    const smsRecipients = recipients.filter((rc) => textableNumber(rc));
    if (smsRecipients.length > 0 && accountSid && authToken && fromNumber) {
      const auth = btoa(`${accountSid}:${authToken}`);
      const twilioUrl = `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`;
      const shortLine = eventLine.length > 100 ? eventLine.slice(0, 97) + '...' : eventLine;
      const smsBody = `Under Par Mindset: ${playerName} — ${eventTitle}: ${shortLine}${SMS_FOOTER}`;
      const smsResults = await Promise.allSettled(smsRecipients.map(async (rc) => {
        const res = await fetch(twilioUrl, {
          method: 'POST',
          headers: { 'Authorization': `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ From: fromNumber, To: textableNumber(rc)!, Body: smsBody }).toString(),
          signal: AbortSignal.timeout(10000)
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          // 21610: recipient replied STOP — record the opt-out.
          if (err?.code === 21610) await svc.entities.User.update(rc.id, { sms_opt_in: false }).catch(() => {});
          throw new Error(`Twilio ${res.status} ${err?.code || ''} to ${maskPhone(textableNumber(rc))}`);
        }
      }));
      smsSent = smsResults.filter((r) => r.status === 'fulfilled').length;
      smsResults.filter((r) => r.status === 'rejected').forEach((r: any) => console.error('SMS send failed:', r.reason?.message));
    }

    return Response.json({ ok: true, sent: emailsSent, sms_sent: smsSent, recipients: recipients.length });
  } catch (error) {
    return serverError('notifyPlayerUpdate', error);
  }
}
