export default function StatGroup({ title, stats }) {
  return (
    <div className="min-w-0">
      <h3 className="text-sm font-semibold text-muted-foreground">{title}</h3>
      <dl className="mt-1 divide-y divide-border">
        {stats.map(({ label, value }) => (
          <div key={label} className="flex items-baseline justify-between gap-3 py-2">
            <dt>{label}</dt>
            <dd className="font-display text-lg font-bold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
