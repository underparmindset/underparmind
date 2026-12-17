import { createClientFromRequest } from 'npm:@base44/sdk@0.8.67';
import { hasActiveSubscription, maskPhone, serverError, textableNumber } from '../../shared/security.ts';

const PAGE = 500;
const BATCH = 10;
const SMS_FOOTER = ' Reply STOP to opt out.';

const MESSAGES: Record<string, string> = {
  win_the_day: "Good morning! Don't forget to fill out your Win The Day report — start your day with intention and purpose.",
  mental_gym: "Time to train your mind! Check out today's Mental Gym content and keep building your mental game.",
  goals: 'Weekly goal check-in! Take a few minutes to review and set your goals for the week ahead.',
};

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);

    // Only admins (incl. platform-scheduled runs) may trigger mass SMS.
    const caller = await base44.auth.me().catch(() => null);
    if (!caller || caller.role !== 'admin') {
      return Response.json({ error: 'Unauthorized' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const reminderType = body.reminder_type || 'win_the_day';
    const messageBody = MESSAGES[reminderType];
    if (!messageBody) return Response.json({ error: 'Invalid reminder_type' }, { status: 400 });

    const accountSid = Deno.env.get('TWILIO_ACCOUNT_SID');
    const authToken = Deno.env.get('TWILIO_AUTH_TOKEN');
    const fromNumber = Deno.env.get('TWILIO_PHONE_NUMBER');
    if (!accountSid || !authToken || !fromNumber) {
      return Response.json({ error: 'SMS is not configured' }, { status: 500 });
    }

    const svc = base44.asServiceRole.entities;

    // Page through every user (not just the newest 500).
    const users: any[] = [];
    for (let skip = 0; ; skip += PAGE) {
      const page = await svc.User.list('-created_date', PAGE, skip);
      users.push(...page);
      if (page.length < PAGE) break;
    }

    // Players are identified by user_type (role is the platform role: user/admin).
    // Only subscribed, onboarded players who opted in to SMS are texted.
    let recipients = users.filter((u) =>
      (u.user_type || 'player') === 'player' &&
      u.onboarded === true &&
      textableNumber(u) &&
      hasActiveSubscription(u)
    );

    if (reminderType === 'win_the_day') {
      const today = new Date().toISOString().split('T')[0];
      const reports = await svc.FocusReport.filter({ report_date: today, submitted: true }, '-created_date', 5000);
      const submittedIds = new Set(reports.map((r) => r.created_by_id));
      recipients = recipients.filter((p) => !submittedIds.has(p.id));
    }

    if (recipients.length === 0) {
      return Response.json({ reminder_type: reminderType, sent: 0, failed: 0, total_recipients: 0 });
    }

    const auth = btoa(`${accountSid}:${authToken}`);
    const twilioUrl = `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`;
    let sent = 0;
    let failed = 0;

    const sendOne = async (player: any) => {
      const response = await fetch(twilioUrl, {
        method: 'POST',
        headers: { 'Authorization': `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ From: fromNumber, To: textableNumber(player)!, Body: messageBody + SMS_FOOTER }).toString(),
        signal: AbortSignal.timeout(10000),
      });
      if (response.ok) return;
      const err = await response.json().catch(() => ({}));
      // 21610: the number replied STOP — record the opt-out so we stop trying.
      if (err?.code === 21610) await svc.User.update(player.id, { sms_opt_in: false }).catch(() => {});
      throw new Error(`Twilio ${response.status} ${err?.code || ''} to ${maskPhone(textableNumber(player))}`);
    };

    // Send in parallel batches.
    for (let i = 0; i < recipients.length; i += BATCH) {
      const results = await Promise.allSettled(recipients.slice(i, i + BATCH).map(sendOne));
      for (const r of results) {
        if (r.status === 'fulfilled') sent++;
        else { failed++; console.error('SMS reminder failed:', (r.reason as Error)?.message); }
      }
    }

    return Response.json({ reminder_type: reminderType, sent, failed, total_recipients: recipients.length });
  } catch (error) {
    return serverError('sendSmsReminders', error);
  }
});
