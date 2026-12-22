import { Link } from "react-router-dom";
import { format } from "date-fns";
import { parseDay } from "@/lib/dates";
import { ChevronRight, StickyNote } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatToPar, roundLink, toPar } from "@/lib/usgaRounds";

const TYPE_STYLES = {
  Tournament: "bg-accent/15 text-gold",
  Qualifier: "bg-accent/15 text-gold",
  Practice: "bg-muted text-muted-foreground",
  Casual: "bg-muted text-muted-foreground",
};

export default function RoundListItem({ round }) {
  const diff = toPar(round);
  const hasNotes = Boolean(
    round.best_shot ||
      round.lesson ||
      round.round_notes ||
      round.turning_point_note ||
      (round.facts && round.facts.length)
  );

  return (
    <Link
      to={roundLink(round)}
      className="flex items-center gap-4 bg-card rounded-xl border border-border p-4 hover:border-accent/50 transition-colors"
    >
      <div className="w-14 shrink-0 text-center">
        <p className="text-xs uppercase tracking-wider text-muted-foreground">
          {format(parseDay(round.date), "MMM")}
        </p>
        <p className="text-xl font-display font-bold leading-none">
          {format(parseDay(round.date), "d")}
        </p>
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <p className="font-display font-bold truncate">{round.course_name}</p>
          <span className={cn("px-2 py-0.5 rounded-full text-xs font-bold uppercase", TYPE_STYLES[round.round_type] || TYPE_STYLES.Practice)}>
            {round.round_type}
          </span>
          {round.usga && (
            <span className="px-2 py-0.5 rounded-full border border-border text-xs font-bold">USGA</span>
          )}
          {hasNotes && <StickyNote className="w-3.5 h-3.5 text-gold" />}
        </div>
        <p className="text-xs text-muted-foreground mt-0.5">
          {round.holes_played || 18} holes · {round.total_putts ?? (round.source === "usga" ? "—" : 0)} putts · GIR {round.gir_count ?? "—"} · FIR{" "}
          {round.fir_count != null ? `${round.fir_count}/${round.fir_total ?? "—"}` : "—"}
        </p>
      </div>

      <div className="text-right shrink-0">
        <p className="text-lg font-display font-bold leading-none">{round.total_score}</p>
        <p
          className={cn(
            "text-xs font-semibold mt-1",
            diff < 0 ? "text-success" : diff > 0 ? "text-destructive" : "text-muted-foreground"
          )}
        >
          {formatToPar(diff)}
        </p>
      </div>
      <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
    </Link>
  );
}