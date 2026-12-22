import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { mergeRounds } from "@/lib/usgaRounds";

// Logged and imported rounds together, newest first.
export function useRounds(limit) {
  const logged = useQuery({
    queryKey: ["rounds"],
    queryFn: () => base44.entities.Round.list("-date", limit),
  });
  const imported = useQuery({
    queryKey: ["importedRounds"],
    queryFn: () => base44.entities.ImportedRound.list("-date", 100),
    retry: 1,
  });

  const rounds = useMemo(
    () => mergeRounds(logged.data, imported.data).slice(0, limit),
    [logged.data, imported.data, limit]
  );
  return { rounds, isLoading: logged.isLoading || imported.isLoading };
}
