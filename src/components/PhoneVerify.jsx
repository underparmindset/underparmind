import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CheckCircle2, Loader2 } from "lucide-react";
import { isPhoneVerified } from "@/lib/utils";

// Confirms the saved phone number with a 6-digit code. Texts are only sent to a
// confirmed number, so this shows whenever the user has opted in but hasn't confirmed.
export default function PhoneVerify({ user, onVerified }) {
  const [step, setStep] = useState("idle"); // idle | sent
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  if (!user?.phone || !user?.sms_opt_in) return null;

  if (isPhoneVerified(user)) {
    return (
      <p className="flex items-center gap-1.5 text-xs text-green-700">
        <CheckCircle2 className="w-3.5 h-3.5" /> Number confirmed. Text messages are on.
      </p>
    );
  }

  const call = async (payload) => {
    setBusy(true);
    setError("");
    try {
      const res = await base44.functions.invoke("verifyPhone", payload);
      return res.data || {};
    } catch (err) {
      setError(err.response?.data?.error || "Something went wrong. Please try again.");
      return null;
    } finally {
      setBusy(false);
    }
  };

  const send = async () => {
    const data = await call({ action: "send" });
    if (data?.verified) return onVerified?.();
    if (data?.sent) {
      setStep("sent");
      setMessage(`We texted a 6-digit code to the number ending ${String(data.to || "").slice(-2)}.`);
    }
  };

  const confirm = async () => {
    const data = await call({ action: "confirm", code });
    if (data?.verified) onVerified?.();
  };

  return (
    <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 space-y-2">
      <p className="text-xs text-amber-900">
        Confirm your number to turn on text messages. We won't text you until you do.
      </p>
      {step === "sent" && (
        <div className="flex gap-2">
          <Input
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            placeholder="123456"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            aria-label="Verification code"
            className="max-w-[9rem] bg-white"
          />
          <Button type="button" size="sm" onClick={confirm} disabled={busy || code.length !== 6}>
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : "Confirm"}
          </Button>
        </div>
      )}
      {message && !error && <p className="text-xs text-amber-900">{message}</p>}
      {error && <p className="text-xs text-destructive" role="alert">{error}</p>}
      <Button type="button" size="sm" variant={step === "sent" ? "ghost" : "default"} onClick={send} disabled={busy}>
        {busy && step !== "sent" ? <Loader2 className="w-4 h-4 animate-spin" /> : step === "sent" ? "Send a new code" : "Text me a code"}
      </Button>
    </div>
  );
}
