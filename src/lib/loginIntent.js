// Login CSRF protection for the ?access_token= hand-back.
//
// After a redirect sign-in (Google, Apple, the platform login page, MFA), the
// platform sends the browser back with ?access_token=… in the URL. Without a
// check, anyone could send a victim a link with *their own* token and silently
// sign the victim into the attacker's account. So a token in the URL is only
// accepted when this tab started a sign-in shortly before.

const KEY = "base44_login_pending";
const MAX_AGE_MS = 30 * 60 * 1000;

// Call right before leaving the app to sign in.
export function markLoginPending() {
  try {
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    // storage unavailable: the URL token will be ignored and the user signs in again
  }
}

// True (once) when a sign-in started from this tab within the last 30 minutes.
export function consumeLoginPending() {
  try {
    const started = Number(sessionStorage.getItem(KEY));
    sessionStorage.removeItem(KEY);
    return Number.isFinite(started) && started > 0 && Date.now() - started < MAX_AGE_MS;
  } catch {
    return false;
  }
}

// The Base44 editor previews the app in an iframe and passes its own session
// and build parameters in the URL; those are honored only there.
export function inBase44Editor() {
  try {
    if (window.self === window.top) return false;
    const ancestors = window.location.ancestorOrigins;
    const parent = ancestors && ancestors.length ? ancestors[ancestors.length - 1] : document.referrer;
    const host = new URL(parent).hostname;
    return host === "base44.com" || host.endsWith(".base44.com");
  } catch {
    return false;
  }
}
