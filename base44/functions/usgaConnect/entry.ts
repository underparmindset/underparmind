import { createClientFromRequest } from 'npm:@base44/sdk@0.8.67';
import { hasActiveSubscription, isCoachOrParent, plainText, serverError } from '../../shared/security.ts';
import {
  accessStatus, approveOnTestServer, deleteImportedRounds, findGolfer, requestAccess, revokeAccess, syncLink,
  usgaAvailableTo, usgaEnv,
} from '../../shared/usga.ts';

// Connects a player to their USGA scoring record.
//   status | start {golferId, lastName} | confirm {code} | request_access |
//   sync | rate {roundId, ...ratings} | disconnect | sandbox_approve
//
// USGA approves this app as a whole, not each app user. So before a Handicap ID
// is linked, the player must prove it is theirs through the email USGA has on
// file, and an ID can be linked to one account only.
const CODE_TTL_MS = 15 * 60 * 1000;
const MAX_CODE_ATTEMPTS = 5;
const MAX_LOOKUPS_PER_DAY = 5;
const REQUEST_AGAIN_MS = 10 * 60 * 1000;
const SYNC_AGAIN_MS = 5 * 60 * 1000;
const CHECK_AGAIN_MS = 10 * 1000;
const RATING_LIMITS: Record<string, [number, number]> = {
  calm_rating: [1, 10], routine_pct: [0, 100], reset_rating: [1, 10], focus6_rating: [1, 10],
};

const fail = (error: string, status = 400) => Response.json({ error }, { status });
const since = (value: string | null | undefined) => (value ? Date.now() - Date.parse(value) : Infinity);

