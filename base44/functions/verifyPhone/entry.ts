import { createClientFromRequest } from 'npm:@base44/sdk@0.8.67';
import { maskPhone, normalizePhone, serverError } from '../../shared/security.ts';

// Confirms that the signed-in user controls the phone number on their profile.
//   { action: 'send' }                 texts a 6-digit code to that number
//   { action: 'confirm', code: '123456' } checks it
// Texts are only sent to numbers confirmed here (see textableNumber).
const CODE_TTL_MS = 10 * 60 * 1000;
const RESEND_AFTER_MS = 60 * 1000;
const MAX_SENDS_PER_DAY = 5;
const MAX_ATTEMPTS = 5;

// Users can read their own User record, so the stored value must not be
// brute-forceable offline (a 6-digit code has only a million values): it is an
// HMAC keyed with a server-only secret, never a plain hash.
async function codeMac(text: string): Promise<string> {
  const secret = Deno.env.get('PHONE_CODE_SECRET') || Deno.env.get('TWILIO_AUTH_TOKEN');
  if (!secret) throw new Error('No secret available for phone verification codes');
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const buf = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function sameHash(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function sixDigitCode(): string {
  const n = crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000;
  return n.toString().padStart(6, '0');
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch(() => null);
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const phone = normalizePhone(user.phone);
    if (!phone) {
      return Response.json({ error: 'Save a valid mobile number first.' }, { status: 400 });
    }
    if (user.phone_verified_number === phone) {
      return Response.json({ verified: true });
    }

    const svc = base44.asServiceRole.entities;
    const now = Date.now();

    if (body.action === 'send') {
      const lastSent = user.phone_code_sent_at ? Date.parse(user.phone_code_sent_at) : 0;
      if (now - lastSent < RESEND_AFTER_MS) {
        return Response.json({ error: 'Please wait a minute before requesting another code.' }, { status: 429 });
      }
      const today = new Date().toISOString().slice(0, 10);
      const sentToday = user.phone_code_day === today ? (user.phone_code_day_count || 0) : 0;
      if (sentToday >= MAX_SENDS_PER_DAY) {
        return Response.json({ error: 'Too many codes today. Please try again tomorrow.' }, { status: 429 });
      }

      const accountSid = Deno.env.get('TWILIO_ACCOUNT_SID');
      const authToken = Deno.env.get('TWILIO_AUTH_TOKEN');
      const fromNumber = Deno.env.get('TWILIO_PHONE_NUMBER');
      if (!accountSid || !authToken || !fromNumber) {
        return Response.json({ error: 'Text messages are not available right now.' }, { status: 503 });
      }

      const code = sixDigitCode();
      // Record the attempt before sending, so a failed send still counts toward the limits.
      await svc.User.update(user.id, {
        phone_code_hash: await codeMac(`${user.id}:${phone}:${code}`),
        phone_code_expires: new Date(now + CODE_TTL_MS).toISOString(),
        phone_code_attempts: 0,
        phone_code_sent_at: new Date(now).toISOString(),
        phone_code_day: today,
        phone_code_day_count: sentToday + 1,
      });

      const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`, {
        method: 'POST',
        headers: {
          'Authorization': `Basic ${btoa(`${accountSid}:${authToken}`)}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          From: fromNumber,
          To: phone,
          Body: `Your Under Par Mindset code is ${code}. It expires in 10 minutes. If you didn't ask for it, ignore this text.`,
        }).toString(),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        console.error(`verifyPhone: Twilio ${res.status} ${err?.code || ''} to ${maskPhone(phone)}`);
        if (err?.code === 21610) {
          return Response.json({ error: 'This number has opted out of our texts. Reply START to us to opt back in, then try again.' }, { status: 400 });
        }
        if (err?.code === 21211 || err?.code === 21614) {
          return Response.json({ error: "That number can't receive texts. Check it and try again." }, { status: 400 });
        }
        return Response.json({ error: "We couldn't send the code. Please try again." }, { status: 502 });
      }
      return Response.json({ sent: true, to: maskPhone(phone) });
    }

    if (body.action === 'confirm') {
      const code = String(body.code || '').replace(/\D/g, '');
      const expires = user.phone_code_expires ? Date.parse(user.phone_code_expires) : 0;
      if (!user.phone_code_hash || now > expires) {
        return Response.json({ error: 'That code has expired. Request a new one.' }, { status: 400 });
      }
      const attempts = user.phone_code_attempts || 0;
      if (attempts >= MAX_ATTEMPTS) {
        return Response.json({ error: 'Too many tries. Request a new code.' }, { status: 429 });
      }
      const ok = code.length === 6 && sameHash(await codeMac(`${user.id}:${phone}:${code}`), user.phone_code_hash);
      if (!ok) {
        await svc.User.update(user.id, { phone_code_attempts: attempts + 1 });
        return Response.json({ error: "That code isn't right. Check it and try again." }, { status: 400 });
      }
      await svc.User.update(user.id, {
        phone_verified_number: phone,
        phone_code_hash: null,
        phone_code_expires: null,
        phone_code_attempts: 0,
      });
      return Response.json({ verified: true });
    }

    return Response.json({ error: 'Unknown action' }, { status: 400 });
  } catch (error) {
    return serverError('verifyPhone', error);
  }
});
