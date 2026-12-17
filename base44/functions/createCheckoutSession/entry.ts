import { createClientFromRequest } from 'npm:@base44/sdk@0.8.67';
import Stripe from 'npm:stripe@17.3.1';
import { SUBSCRIPTION_PRICES, COACHING_PRICE_ID, resolveOrigin } from '../../shared/stripeConfig.ts';
import { serverError } from '../../shared/security.ts';

const CHECKOUTS_PER_HOUR = 10;

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);

    // Checkout requires sign-in: purchases are linked to the account, and
    // anonymous callers can't flood Stripe sessions or redemption records.
    const user = await base44.auth.me().catch(() => null);
    if (!user) return Response.json({ error: 'Please sign in to continue to checkout.' }, { status: 401 });

    const { priceId, promoCode } = await req.json().catch(() => ({}));
    if (!priceId) return Response.json({ error: 'Missing priceId' }, { status: 400 });

    // Mode and entitlement tier come from a server-side allowlist keyed by priceId.
    let checkoutMode: 'subscription' | 'payment';
    let tier: string;
    if (SUBSCRIPTION_PRICES[priceId]) {
      checkoutMode = 'subscription';
      tier = SUBSCRIPTION_PRICES[priceId];
    } else if (priceId === COACHING_PRICE_ID) {
      checkoutMode = 'payment';
      tier = 'Coaching Session';
    } else {
      return Response.json({ error: 'Invalid priceId' }, { status: 400 });
    }

    const redemptions = base44.asServiceRole.entities.BookingRedemption;
    if (checkoutMode === 'payment') {
      const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
      const recent = await redemptions.filter({ user_id: user.id, created_date: { $gte: since } });
      if (recent.length >= CHECKOUTS_PER_HOUR) {
        return Response.json({ error: 'Too many checkout attempts. Please try again later.' }, { status: 429 });
      }
    }

    const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY'));
    const origin = resolveOrigin(req);

    // Only customer-facing promotion codes are accepted — never a raw coupon ID.
    let discounts;
    if (promoCode) {
      const cleanPromoCode = String(promoCode).trim().slice(0, 100);
      const promoCodes = await stripe.promotionCodes
        .list({ code: cleanPromoCode, active: true, limit: 1 })
        .catch(() => ({ data: [] as any[] }));
      if (promoCodes.data.length === 0) {
        return Response.json({ error: 'Invalid or expired promo code.' }, { status: 400 });
      }
      discounts = [{ promotion_code: promoCodes.data[0].id }];
    }

    const metadata = { base44_app_id: Deno.env.get('BASE44_APP_ID') || '', user_id: user.id, tier };
    const params = {
      mode: checkoutMode,
      line_items: [{ price: priceId, quantity: 1 }],
      ...(discounts ? { discounts } : {}),
      ...(checkoutMode === 'subscription' ? { subscription_data: { metadata } } : {}),
      success_url: checkoutMode === 'payment'
        ? `${origin}/booking?checkout=success&session_id={CHECKOUT_SESSION_ID}`
        : `${origin}/?checkout=success`,
      cancel_url: checkoutMode === 'payment' ? `${origin}/coaching?checkout=cancelled` : `${origin}/pricing?checkout=cancelled`,
      metadata,
    };
    // Reuse the stored Stripe customer when it still exists; otherwise prefill the email.
    let session;
    try {
      session = await stripe.checkout.sessions.create(
        user.stripe_customer_id ? { ...params, customer: user.stripe_customer_id } : { ...params, customer_email: user.email }
      );
    } catch (e: any) {
      if (!user.stripe_customer_id || e?.code !== 'resource_missing') throw e;
      session = await stripe.checkout.sessions.create({ ...params, customer_email: user.email });
    }

    // Single-use redemption record so the booking step can claim it race-free.
    if (checkoutMode === 'payment') {
      await redemptions.create({ checkout_session_id: session.id, status: 'pending', user_id: user.id })
        .catch((e) => console.error('Failed to create booking redemption record:', e));
    }

    return Response.json({ url: session.url });
  } catch (error) {
    return serverError('createCheckoutSession', error);
  }
});
