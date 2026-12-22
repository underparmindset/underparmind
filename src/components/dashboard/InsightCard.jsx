import { Lightbulb, ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";

export default function InsightCard({ headline, detail, moduleLink }) {
  return (
    <div className="bg-card border border-border rounded-xl p-4 flex flex-col gap-1">
      <div className="flex items-center gap-2 text-foreground">
        <Lightbulb className="w-4 h-4 text-gold flex-shrink-0" aria-hidden="true" />
        <span className="font-semibold text-sm">{headline}</span>
      </div>
      <p className="text-sm text-muted-foreground">{detail}</p>
      {moduleLink && (
        <Link to="/mental-gym" className="text-sm text-primary font-semibold flex min-h-11 md:min-h-0 underline underline-offset-4 items-center gap-1">
          Go to module <ArrowRight className="w-3 h-3" />
        </Link>
      )}
    </div>
  );
}