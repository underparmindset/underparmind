import { clsx } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs) {
  return twMerge(clsx(inputs))
} 


export const isIframe = window.self !== window.top;

// Only http(s) links may be rendered from stored content: blocks javascript:,
// data: and similar schemes in hrefs and media sources. Returns null if unsafe.
export function safeUrl(url) {
  if (!url || typeof url !== "string") return null;
  try {
    const parsed = new URL(url.trim(), window.location.origin);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.href : null;
  } catch {
    return null;
  }
}

// Mirrors normalizePhone in base44/shared/security.ts: E.164, +1 for 10-digit numbers.
export function normalizePhone(raw) {
  const s = String(raw ?? "").trim();
  if (!s) return null;
  const digits = s.replace(/\D/g, "");
  if (!s.startsWith("+")) {
    if (digits.length === 10) return `+1${digits}`;
    if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
    return null;
  }
  return digits.length >= 8 && digits.length <= 15 && !digits.startsWith("0") ? `+${digits}` : null;
}

// True when the number on the profile is the one the user confirmed by code.
export function isPhoneVerified(user) {
  return Boolean(user?.phone_verified_number) && normalizePhone(user?.phone) === user.phone_verified_number;
}
