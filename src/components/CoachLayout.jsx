import { Outlet, Link, useLocation } from "react-router-dom";
import { Users, LogOut, HelpCircle, Settings } from "lucide-react";
import { cn } from "@/lib/utils";
import { useEffect, useState } from "react";
import Logo from "@/components/Logo";
import { base44 } from "@/api/base44Client";

const navItems = [
  { path: "/roster", label: "My Players", icon: Users },
];

export default function CoachLayout() {
  const location = useLocation();
  const [user, setUser] = useState(null);

  useEffect(() => {
    base44.auth.me().then(setUser);
  }, []);

  return (
    <div className="min-h-screen bg-background">
      <header className="bg-primary sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 py-2 flex items-center justify-between">
          <Link to="/roster" className="flex items-center gap-2.5">
            <Logo className="h-8 w-auto" />
            <span className="hidden sm:inline text-sm font-normal text-primary-foreground/85">
              {user?.user_type === "coach" ? "Coach" : "Parent"} View
            </span>
          </Link>
          <div className="flex items-center gap-1">
            <Link
              to="/support"
              className="flex h-11 w-11 items-center justify-center rounded-lg text-primary-foreground/85 hover:text-primary-foreground hover:bg-white/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              title="Support"
              aria-label="Support"
            >
              <HelpCircle className="w-5 h-5" />
            </Link>
            <Link
              to="/settings"
              className="flex h-11 w-11 items-center justify-center rounded-lg text-primary-foreground/85 hover:text-primary-foreground hover:bg-white/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              title="Settings"
              aria-label="Settings"
            >
              <Settings className="w-5 h-5" />
            </Link>
            <button
              onClick={() => base44.auth.logout()}
              className="flex h-11 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-sm font-semibold text-primary-foreground/85 hover:text-primary-foreground hover:bg-white/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <LogOut className="w-5 h-5" aria-hidden="true" /> <span className="sr-only sm:not-sr-only">Sign out</span>
            </button>
          </div>
        </div>
        <nav className="max-w-7xl mx-auto px-4 hidden md:flex gap-1">
          {navItems.map((item) => {
            const active = location.pathname.startsWith(item.path);
            return (
              <Link
                key={item.path}
                to={item.path}
                className={cn(
                  "flex items-center gap-1.5 border-b-[3px] px-3 py-2.5 text-sm font-semibold transition-colors",
                  active
                    ? "border-accent text-accent"
                    : "border-transparent text-primary-foreground/85 hover:text-primary-foreground hover:bg-white/10"
                )}
              >
                <item.icon className="w-4 h-4" />
                {item.label}
              </Link>
            );
          })}
        </nav>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-6 pb-28 md:pb-10">
        <Outlet />
      </main>

      {/* Mobile bottom nav */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 bg-card border-t border-border z-40 pb-[env(safe-area-inset-bottom)]">
        <div className="flex justify-around py-2">
          {navItems.map((item) => {
            const active = location.pathname.startsWith(item.path);
            return (
              <Link
                key={item.path}
                to={item.path}
                className={cn(
                  "flex flex-col items-center gap-0.5 min-h-11 justify-center px-3 py-1 text-xs font-semibold transition-colors",
                  active ? "text-primary" : "text-muted-foreground"
                )}
              >
                <item.icon className="w-5 h-5" />
                {item.label}
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}