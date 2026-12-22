import { cn } from "@/lib/utils";
import { Checkbox } from "@/components/ui/checkbox";

function getScoreColor(score, par) {
  if (!score) return "";
  const diff = score - par;
  if (diff <= -2) return "bg-blue-100 text-blue-800";
  if (diff === -1) return "bg-green-100 text-green-800";
  if (diff === 0) return "bg-muted text-foreground";
  if (diff === 1) return "bg-orange-100 text-orange-800";
  return "bg-red-100 text-red-800";
}

const numberInput = "h-11 w-full rounded-md border border-input bg-card px-1 text-center text-base font-semibold tabular-nums focus:outline-none focus:ring-2 focus:ring-ring md:h-10";

const toNumber = (value) => (value ? parseInt(value) : null);

function NumberInput({ label, ...props }) {
  return <input type="number" inputMode="numeric" aria-label={label} className={numberInput} {...props} />;
}

function ParPicker({ hole, idx, updateHole }) {
  return (
    <div role="group" aria-label={`Hole ${idx + 1} par`} className="inline-flex gap-1">
      {[3, 4, 5].map((p) => (
        <button
          key={p}
          type="button"
          aria-pressed={hole.par === p}
          onClick={() => updateHole(idx, "par", p)}
          className={cn(
            "h-11 w-11 rounded-md border text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 md:h-9 md:w-9",
            hole.par === p ? "border-primary bg-primary text-primary-foreground" : "border-input bg-card text-foreground hover:bg-muted"
          )}
        >
          {p}
        </button>
      ))}
    </div>
  );
}

function ScoreDiff({ hole }) {
  if (!hole.score) return null;
  const diff = hole.score - hole.par;
  return (
    <span className={cn("inline-block min-w-8 rounded px-1.5 py-0.5 text-center text-sm font-bold", getScoreColor(hole.score, hole.par))}>
      {diff > 0 ? `+${diff}` : diff === 0 ? "E" : diff}
    </span>
  );
}

