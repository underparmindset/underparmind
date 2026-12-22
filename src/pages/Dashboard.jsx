import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, ChevronRight, Lock } from "lucide-react";
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, BarChart, Bar, Cell } from "recharts";
import { Button } from "@/components/ui/button";
import StatGroup from "@/components/dashboard/StatGroup";
import MPSRing from "@/components/dashboard/MPSRing";
import InsightCard from "@/components/dashboard/InsightCard";
import ChecklistItem from "@/components/dashboard/ChecklistItem";
import BounceBackCard from "@/components/dashboard/BounceBackCard";
import { calculateMPS, calculateFocusStreak, generateInsights, calculateBadges, calculateBounceBack, calculateParAverages } from "@/lib/calculations";
import { calculateDayStreak, calculateWeeksCompleted, getEarnedBlockBadges, getEarnedHabitBadges } from "@/lib/badgeCalculations";
import BadgeGrid from "@/components/gym/BadgeGrid";
import { cn } from "@/lib/utils";
import { format } from "date-fns";
import { parseDay } from "@/lib/dates";
import { useRounds } from "@/hooks/useRounds";
import { forAverages, formatToPar, isRated, toPar } from "@/lib/usgaRounds";

export default function Dashboard() {
  const navigate = useNavigate();
  const [user, setUser] = useState(null);
  const [chartFilter, setChartFilter] = useState("All");
  const [showBadges, setShowBadges] = useState(false);

  useEffect(() => {
    base44.auth.me().then(u => {
      if (!u?.onboarded) navigate("/setup");
      else if (u.user_type === "coach" || u.user_type === "parent") navigate("/roster");
      else setUser(u);
    });
  }, []);

  const { rounds } = useRounds(50);
  const { data: goals = [] } = useQuery({
    queryKey: ["goals"],
    queryFn: () => base44.entities.Goal.list("-created_date", 100),
  });
  const { data: focusReports = [] } = useQuery({
    queryKey: ["focusReports"],
    queryFn: () => base44.entities.FocusReport.list("-report_date", 60),
  });
  const { data: journals = [] } = useQuery({
    queryKey: ["journals"],
    queryFn: () => base44.entities.JournalEntry.list("-entry_date", 10),
  });
  const { data: gymModules = [] } = useQuery({
    queryKey: ["gymModules"],
    queryFn: () => base44.entities.GymModule.list("order", 500),
  });
  const { data: moduleProgress = [] } = useQuery({
    queryKey: ["moduleProgress"],
    queryFn: () => base44.entities.ModuleProgress.list("-created_date", 1000),
  });

  const today = format(new Date(), "yyyy-MM-dd");
  const todayFocus = focusReports.find(r => r.report_date === today);
  const todayJournal = journals.find(j => j.entry_date === today);

  // Stats
  const full = forAverages(rounds);
  const rated = rounds.filter(isRated);
  const overallAvg = full.length ? (full.reduce((a, r) => a + (r.total_score || 0), 0) / full.length).toFixed(1) : "—";
  const tournamentRounds = full.filter(r => r.round_type === "Tournament" || r.round_type === "Qualifier");
  const practiceRounds = full.filter(r => r.round_type === "Practice" || r.round_type === "Casual");
  const tournamentAvg = tournamentRounds.length ? (tournamentRounds.reduce((a, r) => a + (r.total_score || 0), 0) / tournamentRounds.length).toFixed(1) : "—";
  const practiceAvg = practiceRounds.length ? (practiceRounds.reduce((a, r) => a + (r.total_score || 0), 0) / practiceRounds.length).toFixed(1) : "—";

  const girRounds = full.filter(r => r.gir_count != null);
  const avgGir = girRounds.length ? (girRounds.reduce((a, r) => a + r.gir_count, 0) / girRounds.length).toFixed(1) : "—";
  const firRounds = full.filter(r => r.fir_count != null);
  const avgFir = firRounds.length ? (firRounds.reduce((a, r) => a + r.fir_count, 0) / firRounds.length).toFixed(1) : "—";
  const puttRounds = full.filter(r => r.total_putts != null);
  const avgPutts = puttRounds.length ? (puttRounds.reduce((a, r) => a + r.total_putts, 0) / puttRounds.length).toFixed(1) : "—";

  const mps = calculateMPS(rounds, moduleProgress, focusReports);
  const focusStreak = calculateFocusStreak(focusReports);
  const insights = generateInsights(rounds);
  const badges = calculateBadges(rounds, focusStreak, goals);
  const bounceBack = calculateBounceBack(rounds);
  const parAverages = calculateParAverages(rounds);
  const dayStreak = calculateDayStreak(moduleProgress);
  const weeksCompleted = calculateWeeksCompleted(gymModules, moduleProgress);

  // Chart data
  const filteredRounds = chartFilter === "All" ? full
    : chartFilter === "Tournament" ? tournamentRounds : practiceRounds;
  const chartData = [...filteredRounds].reverse().slice(-15).map(r => ({
    date: format(parseDay(r.date), "M/d"),
    score: r.total_score,
  }));

  // Mental stats bar data
  const mentalBarData = rated.length ? [
    { name: "Routine %", value: Math.round(rated.reduce((a, r) => a + (r.routine_pct || 0), 0) / rated.length) },
    { name: "Calm", value: Math.round(rated.reduce((a, r) => a + (r.calm_rating || 0), 0) / rated.length * 10) },
    { name: "Reset", value: Math.round(rated.reduce((a, r) => a + (r.reset_rating || 0), 0) / rated.length * 10) },
    { name: "Focus-6", value: Math.round(rated.reduce((a, r) => a + (r.focus6_rating || 0), 0) / rated.length * 10) },
  ] : [];

  // Today's plan: the first unfinished task becomes the main button.
  const tasks = [
    { label: "Daily Focus Report", action: "Start your focus report", done: !!todayFocus?.submitted, linkTo: "/focus" },
    { label: "Mental Gym", action: "Go to Mental Gym", done: moduleProgress.some(p => p.completed && p.completed_date === today), linkTo: "/mental-gym" },
    { label: "Journal entry", action: "Write in your journal", done: !!todayJournal, linkTo: "/journal" },
  ];
  const doneCount = tasks.filter(t => t.done).length;
  const nextTask = tasks.find(t => !t.done);
  const openGoals = goals.filter(g => g.status === "open").length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl md:text-3xl font-display font-bold">
          {user?.first_name ? `Hey ${user.first_name}` : "Dashboard"}
        </h1>
        <p className="text-muted-foreground mt-1">
          {nextTask ? `${doneCount} of ${tasks.length} done today` : "All done for today. Nice work."}
        </p>
      </div>

      <div className="grid lg:grid-cols-3 gap-6">
        {/* Today's plan */}
        <section aria-labelledby="today-heading" className="lg:col-span-2 bg-card rounded-xl border border-border overflow-hidden">
          <h2 id="today-heading" className="font-display font-bold text-lg px-4 pt-4 pb-2">Today</h2>
          <div className="divide-y divide-border border-t border-border">
            {tasks.map(t => <ChecklistItem key={t.linkTo} label={t.label} done={t.done} linkTo={t.linkTo} />)}
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t border-border p-4">
            {nextTask ? (
              <Button asChild size="lg" className="w-full sm:w-auto">
                <Link to={nextTask.linkTo}>{nextTask.action} <ArrowRight aria-hidden="true" /></Link>
              </Button>
            ) : (
              <Button asChild size="lg" className="w-full sm:w-auto">
                <Link to="/log-round">Log a round <ArrowRight aria-hidden="true" /></Link>
              </Button>
            )}
            <Button asChild variant="ghost" size="lg" className="w-full sm:w-auto px-4">
              <Link to="/goals">{openGoals} open {openGoals === 1 ? "goal" : "goals"} <ChevronRight aria-hidden="true" /></Link>
            </Button>
          </div>
        </section>

        {/* Mental Performance Score */}
        <section aria-labelledby="mps-heading" className="bg-card rounded-xl border border-border p-5">
          <h2 id="mps-heading" className="font-display font-bold text-lg">Mental Performance Score</h2>
          <div className="mt-4 flex items-center gap-5 lg:flex-col">
            <MPSRing score={mps} />
            <div className="min-w-0 lg:text-center">
              <p className="font-semibold">{focusStreak}-day focus streak</p>
              <div className="mt-2 flex flex-wrap gap-1.5 lg:justify-center">
                {badges.map((b, i) => (
                  <span key={i} className={cn(
                    "px-2.5 py-1 rounded-full text-xs font-bold",
                    b.color === "green" && "bg-success/10 text-success",
                    b.color === "gold" && "bg-accent/25 text-gold",
                    b.color === "blue" && "bg-blue-100 text-blue-800"
                  )}>{b.label}</span>
                ))}
                {badges.length === 0 && <span className="text-sm text-muted-foreground">Complete tasks to earn badges.</span>}
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Averages */}
      <section aria-labelledby="averages-heading" className="bg-card rounded-xl border border-border p-5">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4">
          <h2 id="averages-heading" className="font-display font-bold text-lg">Your averages</h2>
          <p className="text-sm text-muted-foreground">{rounds.length} {rounds.length === 1 ? "round" : "rounds"} logged</p>
        </div>
        <div className="grid gap-x-10 gap-y-5 sm:grid-cols-3">
          <StatGroup title="Score per round" stats={[
            { label: "Overall", value: overallAvg },
            { label: "Tournament", value: tournamentAvg },
            { label: "Practice", value: practiceAvg },
          ]} />
          <StatGroup title="Shots per round" stats={[
            { label: "Greens hit (GIR)", value: avgGir },
            { label: "Fairways hit", value: avgFir },
            { label: "Putts", value: avgPutts },
          ]} />
          <StatGroup title="Score by hole type" stats={[
            { label: "Par 3s", value: parAverages.par3 ?? "—" },
            { label: "Par 4s", value: parAverages.par4 ?? "—" },
            { label: "Par 5s", value: parAverages.par5 ?? "—" },
          ]} />
        </div>
      </section>

      <div className="grid md:grid-cols-3 gap-6">
        {/* Scoring trend */}
        <div className="md:col-span-2 bg-card rounded-xl border border-border p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h2 className="font-display font-bold text-lg">Scoring trend</h2>
            <div className="flex gap-1">
              {["All", "Tournament", "Practice"].map(f => (
                <button
                  key={f}
                  aria-pressed={chartFilter === f}
                  onClick={() => setChartFilter(f)}
                  className={cn(
                    "min-h-11 md:min-h-9 px-3.5 rounded-full text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                    chartFilter === f ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-muted/80"
                  )}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>
          {chartData.length > 1 ? (
            <ResponsiveContainer width="100%" height={220}>
              <LineChart data={chartData}>
                <XAxis dataKey="date" tick={{ fontSize: 11 }} stroke="hsl(var(--muted-foreground))" />
                <YAxis tick={{ fontSize: 11 }} stroke="hsl(var(--muted-foreground))" domain={['dataMin - 3', 'dataMax + 3']} />
                <Tooltip contentStyle={{ borderRadius: 12, border: '1px solid hsl(var(--border))' }} />
                <Line type="monotone" dataKey="score" stroke="hsl(var(--primary))" strokeWidth={2.5} dot={{ r: 4, fill: "hsl(var(--primary))" }} />
              </LineChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-[220px] flex items-center justify-center text-muted-foreground text-sm">
              Log more rounds to see your scoring trend
            </div>
          )}
        </div>

        {/* Coach's Brain Insights */}
        <div className="space-y-3">
          <h2 className="font-display font-bold text-lg">Coach's Brain</h2>
          {rated.length < 3 ? (
            <div className="bg-card rounded-xl border border-border p-6 flex flex-col items-center gap-3 text-center">
              <Lock className="w-8 h-8 text-foreground/25" />
              <p className="text-sm text-muted-foreground">Log 3 rounds with a mental check-in to unlock AI insights</p>
              <div className="w-full bg-muted rounded-full h-2"><div className="bg-primary rounded-full h-2 transition-all" style={{ width: `${(rated.length / 3) * 100}%` }} /></div>
              <p className="text-xs text-muted-foreground">{rated.length}/3 rounds</p>
            </div>
          ) : insights.length > 0 ? (
            <div className="space-y-3">
              {insights.map((ins, i) => <InsightCard key={i} {...ins} />)}
            </div>
          ) : (
            <div className="bg-card rounded-xl border border-border p-6 text-center">
              <p className="text-sm text-primary font-medium">All systems green — keep it up!</p>
            </div>
          )}
        </div>
      </div>

      <BounceBackCard bounceBack={bounceBack} />

      {/* Mental Stats Bars */}
      {mentalBarData.length > 0 && (
        <div className="bg-card rounded-xl border border-border p-5">
          <h2 className="font-display font-bold text-lg mb-4">Mental stats</h2>
          <ResponsiveContainer width="100%" height={180}>
            <BarChart data={mentalBarData} layout="vertical" barSize={12}>
              <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11 }} stroke="hsl(var(--muted-foreground))" />
              <YAxis type="category" dataKey="name" tick={{ fontSize: 12 }} stroke="hsl(var(--muted-foreground))" width={80} />
              <Tooltip contentStyle={{ borderRadius: 12, border: '1px solid hsl(var(--border))' }} />
              <Bar dataKey="value" radius={[0, 6, 6, 0]}>
                {mentalBarData.map((_, i) => (
                  <Cell key={i} fill={i === 0 ? "hsl(var(--chart-1))" : "hsl(var(--chart-2))"} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* Recent Rounds */}
      {rounds.length > 0 && (
        <div className="bg-card rounded-xl border border-border overflow-hidden">
          <div className="px-5 py-3 border-b border-border flex items-center justify-between gap-3">
            <h2 className="font-display font-bold text-lg">Recent rounds</h2>
            <Button asChild variant="ghost" size="sm"><Link to="/rounds">See all</Link></Button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-primary/5">
                  <th className="text-left px-4 py-2.5 font-semibold text-xs text-muted-foreground">Date</th>
                  <th className="text-left px-4 py-2.5 font-semibold text-xs text-muted-foreground">Course</th>
                  <th className="text-left px-4 py-2.5 font-semibold text-xs text-muted-foreground">Type</th>
                  <th className="text-center px-4 py-2.5 font-semibold text-xs text-muted-foreground">Score</th>
                  <th className="text-center px-4 py-2.5 font-semibold text-xs text-muted-foreground">+/-</th>
                  <th className="text-center px-4 py-2.5 font-semibold text-xs text-muted-foreground">GIR</th>
                  <th className="text-center px-4 py-2.5 font-semibold text-xs text-muted-foreground">FIR</th>
                  <th className="text-center px-4 py-2.5 font-semibold text-xs text-muted-foreground">Putts</th>
                </tr>
              </thead>
              <tbody>
                {rounds.slice(0, 8).map((r, i) => {
                  const diff = toPar(r);
                  return (
                    <tr key={r.id} className={cn(i % 2 === 0 ? "bg-card" : "bg-muted/40")}>
                      <td className="px-4 py-2.5">{format(parseDay(r.date), "MMM d")}</td>
                      <td className="px-4 py-2.5 font-medium">{r.course_name}</td>
                      <td className="px-4 py-2.5">
                        <span className={cn(
                          "px-2 py-0.5 rounded-full text-xs font-bold",
                          (r.round_type === "Tournament" || r.round_type === "Qualifier") ? "bg-accent/15 text-gold" : "bg-muted text-muted-foreground"
                        )}>{r.round_type}</span>
                      </td>
                      <td className="text-center px-4 py-2.5 font-bold">{r.total_score}</td>
                      <td className={cn("text-center px-4 py-2.5 font-semibold",
                        diff < 0 ? "text-success" : diff > 0 ? "text-destructive" : "text-muted-foreground"
                      )}>{formatToPar(diff)}</td>
                      <td className="text-center px-4 py-2.5">{r.gir_count ?? "—"}</td>
                      <td className="text-center px-4 py-2.5">{r.fir_count ?? "—"}</td>
                      <td className="text-center px-4 py-2.5">{r.total_putts ?? "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Badges */}
      <section aria-labelledby="badges-heading" className="bg-card rounded-xl border border-border p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 id="badges-heading" className="font-display font-bold text-lg">Your badges</h2>
          <Button variant="outline" size="sm" aria-expanded={showBadges} aria-controls="badge-grid" onClick={() => setShowBadges(v => !v)}>
            {showBadges ? "Hide badges" : "Show badges"}
          </Button>
        </div>
        <div id="badge-grid" hidden={!showBadges} className="mt-4">
          <BadgeGrid
            streak={dayStreak}
            weeksCompleted={weeksCompleted}
            blockBadges={getEarnedBlockBadges(gymModules, moduleProgress)}
            habitBadges={getEarnedHabitBadges(gymModules, moduleProgress)}
          />
        </div>
      </section>
    </div>
  );
}