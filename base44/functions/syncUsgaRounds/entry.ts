import { createClientFromRequest } from 'npm:@base44/sdk@0.8.67';
import { hasActiveSubscription, serverError } from '../../shared/security.ts';
import { syncLink, usgaAvailableTo, usgaConfigured, usgaEnv } from '../../shared/usga.ts';

// Runs hourly. Each run takes the players who have waited longest, so everyone
// is refreshed about once a day without one long run.
const MIN_AGE_MS = 20 * 60 * 60 * 1000;
const TIME_BUDGET_MS = 40 * 1000;
const PARALLEL = 5;
const PAGE = 500;

Deno.serve(async (req) => {
  try {
    const started = Date.now();
    const base44 = createClientFromRequest(req);

    // Only admins (incl. platform-scheduled runs) may sync everyone.
    const caller = await base44.auth.me().catch(() => null);
    if (!caller || caller.role !== 'admin') return Response.json({ error: 'Unauthorized' }, { status: 403 });
    if (!usgaConfigured()) return Response.json({ skipped: 'USGA is not configured' });

    const svc = base44.asServiceRole.entities;
    const links: any[] = [];
    for (let skip = 0; ; skip += PAGE) {
      const page = await svc.UsgaLink.filter({ environment: usgaEnv() }, 'created_date', PAGE, skip);
      links.push(...page);
      if (page.length < PAGE) break;
    }
    const lastTry = (l: any) => (l.last_attempt_at ? Date.parse(l.last_attempt_at) : 0);
    const due = links
      .filter((l) => l.verified_at && (l.status === 'approved' || l.status === 'pending') && started - lastTry(l) > MIN_AGE_MS)
      .sort((a, b) => lastTry(a) - lastTry(b));

    let synced = 0;
    let failed = 0;
    let skipped = 0;
    let next = 0;
    while (next < due.length && Date.now() - started < TIME_BUDGET_MS) {
      const batch = due.slice(next, next + PARALLEL);
      next += batch.length;
      const results = await Promise.allSettled(batch.map(async (link) => {
        const player = await svc.User.get(link.player_id).catch(() => null);
        if (!player || !hasActiveSubscription(player) || !usgaAvailableTo(player)) {
          await svc.UsgaLink.update(link.id, { last_attempt_at: new Date().toISOString() });
          return false;
        }
        await syncLink(svc, link);
        return true;
      }));
      for (const r of results) {
        if (r.status === 'rejected') { failed++; console.error('USGA sync failed:', (r.reason as Error)?.message); }
        else if (r.value) synced++;
        else skipped++;
      }
    }

    return Response.json({ synced, failed, skipped, waiting: due.length - next });
  } catch (error) {
    return serverError('syncUsgaRounds', error);
  }
});
