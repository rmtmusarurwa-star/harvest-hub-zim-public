/**
 * TobaccoShell — shared frame for every /dashboard/tobacco/* page.
 *
 * Renders inside the existing AppLayout (sidebar + topbar). Adds:
 *  - onboarding for accounts without a tobacco profile yet
 *  - verification status banner with progressive guidance
 *  - portal sub-navigation filtered by tobacco role
 */
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  BadgeCheck,
  ClipboardList,
  FileCheck2,
  Handshake,
  LayoutDashboard,
  Leaf,
  Loader2,
  PackagePlus,
  ShieldAlert,
  ShieldCheck,
  Store,
  Truck,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { cn } from "@/lib/utils";
import {
  CURRENT_SEASON,
  TOBACCO_ROLE_DESCRIPTION,
  TOBACCO_ROLE_LABEL,
  VERIFICATION_LABEL,
  VERIFICATION_TONE,
  ZW_PROVINCES,
  canBuy,
  canSell,
  computeProfileCompletion,
  isVerified,
  tdb,
  useTobaccoProfile,
  type TobaccoProfile,
  type TobaccoRole,
} from "@/lib/tobacco";

// ---------- small shared UI ----------
export function ToneBadge({
  tone,
  children,
}: {
  tone: "neutral" | "progress" | "good" | "bad";
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
        tone === "good" && "border-emerald-500/30 bg-emerald-500/10 text-emerald-400",
        tone === "bad" && "border-red-500/30 bg-red-500/10 text-red-400",
        tone === "progress" && "border-secondary/30 bg-secondary/10 text-secondary",
        tone === "neutral" && "border-white/10 bg-white/[0.05] text-muted-foreground",
      )}
    >
      {children}
    </span>
  );
}

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  icon?: LucideIcon;
}) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.035] p-4">
      <div className="flex items-center justify-between">
        <div className="text-[11px] uppercase tracking-[0.14em] text-muted-foreground">{label}</div>
        {Icon && <Icon className="h-4 w-4 text-secondary/70" />}
      </div>
      <div className="mt-2 font-display text-2xl text-foreground">{value}</div>
      {hint && <div className="mt-1 text-[11px] text-muted-foreground">{hint}</div>}
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  text,
  action,
}: {
  icon: LucideIcon;
  title: string;
  text: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="grid place-items-center rounded-2xl border border-dashed border-white/10 bg-white/[0.02] px-6 py-12 text-center">
      <div className="mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-secondary/10 text-secondary">
        <Icon className="h-5 w-5" />
      </div>
      <div className="text-sm font-semibold text-foreground">{title}</div>
      <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-muted-foreground">{text}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export const primaryBtnSm =
  "inline-flex h-9 items-center justify-center gap-2 rounded-xl bg-secondary px-4 text-xs font-semibold text-secondary-foreground transition hover:bg-secondary/90 disabled:opacity-60";
export const ghostBtnSm =
  "inline-flex h-9 items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-4 text-xs font-medium text-foreground transition hover:bg-white/[0.08] disabled:opacity-60";
export const dangerBtnSm =
  "inline-flex h-9 items-center justify-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-4 text-xs font-medium text-red-400 transition hover:bg-red-500/20 disabled:opacity-60";
export const inputSm =
  "h-9 w-full rounded-xl border border-white/10 bg-white/[0.045] px-3 text-xs text-foreground placeholder:text-muted-foreground/55 outline-none transition focus:border-secondary/60 focus:ring-2 focus:ring-secondary/20";

export const fmtMoney = (n: number | null | undefined, currency = "USD") =>
  n == null ? "—" : `${currency === "USD" ? "$" : currency + " "}${Number(n).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
export const fmtKg = (n: number | null | undefined) =>
  n == null ? "—" : `${Number(n).toLocaleString()} kg`;

// ---------- portal navigation ----------
type NavDef = { to: string; label: string; icon: LucideIcon; show: (r: TobaccoRole) => boolean };

const PORTAL_NAV: NavDef[] = [
  { to: "/dashboard/tobacco", label: "Overview", icon: LayoutDashboard, show: () => true },
  { to: "/dashboard/tobacco/verification", label: "Verification", icon: FileCheck2, show: () => true },
  { to: "/tobacco", label: "Marketplace", icon: Store, show: () => true },
  { to: "/dashboard/tobacco/listings", label: "My Listings", icon: ClipboardList, show: canSell },
  { to: "/dashboard/tobacco/create-listing", label: "Create Listing", icon: PackagePlus, show: canSell },
  { to: "/dashboard/tobacco/offers", label: "Offers", icon: Handshake, show: (r) => canSell(r) || canBuy(r) },
  { to: "/dashboard/tobacco/trades", label: "Trades", icon: Truck, show: () => true },
  { to: "/tobacco/requirements", label: "Requirements", icon: FileCheck2, show: () => true },
];

// ---------- onboarding (also serves users who signed up before tobacco existed) ----------
function TobaccoOnboarding() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const meta = (user?.user_metadata ?? {}) as Record<string, unknown>;
  const [role, setRole] = useState<TobaccoRole>((meta.tobacco_role as TobaccoRole) ?? "grower_seller");
  const [entity, setEntity] = useState<"individual" | "company">(
    (meta.tobacco_entity_type as "individual" | "company") ?? "individual",
  );
  const [legalName, setLegalName] = useState((meta.tobacco_legal_name as string) ?? "");
  const [businessName, setBusinessName] = useState((meta.tobacco_business_name as string) ?? "");
  const [timb, setTimb] = useState((meta.tobacco_timb_number as string) ?? "");
  const [province, setProvince] = useState((meta.tobacco_province as string) ?? "");
  const [contracted, setContracted] = useState(Boolean(meta.tobacco_contracted));
  const [contractor, setContractor] = useState((meta.tobacco_contractor_name as string) ?? "");
  const [err, setErr] = useState<string | null>(null);

  const create = useMutation({
    mutationFn: async () => {
      const draft: Partial<TobaccoProfile> = {
        tobacco_role: role,
        entity_type: entity,
        legal_name: legalName.trim(),
        business_name: businessName.trim(),
        timb_number: timb.trim(),
        province,
        contracted,
        contractor_name: contracted ? contractor.trim() : "",
        crop_season: CURRENT_SEASON,
      };
      const { error } = await tdb.from("tobacco_profiles").insert({
        user_id: user!.id,
        ...draft,
        verification_status: "incomplete",
        profile_completion: computeProfileCompletion(draft),
      });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["tobacco-profile"] }),
    onError: (e: Error) => setErr(e.message),
  });

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-6 text-center">
        <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-2xl border border-secondary/25 bg-secondary/10 text-secondary">
          <Leaf className="h-6 w-6" />
        </div>
        <h1 className="font-display text-3xl text-foreground">Set up Tobacco Trading</h1>
        <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">
          One Harvest Hub account, one more role. Tell us how you operate in tobacco —
          you can upload verification documents afterwards.
        </p>
      </div>

      <div className="space-y-5 rounded-3xl border border-white/10 bg-white/[0.03] p-6">
        <div>
          <div className="mb-2 text-xs uppercase tracking-[0.16em] text-muted-foreground">I operate as</div>
          <div className="grid gap-2 sm:grid-cols-2">
            {(Object.keys(TOBACCO_ROLE_LABEL) as TobaccoRole[]).map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setRole(value)}
                className={cn(
                  "rounded-xl border px-3 py-2.5 text-left transition",
                  role === value
                    ? "border-secondary/60 bg-secondary/10"
                    : "border-white/10 bg-white/[0.03] hover:border-white/20",
                )}
              >
                <div className="text-xs font-medium text-foreground">{TOBACCO_ROLE_LABEL[value]}</div>
                <div className="text-[10px] leading-snug text-muted-foreground">
                  {TOBACCO_ROLE_DESCRIPTION[value]}
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <div className="mb-2 text-xs uppercase tracking-[0.16em] text-muted-foreground">Operating as</div>
            <div className="flex gap-2">
              {(["individual", "company"] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setEntity(v)}
                  className={cn(
                    "flex-1 rounded-xl border px-3 py-2 text-xs capitalize transition",
                    entity === v
                      ? "border-secondary/60 bg-secondary/15 text-foreground"
                      : "border-white/10 bg-white/[0.03] text-muted-foreground hover:border-white/20",
                  )}
                >
                  {v}
                </button>
              ))}
            </div>
          </div>
          <div>
            <div className="mb-2 text-xs uppercase tracking-[0.16em] text-muted-foreground">Province</div>
            <select value={province} onChange={(e) => setProvince(e.target.value)} className={inputSm}>
              <option value="">Select province</option>
              {ZW_PROVINCES.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
          </div>
          <div>
            <div className="mb-2 text-xs uppercase tracking-[0.16em] text-muted-foreground">Legal name</div>
            <input value={legalName} onChange={(e) => setLegalName(e.target.value)} placeholder="As on ID / registration" className={inputSm} />
          </div>
          {entity === "company" ? (
            <div>
              <div className="mb-2 text-xs uppercase tracking-[0.16em] text-muted-foreground">Business name</div>
              <input value={businessName} onChange={(e) => setBusinessName(e.target.value)} placeholder="Trading name" className={inputSm} />
            </div>
          ) : (
            <div>
              <div className="mb-2 text-xs uppercase tracking-[0.16em] text-muted-foreground">TIMB number (optional)</div>
              <input value={timb} onChange={(e) => setTimb(e.target.value)} placeholder="Registration / licence no." className={inputSm} />
            </div>
          )}
        </div>

        {(role === "grower_seller" || role === "buyer_seller") && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <div className="mb-2 text-xs uppercase tracking-[0.16em] text-muted-foreground">Contract status</div>
              <div className="flex gap-2">
                {([false, true] as const).map((v) => (
                  <button
                    key={String(v)}
                    type="button"
                    onClick={() => setContracted(v)}
                    className={cn(
                      "flex-1 rounded-xl border px-3 py-2 text-xs transition",
                      contracted === v
                        ? "border-secondary/60 bg-secondary/15 text-foreground"
                        : "border-white/10 bg-white/[0.03] text-muted-foreground hover:border-white/20",
                    )}
                  >
                    {v ? "Contracted" : "Independent"}
                  </button>
                ))}
              </div>
            </div>
            {contracted && (
              <div>
                <div className="mb-2 text-xs uppercase tracking-[0.16em] text-muted-foreground">Contractor name</div>
                <input value={contractor} onChange={(e) => setContractor(e.target.value)} placeholder="Your contractor" className={inputSm} />
              </div>
            )}
          </div>
        )}

        {err && (
          <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">{err}</p>
        )}

        <button
          type="button"
          disabled={create.isPending || !legalName.trim() || !province}
          onClick={() => create.mutate()}
          className={cn(primaryBtnSm, "h-11 w-full rounded-2xl text-sm")}
        >
          {create.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Open my Tobacco Trader portal"}
        </button>
        <p className="text-center text-[10px] leading-relaxed text-muted-foreground">
          Tobacco sales in Zimbabwe run through TIMB-regulated channels. Harvest Hub records
          trades and verification for compliance; it is not a licensed auction floor.
        </p>
      </div>
    </div>
  );
}

// ---------- verification banner ----------
function VerificationBanner({ profile }: { profile: TobaccoProfile }) {
  const s = profile.verification_status;
  if (isVerified(s)) return null;
  const bad = VERIFICATION_TONE[s] === "bad";
  return (
    <div
      className={cn(
        "mb-6 flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center sm:justify-between",
        bad ? "border-red-500/25 bg-red-500/[0.06]" : "border-secondary/25 bg-secondary/[0.06]",
      )}
    >
      <div className="flex items-start gap-3">
        {bad ? (
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-400" />
        ) : (
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-secondary" />
        )}
        <div>
          <div className="text-sm font-semibold text-foreground">
            Verification: {VERIFICATION_LABEL[s]}
          </div>
          <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
            {s === "suspended"
              ? profile.suspension_reason || "Your tobacco account is suspended. Contact support."
              : s === "rejected"
                ? "Your verification was rejected. Review admin feedback and resubmit your documents."
                : "Restricted actions (publishing listings, making offers, trading) stay locked until an administrator verifies your documents."}
          </p>
        </div>
      </div>
      {s !== "suspended" && (
        <Link to="/dashboard/tobacco/verification" className={cn(primaryBtnSm, "shrink-0")}>
          {s === "not_started" || s === "incomplete" ? "Complete verification" : "View verification"}
        </Link>
      )}
    </div>
  );
}

// ---------- shell ----------
export function TobaccoShell({ children }: { children: React.ReactNode }) {
  const { session, loading } = useAuth();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { data: profile, isLoading } = useTobaccoProfile();

  useEffect(() => {
    if (!loading && !session) navigate({ to: "/login" });
  }, [loading, session, navigate]);

  const nav = useMemo(
    () => (profile ? PORTAL_NAV.filter((n) => n.show(profile.tobacco_role)) : []),
    [profile],
  );

  if (loading || isLoading) {
    return (
      <div className="grid min-h-[50vh] place-items-center">
        <Loader2 className="h-5 w-5 animate-spin text-secondary" />
      </div>
    );
  }
  if (!session) return null;
  if (!profile) return <TobaccoOnboarding />;

  return (
    <div>
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.2em] text-secondary/80">
            <Leaf className="h-3.5 w-3.5" /> Tobacco Trade · {profile.crop_season || CURRENT_SEASON}
          </div>
          <h1 className="mt-1 font-display text-2xl text-foreground sm:text-3xl">
            {TOBACCO_ROLE_LABEL[profile.tobacco_role]} portal
          </h1>
        </div>
        <ToneBadge tone={VERIFICATION_TONE[profile.verification_status]}>
          {isVerified(profile.verification_status) && <BadgeCheck className="h-3.5 w-3.5" />}
          {VERIFICATION_LABEL[profile.verification_status]}
        </ToneBadge>
      </div>

      <nav className="mb-6 flex gap-1.5 overflow-x-auto rounded-2xl border border-white/10 bg-white/[0.03] p-1.5">
        {nav.map(({ to, label, icon: Icon }) => {
          const active = pathname === to || (to !== "/dashboard/tobacco" && pathname.startsWith(to));
          return (
            <Link
              key={to}
              to={to}
              className={cn(
                "inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium transition",
                active
                  ? "bg-secondary/15 text-secondary"
                  : "text-muted-foreground hover:bg-white/[0.05] hover:text-foreground",
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </Link>
          );
        })}
      </nav>

      <VerificationBanner profile={profile} />
      {children}
    </div>
  );
}
