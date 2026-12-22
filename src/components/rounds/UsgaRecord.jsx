// The scoring record details USGA requires wherever its scores are shown.
export default function UsgaRecord({ record }) {
  const tenths = (v) => (v == null ? "—" : Number(v).toFixed(1));
  const partial = record.holes_played > 9 && record.holes_played < 18;
  const items = [
    ["Adjusted Gross Score", partial ? `${record.adjusted_gross_score} (${record.holes_played} holes)` : record.adjusted_gross_score],
    ["Score type", record.score_type || "—"],
    ["Course Rating™ / Slope Rating®", `${tenths(record.course_rating)} / ${record.slope_rating ?? "—"}`],
    ["Score Differential™", tenths(record.score_differential)],
    record.tee_name && ["Tees", record.tee_name],
    record.pcc ? ["Playing Conditions Calculation", record.pcc] : null,
    record.adjustment ? ["Adjustment", record.adjustment] : null,
  ].filter(Boolean);

  return (
    <section aria-labelledby="usga-record" className="bg-card rounded-xl border border-border p-5">
      <h2 id="usga-record" className="font-display font-bold text-lg">USGA scoring record</h2>
      <p className="text-sm text-muted-foreground mt-1">
        {record.under_review
          ? "This score is under review by your club."
          : record.used_in_index
            ? "This score counts toward your current Handicap Index®."
            : "This score isn't used in your current Handicap Index®."}
      </p>
      <dl className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2 text-sm">
        {items.map(([label, value]) => (
          <div key={label} className="flex items-baseline justify-between gap-4 border-b border-border pb-2">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="font-semibold text-right">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
