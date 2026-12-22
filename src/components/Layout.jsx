import { useState } from "react";
import { Outlet, Link, useLocation } from "react-router-dom";
import { LayoutDashboard, Target, Flag, History, BookOpen, Dumbbell, PenLine, MessageSquare, UserPlus, HelpCircle, Settings, Menu } from "lucide-react";
import { cn } from "@/lib/utils";
import Logo from "@/components/Logo";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

const navItems = [
  { path: "/", label: "Dashboard", shortLabel: "Home", icon: LayoutDashboard, primary: true },
  { path: "/focus", label: "Win The Day", shortLabel: "Today", icon: Target, primary: true },
  { path: "/log-round", label: "Log Round", shortLabel: "Log", icon: Flag, primary: true },
  { path: "/rounds", label: "Rounds", icon: History, also: "/round/" },
  { path: "/goals", label: "Goals", icon: BookOpen },
  { path: "/mental-gym", label: "Mental Gym", shortLabel: "Gym", icon: Dumbbell, primary: true },
  { path: "/journal", label: "Journal", icon: PenLine },
  { path: "/coaching", label: "Coaching", icon: MessageSquare, also: "/booking" },
  { path: "/invite", label: "Invite", icon: UserPlus },
];

const accountItems = [
  { path: "/settings", label: "Settings", icon: Settings },
  { path: "/support", label: "Support", icon: HelpCircle },
];

// Phones show the four daily screens; everything else lives under More.
const tabItems = navItems.filter((item) => item.primary);
const moreItems = navItems.filter((item) => !item.primary);

const tabClass = (active) =>
  cn(
    "flex min-h-14 flex-col items-center justify-center gap-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
    active ? "text-primary" : "text-muted-foreground"
  );

function TabIcon({ icon: Icon, active }) {
  return (
    <span className={cn("flex h-7 w-12 items-center justify-center rounded-full transition-colors", active && "bg-accent")}>
      <Icon className="h-5 w-5" aria-hidden="true" />
    </span>
  );
}

export default function Layout() {
  const { pathname } = useLocation();
  const [moreOpen, setMoreOpen] = useState(false);

  const isActive = (item) => pathname === item.path || (item.also && pathname.startsWith(item.also));
  const moreActive = moreItems.some(isActive);

  return (
    <div className="min-h-screen bg-background">
      {/* Top header */}
      <header className="bg-primary sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 py-2 flex items-center justify-between">
          <Link to="/" aria-label="Dashboard" className="flex h-11 items-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
            <Logo className="h-8 w-auto" />
          </Link>
          <div className="flex items-center gap-1">
            {[...accountItems].reverse().map((item) => (
              <Link
                key={item.path}
                to={item.path}
                aria-label={item.label}
                title={item.label}
                className="flex h-11 w-11 items-center justify-center rounded-lg text-primary-foreground/85 hover:text-primary-foreground hover:bg-white/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <item.icon className="w-5 h-5" aria-hidden="true" />
              </Link>
            ))}
          </div>
        </div>
        {/* Desktop nav */}
        <nav aria-label="Main" className="max-w-7xl mx-auto px-4 hidden lg:flex gap-1">
          {navItems.map((item) => {
            const active = isActive(item);
            return (
              <Link
                key={item.path}
                to={item.path}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-1.5 whitespace-nowrap border-b-[3px] px-2.5 py-2.5 text-sm font-semibold transition-colors xl:px-3.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent",
                  active
                    ? "border-accent text-accent"
                    : "border-transparent text-primary-foreground/85 hover:text-primary-foreground hover:bg-white/10"
                )}
              >
                <item.icon className="w-4 h-4" aria-hidden="true" />
                {item.label}
              </Link>
            );
          })}
        </nav>
      </header>

      {/* Main content */}
      <main className="max-w-7xl mx-auto px-4 py-6 pb-28 lg:pb-10">
        <Outlet />
      </main>

      {/* Phone and tablet tab bar */}
      <nav
        aria-label="Main"
        className="lg:hidden fixed bottom-0 left-0 right-0 bg-card border-t border-border z-40 pb-[env(safe-area-inset-bottom)]"
      >
        <div className="mx-auto grid max-w-lg grid-cols-5">
          {tabItems.map((item) => {
            const active = isActive(item);
            return (
              <Link key={item.path} to={item.path} aria-current={active ? "page" : undefined} className={tabClass(active)}>
                <TabIcon icon={item.icon} active={active} />
                {item.shortLabel}
              </Link>
            );
          })}
          <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
            <SheetTrigger className={tabClass(moreActive)}>
              <TabIcon icon={Menu} active={moreActive} />
              More
            </SheetTrigger>
            <SheetContent side="bottom" className="rounded-t-2xl px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
              <SheetHeader className="text-left">
                <SheetTitle>More</SheetTitle>
                <SheetDescription className="sr-only">Other pages in the app</SheetDescription>
              </SheetHeader>
              <div className="mt-3 divide-y divide-border">
                {[...moreItems, ...accountItems].map((item) => {
                  const active = isActive(item);
                  return (
                    <Link
                      key={item.path}
                      to={item.path}
                      onClick={() => setMoreOpen(false)}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex min-h-12 items-center gap-3 px-2 text-base font-semibold text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                        active && "bg-muted"
                      )}
                    >
                      <item.icon className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
                      {item.label}
                    </Link>
                  );
                })}
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </nav>
    </div>
  );
}
