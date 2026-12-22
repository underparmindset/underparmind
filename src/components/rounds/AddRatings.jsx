import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";

const FIELDS = [
  { key: "calm_rating", label: "First-tee calm", min: 1, max: 10, start: 5 },
  { key: "routine_pct", label: "Pre-shot routine completion", min: 0, max: 100, start: 50, suffix: "%" },
  { key: "reset_rating", label: "Reset after worst hole", min: 1, max: 10, start: 5 },
  { key: "focus6_rating", label: "Focus over last 6 holes", min: 1, max: 10, start: 5 },
];

// Imported rounds arrive without a mental check-in; the player adds it here.
export default function AddRatings({ roundId }) {
  const queryClient = useQueryClient();
  const [values, setValues] = useState(Object.fromEntries(FIELDS.map((f) => [f.key, f.start])));
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      await base44.functions.invoke("usgaConnect", { action: "rate", roundId, ...values });
      queryClient.invalidateQueries({ queryKey: ["importedRounds"] });
      await queryClient.invalidateQueries({ queryKey: ["round", roundId] });
      toast.success("Mental check-in saved");
    } catch (err) {
      toast.error(err.response?.data?.error || "Something went wrong. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        How did your mind play? This round won't affect your mental stats until you save a check-in.
      </p>
      {FIELDS.map(({ key, label, min, max, suffix = "" }) => (
        <div key={key} className="space-y-1.5">
          <div className="flex justify-between items-center text-sm">
            <span className="font-medium">{label}</span>
            <span className="font-bold text-primary">{values[key]}{suffix}</span>
          </div>
          <Slider aria-label={label} value={[values[key]]} min={min} max={max} step={1}
            onValueChange={([v]) => setValues((prev) => ({ ...prev, [key]: v }))} />
        </div>
      ))}
      <Button onClick={save} disabled={saving}>{saving ? "Saving..." : "Save check-in"}</Button>
    </div>
  );
}
