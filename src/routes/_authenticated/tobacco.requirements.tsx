/**
 * /tobacco/requirements — public guide showing every document needed in
 * every region, per tobacco role, plus the full trade process. Data comes
 * live from tobacco_document_requirements (admin-editable), so this page
 * always reflects what the app actually enforces.
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { BadgeCheck, FileCheck2, Landmark, Leaf, Loader2, MapPin } from "lucide-react";
import { EmptyState, ToneBadge } from "@/components/tobacco/TobaccoShell";
import {
  TOBACCO_MARKETS,
  TOBACCO_ROLE_LABEL,
  TRADE_FLOW,
  TRADE_STATUS_LABEL,
  useAllTobaccoRequirements,
  type TobaccoRole,
} from "@/lib/tobacco";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/tobacco/requirements")({
  component: RequirementsGuide,
});

const ONBOARDING_STEPS = [
  "Create your Harvest Hub account",
  "Select the Tobacco Trader role and your tobacco sub-role",
  "Complete your tobacco profile",
  "Upload the documents required in your region",
  "Submit for verification",
  "Receive administrator approval",
  "Unlock marketplace actions",
  "Create listings or place offers",
  "Manage trades through the portal",
];

function RequirementsGuide() {
  const { data: requirements = [], isLoading } = useAllTobaccoRequirements();
  const [country, setCountry] = useState<string>("ZW");
  const [role, setRole] = useState<TobaccoRole | "all">("all");

  const countryReqs = requirements.filter((r) => (r.country ?? "ZW") === country);
  const shown =
    role === "all" ? countryReqs : countryReqs.filter((r) => r.applies_to.includes(role));
  const market = TOBACCO_MARKETS.find((m) => m.code === country);

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 lg:px-0">
      <Link to="/tobacco" className="text-xs text-muted-foreground hover:text-foreground">
        ← Tobacco market
      </Link>

      <div className="mt-4 mb-6">
        <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.2em] text-secondary/80">
          <Leaf className="h-3.5 w-3.5" /> Requirements & process guide
        </div>
        <h1 className="mt-1 font-display text-3xl text-foreground">
          What you need to trade tobacco
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
          Every document below is collected and verified inside Harvest Hub. Requirements
          differ by region and by role. This list is maintained by our compliance team
          and always matches what the verification wallet will ask you for.
        </p>
      </div>

      {/* Region selector */}
      <div className="mb-4 flex flex-wrap gap-1.5">
        {TOBACCO_MARKETS.map((m) => (
          <button
            key={m.code}
            type="button"
            onClick={() => setCountry(m.code)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition",
              country === m.code
                ? "border-secondary/60 bg-secondary/15 text-secondary"
                : "border-white/10 bg-white/[0.03] text-muted-foreground hover:border-white/20",
            )}
          >
            <MapPin className="h-3 w-3" />
            {m.name}
            {m.active ? (
              <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[8px] uppercase tracking-wide text-emerald-400">
                Active
              </span>
            ) : (
              <span className="rounded-full bg-white/[0.06] px-1.5 py-0.5 text-[8px] uppercase tracking-wide text-muted-foreground/70">
                Coming soon
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Role filter */}
      <div className="mb-6 flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setRole("all")}
          className={cn(
            "rounded-xl border px-3 py-1.5 text-xs transition",
            role === "all"
              ? "border-secondary/60 bg-secondary/15 text-secondary"
              : "border-white/10 bg-white/[0.03] text-muted-foreground hover:border-white/20",
          )}
        >
          All roles
        </button>
        {(Object.keys(TOBACCO_ROLE_LABEL) as TobaccoRole[]).map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => setRole(r)}
            className={cn(
              "rounded-xl border px-3 py-1.5 text-xs transition",
              role === r
                ? "border-secondary/60 bg-secondary/15 text-secondary"
                : "border-white/10 bg-white/[0.03] text-muted-foreground hover:border-white/20",
            )}
          >
            {TOBACCO_ROLE_LABEL[r]}
          </button>
        ))}
      </div>

      {/* Requirements */}
      {isLoading ? (
        <div className="grid place-items-center py-16">
          <Loader2 className="h-5 w-5 animate-spin text-secondary" />
        </div>
      ) : shown.length === 0 ? (
        <EmptyState
          icon={Landmark}
          title={`No requirements configured for ${market?.name ?? country} yet`}
          text="Requirements for this region are being finalised by our compliance team."
        />
      ) : (
        <div className="space-y-2">
          {shown.map((r) => (
            <div key={r.id} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
              <div className="flex flex-wrap items-center gap-2">
                <FileCheck2 className="h-4 w-4 text-secondary" />
                <span className="text-sm font-medium text-foreground">{r.label}</span>
                <ToneBadge tone={r.required ? "progress" : "neutral"}>
                  {r.required ? "Required" : "If applicable"}
                </ToneBadge>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{r.description}</p>
              <p className="mt-1 text-[10px] text-muted-foreground/70">
                Applies to: {r.applies_to.map((a) => TOBACCO_ROLE_LABEL[a]).join(", ")}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Process */}
      <div className="mt-10 grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
          <h2 className="mb-3 font-display text-lg text-foreground">Getting verified</h2>
          <ol className="space-y-2">
            {ONBOARDING_STEPS.map((s, i) => (
              <li key={s} className="flex items-start gap-2.5 text-xs text-muted-foreground">
                <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-secondary/15 text-[10px] font-semibold text-secondary">
                  {i + 1}
                </span>
                {s}
              </li>
            ))}
          </ol>
        </div>
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
          <h2 className="mb-3 font-display text-lg text-foreground">How a trade completes</h2>
          <ol className="space-y-2">
            {TRADE_FLOW.map((s, i) => (
              <li key={s} className="flex items-start gap-2.5 text-xs text-muted-foreground">
                <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-secondary/15 text-[10px] font-semibold text-secondary">
                  {i + 1}
                </span>
                {TRADE_STATUS_LABEL[s]}
              </li>
            ))}
          </ol>
          <p className="mt-4 flex items-start gap-2 text-[11px] leading-relaxed text-muted-foreground">
            <BadgeCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-secondary" />
            Every step is recorded with who changed it, when, and supporting evidence.
            Physical sale and settlement must follow the approved channels of the active market.
          </p>
        </div>
      </div>
    </div>
  );
}
