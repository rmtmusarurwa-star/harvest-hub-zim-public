/**
 * /dashboard/tobacco/listings — seller's tobacco listings with lifecycle actions.
 * Publishing/approval transitions are enforced server-side; buttons here only
 * expose transitions the current user is allowed to make.
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ClipboardList, Loader2, PackagePlus, Send, XCircle } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import {
  EmptyState,
  TobaccoShell,
  ToneBadge,
  dangerBtnSm,
  fmtKg,
  fmtMoney,
  ghostBtnSm,
  primaryBtnSm,
} from "@/components/tobacco/TobaccoShell";
import {
  LISTING_STATUS_LABEL,
  isVerified,
  logTobaccoAudit,
  tdb,
  useTobaccoProfile,
  type TobaccoListing,
  type TobaccoListingStatus,
} from "@/lib/tobacco";

export const Route = createFileRoute("/_authenticated/dashboard_/tobacco/listings")({
  component: () => (
    <TobaccoShell>
      <MyListings />
    </TobaccoShell>
  ),
});

const STATUS_TONE = (s: TobaccoListingStatus): "neutral" | "progress" | "good" | "bad" => {
  if (["active", "approved", "completed"].includes(s)) return "good";
  if (["rejected", "suspended", "expired", "cancelled"].includes(s)) return "bad";
  if (["draft"].includes(s)) return "neutral";
  return "progress";
};

function MyListings() {
  const { user } = useAuth();
  const { data: profile } = useTobaccoProfile();
  const qc = useQueryClient();
  const [err, setErr] = useState<string | null>(null);

  const { data: listings = [], isLoading } = useQuery({
    queryKey: ["tobacco-my-listings", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await tdb
        .from("tobacco_listings")
        .select("*")
        .eq("seller_id", user!.id)
        .is("deleted_at", null)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as TobaccoListing[];
    },
  });

  const transition = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: TobaccoListingStatus }) => {
      const { error } = await tdb.from("tobacco_listings").update({ status }).eq("id", id);
      if (error) throw error;
      await logTobaccoAudit(user!.id, `listing_${status}`, "tobacco_listing", id);
    },
    onSuccess: () => {
      setErr(null);
      qc.invalidateQueries({ queryKey: ["tobacco-my-listings"] });
    },
    onError: (e: Error) => setErr(e.message),
  });

  if (isLoading) return <Loader2 className="mx-auto h-5 w-5 animate-spin text-secondary" />;
  const verified = isVerified(profile?.verification_status);

  if (listings.length === 0) {
    return (
      <EmptyState
        icon={ClipboardList}
        title="No listings yet"
        text="Create a tobacco listing to reach verified buyers. Listings pass admin review before going live."
        action={
          <Link to="/dashboard/tobacco/create-listing" className={primaryBtnSm}>
            <PackagePlus className="h-3.5 w-3.5" /> Create listing
          </Link>
        }
      />
    );
  }

  return (
    <div className="space-y-3">
      {err && (
        <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">{err}</p>
      )}
      {listings.map((l) => (
        <div key={l.id} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  to="/tobacco/$listingId"
                  params={{ listingId: l.id }}
                  className="truncate text-sm font-semibold text-foreground hover:text-secondary"
                >
                  {l.title || "Untitled listing"}
                </Link>
                <ToneBadge tone={STATUS_TONE(l.status)}>{LISTING_STATUS_LABEL[l.status]}</ToneBadge>
              </div>
              <div className="mt-1 text-xs text-muted-foreground">
                {l.bale_count} bales · {fmtKg(l.estimated_weight_kg)} ·{" "}
                {fmtMoney(l.asking_price_per_kg, l.currency)}/kg · {l.province}
                {l.district ? `, ${l.district}` : ""} · {l.crop_season}
              </div>
              {l.admin_feedback && ["rejected", "suspended"].includes(l.status) && (
                <p className="mt-2 rounded-xl border border-red-500/25 bg-red-500/[0.07] px-3 py-2 text-xs text-red-400">
                  Admin feedback: {l.admin_feedback}
                </p>
              )}
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {(l.status === "draft" || l.status === "awaiting_verification" || l.status === "rejected") && (
                <button
                  type="button"
                  className={primaryBtnSm}
                  disabled={transition.isPending || !verified}
                  title={verified ? undefined : "Complete verification first"}
                  onClick={() => transition.mutate({ id: l.id, status: "pending_review" })}
                >
                  <Send className="h-3.5 w-3.5" /> Submit for review
                </button>
              )}
              {!["completed", "cancelled", "conditional_trade"].includes(l.status) && (
                <button
                  type="button"
                  className={dangerBtnSm}
                  disabled={transition.isPending}
                  onClick={() => {
                    if (window.confirm("Cancel this listing? This can't be undone.")) {
                      transition.mutate({ id: l.id, status: "cancelled" });
                    }
                  }}
                >
                  <XCircle className="h-3.5 w-3.5" /> Cancel
                </button>
              )}
              <Link to="/dashboard/tobacco/offers" className={ghostBtnSm}>
                Offers
              </Link>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
