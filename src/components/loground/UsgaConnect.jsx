import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { CheckCircle2, Clock, Link2, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

const KEY = ["usgaLink"];

function Badge({ icon: Icon, children, className }) {
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${className}`}>
      <Icon className="w-3 h-3" aria-hidden="true" /> {children}
    </span>
  );
}

function Field({ id, label, ...props }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      <Input id={id} {...props} />
    </div>
  );
}

export default function UsgaConnect() {
  const queryClient = useQueryClient();
  const [golferId, setGolferId] = useState("");
  const [lastName, setLastName] = useState("");
  const [code, setCode] = useState("");
  const [restart, setRestart] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const { data: link, isLoading } = useQuery({
    queryKey: KEY,
    queryFn: async () => (await base44.functions.invoke("usgaConnect", { action: "status" })).data,
    retry: false,
  });

  const run = async (action, fields = {}) => {
    setBusy(action);
    setError("");
    try {
      const { data } = await base44.functions.invoke("usgaConnect", { action, ...fields });
      queryClient.setQueryData(KEY, data);
      queryClient.invalidateQueries({ queryKey: ["importedRounds"] });
      return data;
    } catch (err) {
      setError(err.response?.data?.error || "Something went wrong. Please try again.");
      return null;
    } finally {
      setBusy("");
    }
  };

  const start = async (e) => {
    e.preventDefault();
    if (await run("start", { golferId, lastName })) {
      setRestart(false);
      setCode("");
    }
  };
  const confirm = async (e) => {
    e.preventDefault();
    await run("confirm", { code });
  };
  const sync = async () => {
    const data = await run("sync");
    if (data?.status === "approved") toast.success("Your USGA rounds are up to date");
    else if (data?.status === "pending") toast("USGA hasn't received your approval yet");
  };

  const status = link?.available ? link.status : "unavailable";
  const step = status === "code_sent" && restart ? "none" : status;
  const working = (action) => busy === action && <Loader2 className="animate-spin" aria-hidden="true" />;

  return (
    <section aria-labelledby="usga-heading" className="bg-card rounded-xl border border-border overflow-hidden">
      <div className="p-5 border-b border-border flex flex-wrap items-center justify-between gap-2">
        <h2 id="usga-heading" className="font-display font-bold text-lg flex items-center gap-2">
          <Link2 className="w-5 h-5 text-primary" aria-hidden="true" /> Import rounds from USGA
        </h2>
        {!isLoading && step === "unavailable" && <Badge icon={Clock} className="bg-accent/10 text-gold">Coming soon</Badge>}
        {step === "pending" && <Badge icon={Clock} className="bg-accent/10 text-gold">Waiting for approval</Badge>}
        {step === "approved" && <Badge icon={CheckCircle2} className="bg-success/10 text-success">Connected</Badge>}
      </div>

      <div className="p-5 space-y-4">
        {link?.testServer && (
          <p className="rounded-lg bg-muted p-3 text-sm">Test server: only admins can see this, and the golfers are made up.</p>
        )}

        {isLoading ? (
          <p className="text-sm text-muted-foreground">Checking your connection...</p>
        ) : step === "unavailable" ? (
          <p className="text-sm text-muted-foreground leading-relaxed">
            Soon you'll be able to bring in the rounds you post to your USGA scoring record, so you don't have to enter them twice.
          </p>
        ) : step === "none" ? (
          <form onSubmit={start} className="space-y-4">
            <p className="text-sm text-muted-foreground leading-relaxed">
              Bring in your scores from the past year, plus fairways, greens and putts for rounds where you recorded them.
              We only read your scoring record. We never post scores.
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="usga-id" label="Handicap ID (GHIN #)" inputMode="numeric" autoComplete="off" required
                value={golferId} onChange={(e) => setGolferId(e.target.value)} />
              <Field id="usga-name" label="Last name on your USGA record" autoComplete="family-name" required
                value={lastName} onChange={(e) => setLastName(e.target.value)} />
            </div>
            <Button type="submit" disabled={!!busy} className="w-full sm:w-auto">{working("start")} Connect</Button>
          </form>
        ) : step === "code_sent" ? (
          <form onSubmit={confirm} className="space-y-4">
            <p className="text-sm text-muted-foreground leading-relaxed">
              To confirm this Handicap ID is yours, we sent a 6-digit code to the email USGA has on file.
              For juniors, that may be a parent's email.
            </p>
            <Field id="usga-code" label="6-digit code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required
              className="max-w-40" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={!!busy || code.length !== 6}>{working("confirm")} Confirm</Button>
              <Button type="button" variant="ghost" disabled={!!busy} onClick={() => { setRestart(true); setError(""); }}>Start again</Button>
            </div>
          </form>
        ) : step === "approved" ? (
          <>
            <p className="text-sm">
              <span className="font-semibold">{link.golferName}</span>
              <span className="text-muted-foreground"> · Handicap ID {link.golferId}</span>
            </p>
            <p className="text-sm text-muted-foreground">
              {link.lastSyncAt ? `Last updated ${format(parseISO(link.lastSyncAt), "MMM d 'at' h:mm a")}. ` : ""}
              New rounds arrive about once a day. Your coach and parents can't see imported rounds.
            </p>
            <Button variant="outline" onClick={sync} disabled={!!busy}>
              {working("sync") || <RefreshCw aria-hidden="true" />} Update now
            </Button>
          </>
        ) : step === "pending" ? (
          <>
            <p className="text-sm text-muted-foreground leading-relaxed">
              USGA is emailing the address on your record to ask if Under Par Mindset can see your scores.
              Approve it there, then come back and check.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button onClick={sync} disabled={!!busy}>{working("sync")} I've approved it</Button>
              <Button variant="ghost" onClick={async () => { if (await run("request_access")) toast.success("We asked USGA to email you again"); }} disabled={!!busy}>
                {working("request_access")} Send the email again
              </Button>
              {link.testServer && (
                <Button variant="outline" onClick={() => run("sandbox_approve")} disabled={!!busy}>
                  {working("sandbox_approve")} Approve as test golfer
                </Button>
              )}
            </div>
          </>
        ) : (
          <>
            <p className="text-sm text-muted-foreground leading-relaxed">
              USGA no longer lets us see your scores, so we removed your imported rounds. This happens when you withdraw
              approval or your golf club membership ends.
            </p>
            <Button onClick={() => run("request_access")} disabled={!!busy}>{working("request_access")} Ask for approval again</Button>
          </>
        )}

        {error && <p role="alert" className="text-sm font-medium text-destructive">{error}</p>}

        {["approved", "pending", "inactive"].includes(step) && (
          <div className="border-t border-border pt-3">
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="ghost" className="-ml-4 text-muted-foreground" disabled={!!busy}>Disconnect</Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Disconnect from USGA?</AlertDialogTitle>
                <AlertDialogDescription>
                  This removes your imported rounds and any mental check-ins you added to them. Rounds you logged yourself stay,
                  and your USGA scoring record doesn't change.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Keep connected</AlertDialogCancel>
                <AlertDialogAction onClick={() => run("disconnect")}>Disconnect</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
          </div>
        )}
      </div>
    </section>
  );
}
