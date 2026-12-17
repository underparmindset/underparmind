import { Checkbox } from "@/components/ui/checkbox";

// Explicit opt-in for text messages (TCPA / carrier rules): unchecked by default,
// and nothing is texted unless it is checked. Replying STOP also opts out.
export default function SmsConsent({ checked, onChange, disabled }) {
  return (
    <label className="flex items-start gap-3 rounded-lg border border-border p-3 cursor-pointer">
      <Checkbox
        checked={checked}
        onCheckedChange={(v) => onChange(v === true)}
        disabled={disabled}
        className="mt-0.5"
        aria-label="Text message consent"
      />
      <span className="text-xs text-muted-foreground leading-relaxed">
        Yes, send me text messages from Under Par Mindset (training reminders and player
        updates) at the number above. Up to 10 messages a week. Message and data rates may
        apply. Reply STOP to opt out, HELP for help. Consent is not required to use the app.
      </span>
    </label>
  );
}
