// Shared Stripe configuration used by checkout, portal, webhook, and booking
// backend functions. Keeping this in one place ensures pricing/tier decisions
// are made server-side and consistently across endpoints.

// The app's primary public URL (used in emails and as the redirect fallback).
export const APP_URL = 'https://app.underparmindset.com';

// Only these origins may be used as Stripe redirect targets (success/cancel/return).
// Includes the custom domain so users who start checkout there come back to it
// (and stay signed in) rather than landing on the base44.app domain.
export const ALLOWED_ORIGINS = [
  'https://master-mental-golf.base44.app',
  APP_URL,
];

// Pick the caller's origin when it is one of ours, otherwise the primary domain.
export function resolveOrigin(req: Request): string {
  const requestOrigin = req.headers.get('origin');
  return requestOrigin && ALLOWED_ORIGINS.includes(requestOrigin) ? requestOrigin : ALLOWED_ORIGINS[0];
}

// Subscription price IDs mapped to the entitlement tier they grant.
// The tier is derived from the priceId server-side — never trusted from the client.
export const SUBSCRIPTION_PRICES: Record<string, string> = {
  'price_1TlyeLRluJwLogLmSM4I8uy8': 'monthly',
  'price_1TlyeKRluJwLogLmVEPJdkPo': 'quarterly',
  'price_1TlyeKRluJwLogLmUivbCGOM': 'annual',
};

// Tiers that are valid subscription entitlements.
export const VALID_TIERS = ['monthly', 'quarterly', 'annual'];

// One-time coaching session price ID.
export const COACHING_PRICE_ID = 'price_1TlyeNRluJwLogLmRLgiY5KB';

// Stripe subscription status -> the app's User.subscription_status enum.
export function mapSubscriptionStatus(stripeStatus: string): string {
  switch (stripeStatus) {
    case 'active': return 'active';
    case 'trialing': return 'trialing';
    case 'past_due':
    case 'unpaid': return 'past_due';
    case 'canceled':
    case 'incomplete_expired': return 'cancelled';
    default: return 'none'; // incomplete, paused
  }
}