function HoleRow({ hole, idx, updateHole }) {
  const n = idx + 1;
  return (
    <tr className="border-b border-border last:border-0">
      <td className="px-2 py-2 text-center font-bold">{n}</td>
      <td className="px-2 py-2 text-center"><ParPicker hole={hole} idx={idx} updateHole={updateHole} /></td>
      <td className="w-24 px-2 py-2">
        <NumberInput label={`Hole ${n} score`} min={1} max={15} value={hole.score ?? ""} onChange={(e) => updateHole(idx, "score", toNumber(e.target.value))} />
      </td>
      <td className="w-16 px-2 py-2 text-center"><ScoreDiff hole={hole} /></td>
      <td className="px-2 py-2 text-center">
        {hole.par >= 4 ? (
          <Checkbox aria-label={`Hole ${n} fairway hit`} checked={hole.fir} onCheckedChange={(v) => updateHole(idx, "fir", v)} />
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
      </td>
      <td className="px-2 py-2 text-center">
        <Checkbox aria-label={`Hole ${n} green in regulation`} checked={hole.gir} onCheckedChange={(v) => updateHole(idx, "gir", v)} />
      </td>
      <td className="w-24 px-2 py-2">
        <NumberInput label={`Hole ${n} putts`} min={0} max={9} value={hole.putts ?? ""} onChange={(e) => updateHole(idx, "putts", toNumber(e.target.value))} />
      </td>
    </tr>
  );
}

function HoleCard({ hole, idx, updateHole }) {
  const n = idx + 1;
  return (
    <fieldset className="border-b border-border px-4 py-3">
      <legend className="sr-only">Hole {n}</legend>
      <div className="flex items-center gap-2">
        <span className="w-16 font-display text-base font-bold" aria-hidden="true">Hole {n}</span>
        <span className="text-sm text-muted-foreground" aria-hidden="true">Par</span>
        <ParPicker hole={hole} idx={idx} updateHole={updateHole} />
        <span className="ml-auto"><ScoreDiff hole={hole} /></span>
      </div>
      <div className="mt-2 grid grid-cols-4 gap-2 text-center text-sm">
        <label className="flex flex-col gap-1">Score
          <NumberInput label={`Hole ${n} score`} min={1} max={15} value={hole.score ?? ""} onChange={(e) => updateHole(idx, "score", toNumber(e.target.value))} />
        </label>
        <label className="flex flex-col gap-1">Putts
          <NumberInput label={`Hole ${n} putts`} min={0} max={9} value={hole.putts ?? ""} onChange={(e) => updateHole(idx, "putts", toNumber(e.target.value))} />
        </label>
        {hole.par >= 4 ? (
          <label className="flex flex-col items-center gap-1">Fairway
            <span className="flex h-11 w-full items-center justify-center">
              <Checkbox aria-label={`Hole ${n} fairway hit`} checked={hole.fir} onCheckedChange={(v) => updateHole(idx, "fir", v)} />
            </span>
          </label>
        ) : <span />}
        <label className="flex flex-col items-center gap-1">Green
          <span className="flex h-11 w-full items-center justify-center">
            <Checkbox aria-label={`Hole ${n} green in regulation`} checked={hole.gir} onCheckedChange={(v) => updateHole(idx, "gir", v)} />
          </span>
        </label>
      </div>
    </fieldset>
  );
}

function summarize(arr) {
  const sum = (key) => arr.reduce((a, h) => a + (h[key] || 0), 0);
  const par = sum("par");
  const score = sum("score");
  const diff = score - par;
  const drivingHoles = arr.filter((h) => h.par >= 4);
  return {
    par,
    score: score || "—",
    diff,
    diffText: score ? (diff > 0 ? `+${diff}` : diff === 0 ? "E" : diff) : "—",
    fir: `${drivingHoles.filter((h) => h.fir).length}/${drivingHoles.length}`,
    gir: `${arr.filter((h) => h.gir).length}/${arr.length}`,
    putts: sum("putts"),
  };
}

const diffColor = (diff) => (diff > 0 ? "text-destructive" : diff < 0 ? "text-success" : "text-muted-foreground");

function SummaryRow({ label, holes }) {
  const t = summarize(holes);
  return (
    <tr className="border-b border-border bg-muted text-center font-bold tabular-nums last:border-0">
      <th scope="row" className="px-2 py-2.5">{label}</th>
      <td className="px-2 py-2.5">{t.par}</td>
      <td className="px-2 py-2.5">{t.score}</td>
      <td className={cn("px-2 py-2.5", diffColor(t.diff))}>{t.diffText}</td>
      <td className="px-2 py-2.5">{t.fir}</td>
      <td className="px-2 py-2.5">{t.gir}</td>
      <td className="px-2 py-2.5">{t.putts}</td>
    </tr>
  );
}

function SummaryCard({ label, holes }) {
  const t = summarize(holes);
  return (
    <div className="border-b border-border bg-muted px-4 py-3 last:border-0">
      <p className="flex items-baseline justify-between font-bold">
        <span>{label}</span>
        <span className="tabular-nums">{t.score} <span className={diffColor(t.diff)}>({t.diffText})</span></span>
      </p>
      <p className="mt-0.5 text-sm text-muted-foreground">Par {t.par}, fairways {t.fir}, greens {t.gir}, putts {t.putts}</p>
    </div>
  );
}

export default function ScorecardTable({ holes, updateHole }) {
  const front9 = holes.slice(0, 9);
  const back9 = holes.slice(9);

  return (
    <div className="bg-card rounded-xl border border-border overflow-hidden">
      <div className="md:hidden">
        {front9.map((h, i) => <HoleCard key={i} hole={h} idx={i} updateHole={updateHole} />)}
        <SummaryCard label="Front nine" holes={front9} />
        {back9.map((h, i) => <HoleCard key={i + 9} hole={h} idx={i + 9} updateHole={updateHole} />)}
        <SummaryCard label="Back nine" holes={back9} />
        <SummaryCard label="Total" holes={holes} />
      </div>
      <table className="hidden w-full text-sm md:table">
        <thead>
          <tr className="bg-primary text-primary-foreground">
            {["Hole", "Par", "Score", "+/-", "Fairway", "Green", "Putts"].map((h) => (
              <th key={h} scope="col" className="px-2 py-2.5 font-semibold">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {front9.map((h, i) => <HoleRow key={i} hole={h} idx={i} updateHole={updateHole} />)}
          <SummaryRow label="Out" holes={front9} />
          {back9.map((h, i) => <HoleRow key={i + 9} hole={h} idx={i + 9} updateHole={updateHole} />)}
          <SummaryRow label="In" holes={back9} />
          <SummaryRow label="Total" holes={holes} />
        </tbody>
      </table>
    </div>
  );
}
