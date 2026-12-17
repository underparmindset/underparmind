import { createClientFromRequest } from 'npm:@base44/sdk@0.8.67';
import Stripe from 'npm:stripe@17.3.1';
import { SUBSCRIPTION_PRICES, VALID_TIERS, mapSubscriptionStatus } from '../../shared/stripeConfig.ts';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY'));
  const webhookSecret = Deno.env.get('STRIPE_WEBHOOK_SECRET');
  if (!webhookSecret) {
    console.error('STRIPE_WEBHOOK_SECRET not set');
    return Response.json({ error: 'Webhook not configured' }, { status: 500 });
  }

  let event;
  try {
    const body = await req.text();
    event = await stripe.webhooks.constructEventAsync(body, req.headers.get('stripe-signature'), webhookSecret);
  } catch (error) {
    console.error('Webhook signature check failed:', error);
    return Response.json({ error: 'Invalid signature' }, { status: 400 });
  }

  try {
    const Users = base44.asServiceRole.entities.User;

    // Find the app user for a Stripe object: metadata.user_id first (set on the
    // checkout session and the subscription), then the stored customer ID.
    const findUserId = async (userIdHint: string | undefined, customerId: string | null): Promise<string | null> => {
      if (userIdHint) {
        const u = await Users.get(userIdHint).catch(() => null);
        if (u) return u.id;
      }
      if (customerId) {
        const users = await Users.filter({ stripe_customer_id: customerId });
        if (users.length > 0) return users[0].id;
      }
      return null;
    };

    const tierFromPrice = (priceId?: string | null) => (priceId && SUBSCRIPTION_PRICES[priceId]) || null;

    // Sync status and tier from a subscription object.
    const syncSubscription = async (sub: any) => {
      const customerId = typeof sub.customer === 'string' ? sub.customer : sub.customer?.id;
      const userId = await findUserId(sub.metadata?.user_id, customerId);
      if (!userId) return;
      const update: Record<string, unknown> = { subscription_status: mapSubscriptionStatus(sub.status) };
      const tier = tierFromPrice(sub.items?.data?.[0]?.price?.id);
      if (tier) update.subscription_tier = tier;
      if (customerId) update.stripe_customer_id = customerId;
      await Users.update(userId, update);
    };

    switch (event.type) {
      case 'checkout.session.completed': {
        const session: any = event.data.object;
        const userId = session.metadata?.user_id;
        if (!userId) break;
        const update: Record<string, unknown> = {};
        // One-time (coaching) checkouts usually have no customer: never wipe a stored ID.
        if (session.customer) update.stripe_customer_id = session.customer;
        // Only subscription checkouts grant an entitlement, and only server-derived tiers count.
        if (session.mode === 'subscription' && VALID_TIERS.includes(session.metadata?.tier)) {
          update.subscription_status = 'active';
          update.subscription_tier = session.metadata.tier;
        }
        if (Object.keys(update).length) await Users.update(userId, update);
        break;
      }

      case 'customer.subscription.created':
      case 'customer.subscription.updated':
        await syncSubscription(event.data.object);
        break;

      case 'customer.subscription.deleted': {
        const sub: any = event.data.object;
        const customerId = typeof sub.customer === 'string' ? sub.customer : sub.customer?.id;
        // Don't cancel a user who still has another live subscription.
        const others = customerId
          ? await stripe.subscriptions.list({ customer: customerId, status: 'all', limit: 10 })
          : { data: [] };
        const live = others.data.find((s: any) => s.id !== sub.id && ['active', 'trialing', 'past_due'].includes(s.status));
        await syncSubscription(live || sub);
        break;
      }

      case 'invoice.paid':
      case 'invoice.payment_failed': {
        const invoice: any = event.data.object;
        const subId = typeof invoice.subscription === 'string' ? invoice.subscription : invoice.subscription?.id;
        if (subId) {
          // Re-read the subscription so status and tier match Stripe exactly.
          await syncSubscription(await stripe.subscriptions.retrieve(subId));
        } else if (event.type === 'invoice.payment_failed') {
          const userId = await findUserId(undefined, invoice.customer);
          if (userId) await Users.update(userId, { subscription_status: 'past_due' });
        }
        break;
      }
    }

    return Response.json({ received: true });
  } catch (error) {
    console.error('Webhook handling error:', error);
    // 500 so Stripe retries the event.
    return Response.json({ error: 'Webhook handling failed' }, { status: 500 });
  }
});
