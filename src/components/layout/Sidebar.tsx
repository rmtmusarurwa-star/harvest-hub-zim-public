import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { motion } from "framer-motion";
import {
  LayoutDashboard,
  Store,
  Users,
  MessageSquare,
  ShoppingBag,
  Truck,
  Wrench,
  Bug,
  LineChart,
  Wallet,
  Globe2,
  Receipt,
  Settings,
  Shield,
  Sprout,
  UserCircle,
  X,
  LogOut,
  ClipboardList,
  Leaf,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { ROLE_LABEL, useAuth } from "@/lib/auth-context";
import { useIsAdmin } from "@/lib/use-is-admin";
import { useTobaccoProfile } from "@/lib/tobacco";
import { Wordmark } from "@/components/brand/Wordmark";

export const NAV_ITEMS = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/marketplace", label: "Marketplace", icon: Store },
  { to: "/farmers", label: "Farmers", icon: Users },
  { to: "/chat", label: "Chat", icon: MessageSquare },
  { to: "/shops", label: "Shops", icon: ShoppingBag },
  { to: "/transport", label: "Transport", icon: Truck },
  { to: "/equipment", label: "Equipment", icon: Wrench },
  { to: "/disease-id", label: "Disease ID", icon: Bug },
  { to: "/market-intelligence", label: "Market Intelligence", icon: LineChart },
  { to: "/financial-hub", label: "Financial Hub", icon: Wallet },
  { to: "/community", label: "Community", icon: Globe2 },
  { to: "/orders", label: "Orders", icon: ClipboardList },
  { to: "/receipts", label: "Receipts", icon: Receipt },
  { to: "/settings", label: "Settings", icon: Settings },
] as const;

const ADMIN_ITEM = { to: "/admin", label: "Admin", icon: Shield } as const;
const ADMIN_TOBACCO_ITEM = {
  to: "/admin/tobacco",
  label: "Tobacco Admin",
  icon: Leaf,
} as const;
const TOBACCO_ITEM = {
  to: "/dashboard/tobacco",
  label: "Tobacco Trade",
  icon: Leaf,
} as const;

type Props = {
  mobileOpen: boolean;
  onCloseMobile: () => void;
};

export function Sidebar({ mobileOpen, onCloseMobile }: Props) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const navigate = useNavigate();
  const { profile, user, signOut } = useAuth();
  const { isAdmin } = useIsAdmin();
  const { data: tobaccoProfile } = useTobaccoProfile();
  const navItems = [
    ...NAV_ITEMS.slice(0, 2),
    ...(tobaccoProfile ? [TOBACCO_ITEM] : []),
    ...NAV_ITEMS.slice(2),
    ...(isAdmin ? [ADMIN_ITEM, ADMIN_TOBACCO_ITEM] : []),
  ];

  const displayName =
    profile?.full_name?.trim() || user?.email?.split("@")[0] || "Account";
  const initials = (displayName || "HH")
    .split(/\s+/)
    .map((s) => s[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();
  const roleLabel = profile ? ROLE_LABEL[profile.role] : "Member";

  async function handleLogout() {
    onCloseMobile();
    await signOut();
    navigate({ to: "/login" });
  }

  const content = (
    <div className="flex h-full flex-col gap-4 p-4">
      <Link
        to="/"
        onClick={onCloseMobile}
        className="premium-card flex items-center gap-3 px-3 py-3"
        aria-label="Harvest Hub home"
      >
        <Wordmark size={42} showTagline />
      </Link>

      <div className="px-2 text-[10px] uppercase tracking-[0.24em] text-muted-foreground">
        Operations
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto pr-1">
        {navItems.map(({ to, label, icon: Icon }) => {
          const active =
            pathname === to || pathname.startsWith(to + "/");
          return (
            <Link
              key={to}
              to={to}
              onClick={onCloseMobile}
              className={cn(
                "group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors",
                active
                  ? "text-secondary"
                  : "text-foreground/68 hover:bg-white/[0.045] hover:text-foreground"
              )}
            >
              {active && (
                <motion.span
                  layoutId="sidebar-active"
                  className="absolute inset-0 rounded-xl bg-secondary/10 shadow-[0_10px_28px_-20px_rgba(201,168,76,0.7)] ring-1 ring-secondary/25"
                  transition={{ type: "spring", stiffness: 500, damping: 40 }}
                />
              )}
              <Icon className="relative h-[18px] w-[18px] shrink-0" />
              <span className="relative truncate">{label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="ops-panel rounded-2xl p-3">
        <Link
          to="/profile/$userId"
          params={{ userId: user?.id ?? "" }}
          onClick={onCloseMobile}
          className="-m-1 flex items-center gap-3 rounded-xl p-1 transition hover:bg-white/[0.045]"
        >
          {profile?.avatar_url ? (
            <img
              src={profile.avatar_url}
              alt={displayName}
              className="h-10 w-10 shrink-0 rounded-full object-cover ring-1 ring-secondary/40"
            />
          ) : (
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary text-secondary font-display ring-1 ring-secondary/40">
              {initials}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm text-foreground">{displayName}</div>
            <div className="truncate text-[11px] uppercase tracking-wider text-secondary/80">
              {roleLabel}
            </div>
          </div>
          <UserCircle className="h-4 w-4 text-muted-foreground" />
        </Link>
        <div className="ops-divider my-3 h-px" />
        <button
          onClick={handleLogout}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.025] px-3 py-2 text-xs text-foreground/80 transition hover:border-white/20 hover:bg-white/[0.05] hover:text-foreground"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign out
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop */}
      <aside className="hidden lg:block fixed inset-y-0 left-0 w-72 z-40">
        <div className="glass-strong h-full rounded-r-[28px] border-r-secondary/10">
          {content}
        </div>
      </aside>

      {/* Mobile drawer */}
      <div
        className={cn(
          "lg:hidden fixed inset-0 z-50 transition-opacity",
          mobileOpen ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"
        )}
      >
        <div
          className="absolute inset-0 bg-background/70 backdrop-blur-sm"
          onClick={onCloseMobile}
        />
        <motion.aside
          initial={false}
          animate={{ x: mobileOpen ? 0 : "-100%" }}
          transition={{ type: "spring", stiffness: 400, damping: 40 }}
          className="glass-strong absolute inset-y-0 left-0 w-72 rounded-r-[28px]"
        >
          <button
            onClick={onCloseMobile}
            className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-white/5"
            aria-label="Close menu"
          >
            <X className="h-4 w-4" />
          </button>
          {content}
        </motion.aside>
      </div>
    </>
  );
}