async function codeMac(text: string): Promise<string> {
  const secret = Deno.env.get('PHONE_CODE_SECRET') || Deno.env.get('USGA_API_PASSWORD');
  if (!secret) throw new Error('No secret available for USGA email codes');
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', key, enc.encode(`usga:${text}`));
  return Array.from(new Uint8Array(mac)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function sameHash(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function sixDigitCode(): string {
  return (crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).toString().padStart(6, '0');
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch(() => null);
    if (!user) return fail('Unauthorized', 401);
    if (isCoachOrParent(user)) return fail('Only players can connect to USGA', 403);

    const body = await req.json().catch(() => ({}));
    const action = body?.action;
    const available = usgaAvailableTo(user);
    const svc = base44.asServiceRole.entities;
    let link = (await svc.UsgaLink.filter({ player_id: user.id }, 'created_date', 1))[0] || null;

    // Test-server data must not survive a switch to another server.
    if (available && link && link.environment && link.environment !== usgaEnv()) {
      await deleteImportedRounds(svc, user.id);
      await svc.UsgaLink.delete(link.id);
      link = null;
    }

    const view = () => Response.json({
      available,
      testServer: available && usgaEnv() !== 'production',
      status: link?.status || 'none',
      golferId: link?.verified_at ? link.golfer_id : null,
      golferName: link?.verified_at ? link.golfer_name : null,
      lastSyncAt: link?.last_sync_at || null,
    });
    const save = async (fields: any) => {
      link = link
        ? { ...link, ...(await svc.UsgaLink.update(link.id, fields)), ...fields }
        : await svc.UsgaLink.create({ player_id: user.id, ...fields });
    };

    if (action === 'status') return view();

    if (action === 'disconnect') {
      if (!link) return view();
      if (available && link.verified_at) {
        await revokeAccess(link.golfer_id).catch((e) => console.error('usgaConnect: revoke failed:', e?.message));
      }
      await deleteImportedRounds(svc, user.id);
      // The row stays so that reconnecting can't reset the daily lookup limit.
      await save({
        status: 'none', golfer_id: null, golfer_name: null, golfer_last_name: null, verified_at: null, code_hash: null, code_expires: null,
        access_requested_at: null, last_sync_at: null, last_attempt_at: null,
      });
      return view();
    }

    if (!hasActiveSubscription(user)) return fail('An active subscription is required.', 402);

    if (action === 'rate') {
      const round = typeof body.roundId === 'string' ? await svc.ImportedRound.get(body.roundId).catch(() => null) : null;
      if (!round || round.player_id !== user.id) return fail('Round not found', 404);
      const ratings: Record<string, number> = {};
      for (const [field, [min, max]] of Object.entries(RATING_LIMITS)) {
        const value = body[field];
        if (typeof value !== 'number' || !(value >= min && value <= max)) return fail('Please set all four ratings.');
        ratings[field] = value;
      }
      await svc.ImportedRound.update(round.id, ratings);
      return Response.json({ saved: true });
    }

    if (!available) return fail('USGA import is not available yet.', 503);

    // Refuses an ID another account has already proven to own.
    const takenByOther = async (golferId: string) =>
      (await svc.UsgaLink.filter({ golfer_id: golferId, environment: usgaEnv() }))
        .some((l: any) => l.verified_at && l.player_id !== user.id);
    const TAKEN = 'This Handicap ID is already connected to another account. Disconnect it there first, or contact support.';

    // Ownership is proven: ask USGA for access unless the golfer already gave it.
    const finishLink = async (golferId: string, email: string) => {
      await save({ verified_at: new Date().toISOString(), status: 'pending', code_hash: null, code_expires: null, code_attempts: 0 });
      if ((await accessStatus(golferId)) === 'approved') {
        await save({ status: await syncLink(svc, link) });
      } else {
        await requestAccess(golferId, email);
        await save({ access_requested_at: new Date().toISOString() });
      }
      return view();
    };

    if (action === 'start') {
      if (link?.verified_at) return fail('Disconnect your current Handicap ID first.');
      const golferId = String(body.golferId ?? '').replace(/[\s-]/g, '').replace(/^0+/, '');
      const lastName = plainText(body.lastName, 60).replace(/%/g, '').trim();
      if (!/^\d{4,10}$/.test(golferId)) return fail('Enter your Handicap ID using numbers only.');
      if (!lastName) return fail('Enter your last name as it appears on your USGA record.');

      const today = new Date().toISOString().slice(0, 10);
      const tries = link?.try_day === today ? (link.try_count || 0) : 0;
      if (tries >= MAX_LOOKUPS_PER_DAY) return fail('Too many tries today. Please try again tomorrow.', 429);
      await save({ environment: usgaEnv(), status: 'none', code_hash: null, try_day: today, try_count: tries + 1 });

      const golfer = await findGolfer(golferId, lastName);
      if (!golfer) return fail("We couldn't find an active golfer with that Handicap ID and last name.", 404);
      if (await takenByOther(golferId)) return fail(TAKEN, 409);
      await save({ golfer_id: golferId, golfer_name: golfer.name, golfer_last_name: golfer.lastName });

      // Test golfers have made-up addresses that can't receive a code.
      const testing = usgaEnv() !== 'production' && user.role === 'admin';
      const ownEmail = golfer.email && golfer.email === String(user.email || '').trim().toLowerCase();
      if (testing || ownEmail) return await finishLink(golferId, golfer.email || user.email);

      if (!golfer.email) return fail('USGA has no email for this golfer. Ask your golf club to add one, then try again.');
      const code = sixDigitCode();
      await save({
        status: 'code_sent',
        code_hash: await codeMac(`${user.id}:${golferId}:${code}`),
        code_expires: new Date(Date.now() + CODE_TTL_MS).toISOString(),
        code_attempts: 0,
      });
      try {
        await base44.asServiceRole.integrations.Core.SendEmail({
          to: golfer.email,
          subject: 'Your Under Par Mindset code',
          body: `<p>Your code is <strong>${code}</strong>. It expires in 15 minutes.</p>`
            + '<p>Someone is connecting your USGA scoring record to an Under Par Mindset account. '
            + "If that isn't you or your child, ignore this email and don't share the code.</p>",
        });
      } catch (e) {
        console.error('usgaConnect: code email failed:', (e as Error)?.message);
        await save({ status: 'none', code_hash: null });
        return fail("We couldn't email the address USGA has on file. If you can, use the same email for both accounts, or contact support.", 502);
      }
      return view();
    }

    if (action === 'confirm') {
      const code = String(body.code ?? '').replace(/\D/g, '');
      if (link?.status !== 'code_sent' || !link.code_hash || Date.now() > Date.parse(link.code_expires)) {
        return fail('That code has expired. Start again to get a new one.');
      }
      if ((link.code_attempts || 0) >= MAX_CODE_ATTEMPTS) return fail('Too many tries. Start again to get a new code.', 429);
      if (code.length !== 6 || !sameHash(await codeMac(`${user.id}:${link.golfer_id}:${code}`), link.code_hash)) {
        await save({ code_attempts: (link.code_attempts || 0) + 1 });
        return fail("That code isn't right. Check it and try again.");
      }
      if (await takenByOther(link.golfer_id)) return fail(TAKEN, 409);
      const golfer = await findGolfer(link.golfer_id, link.golfer_last_name);
      return await finishLink(link.golfer_id, golfer?.email || user.email);
    }

    if (!link?.verified_at) return fail('Connect your Handicap ID first.');

    if (action === 'request_access') {
      if (link.status === 'approved') return view();
      if (since(link.access_requested_at) < REQUEST_AGAIN_MS) {
        return fail('We just asked USGA to email you. Please wait 10 minutes before asking again.', 429);
      }
      const golfer = await findGolfer(link.golfer_id, link.golfer_last_name);
      await requestAccess(link.golfer_id, golfer?.email || user.email);
      await save({ status: 'pending', access_requested_at: new Date().toISOString() });
      return view();
    }

    if (action === 'sandbox_approve') {
      if (usgaEnv() === 'production' || user.role !== 'admin') return fail('Unknown action');
      await approveOnTestServer(link.golfer_id);
      await save({ status: await syncLink(svc, link) });
      return view();
    }

    if (action === 'sync') {
      if (link.status === 'approved' && since(link.last_sync_at) < SYNC_AGAIN_MS) return view();
      if (since(link.last_attempt_at) < CHECK_AGAIN_MS) return view();
      const status = await syncLink(svc, link);
      link = { ...link, ...(await svc.UsgaLink.get(link.id)), status };
      return view();
    }

    return fail('Unknown action');
  } catch (error) {
    return serverError('usgaConnect', error);
  }
});
