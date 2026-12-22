// Combines rounds the player logged with rounds imported from USGA.
const RATINGS = ["calm_rating", "routine_pct", "reset_rating", "focus6_rating"];
const GENERIC = new Set(["golf", "club", "course", "country", "links", "the", "and", "at", "of", "gc", "cc", "north", "south", "east", "west", "old", "new"]);

const words = (name) =>
  String(name || "").toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !GENERIC.has(w));
const holes = (r) => r.holes_played || 18;
const day = (r) => String(r.date).slice(0, 10);

function sameRound(logged, imported) {
  if (day(logged) !== day(imported) || holes(logged) !== holes(imported)) return false;
  if (logged.total_score === imported.total_score) return true;
  const names = new Set(words(imported.course_name));
  return words(logged.course_name).some((w) => names.has(w));
}

/**
 * One list, newest first. A round that was both logged and imported appears
 * once, as the player logged it, with the USGA record attached as `usga`.
 */
export function mergeRounds(logged = [], imported = []) {
  const left = [...new Map(imported.map((r) => [r.score_id, r])).values()];
  const mine = logged.map((round) => {
    const gap = (r) => Math.abs((r.total_score || 0) - (round.total_score || 0));
    const match = left.filter((r) => sameRound(round, r)).sort((a, b) => gap(a) - gap(b))[0];
    if (!match) return round;
    left.splice(left.indexOf(match), 1);
    return { ...round, usga: match };
  });
  return [...mine, ...left.map((r) => ({ ...r, source: "usga", usga: r }))].sort((a, b) => day(b).localeCompare(day(a)));
}

export const isRated = (round) => RATINGS.some((key) => round[key] != null);

// Imported 9-17 hole rounds would pull per-round averages down.
export const forAverages = (rounds) => rounds.filter((r) => r.source !== "usga" || holes(r) === 18);

// Strokes over or under par, or null when USGA didn't send the pars.
export function toPar(round) {
  if (round.source === "usga" && round.total_par == null) return null;
  return (round.total_score || 0) - (round.total_par || 72);
}

export const formatToPar = (diff) => (diff == null ? "—" : diff > 0 ? `+${diff}` : `${diff}`);

export const roundLink = (round) => `/round/${round.id}${round.source === "usga" ? "?source=usga" : ""}`;
