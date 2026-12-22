import { Check, ChevronRight } from "lucide-react";
import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";

export default function ChecklistItem({ label, done, linkTo }) {
  return (
    <Link
      to={linkTo}
      className="flex min-h-14 items-center gap-3 px-4 py-2 hover:bg-muted transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
    >
      <span
        aria-hidden="true"
        className={cn(
          "flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full border-2",
          done ? "border-success bg-success" : "border-input"
        )}
      >
        {done && <Check className="h-4 w-4 text-white" />}
      </span>
      <span className="text-base font-semibold text-foreground">{label}</span>
      <span className={cn("ml-auto text-sm font-semibold", done ? "text-success" : "text-muted-foreground")}>
        {done ? "Done" : "To do"}
      </span>
      <ChevronRight className="h-4 w-4 flex-shrink-0 text-muted-foreground" aria-hidden="true" />
    </Link>
  );
}
