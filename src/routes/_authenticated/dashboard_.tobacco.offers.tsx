/**
 * /dashboard/tobacco/offers — negotiation centre.
 * Sellers see offers on their listings; buyers see offers they've made.
 * Accepting runs the transaction-safe accept_tobacco_offer RPC which
 * creates the conditional trade server-side.
 */
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Handshake, Loader2, MessageCircleQuestion, RotateCcw, X } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import {
  EmptyState,
  TobaccoShell,
  ToneBadge,
  dangerBtnSm,
  fmtKg,
  fmtMoney,
  ghostBtnSm,
  inputSm,
  primaryBtnSm,
} from "@/components/tobacco/TobaccoShell";
import {
  canBuy,
  canSell,
  logTobaccoAudit,
  tdb,
  useTobaccoProfile,
  type TobaccoListing,
  type TobaccoOffer,
  type TobaccoOfferStatus,
} from "@/lib/tobacco";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/dashboard_/tobacco/offers")({
  component: () => (
    <TobaccoShell>
      <OffersPage />
    </TobaccoShell>
  ),
});

const OFFER_TONE: Record<TobaccoOfferStatus, "neutral" | "progress" | "good" | "bad"> = {
  open: "progress",
  clarification_requested: "progress",
  countered: "progress",
  accepted: "good",
  rejected: "bad",
  withdrawn: "neutral",
  expired: "neutral",
};
const OFFER_LABEL: Record<TobaccoOfferStatus, string> = {
  open: "Open",
  clarification_requested: "Clarification requested",
  countered: "Countered",
  accepted: "Accepted",
  rejected: "Rejected",
  withdrawn: "Withdrawn",
  expired: "Expired",
};

type OfferWithListing = TobaccoOffer & { tobacco_listings: TobaccoListing | null };

function OffersPage() {
  const { user } = useAuth();
  const { data: profile } = useTobaccoProfile();
  const [tab, setTab] = useState<"selling" | "buying">("selling");

  const { data: offers = [], isLoading } = useQuery({
    queryKey: ["tobacco-offers-page", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await tdb
        .from("tobacco_offers")
        .select("*, tobacco_listings(*)")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as OfferWithListing[];
    },
  });

  if (!profile) return null;
  const seller = canSell(profile.tobacco_role);
  const buyer = canBuy(profile.tobacco_role);
  const activeTab = seller && buyer ? tab : seller ? "selling" : "buying";

  const sellingOffers = offers.filter((o) => o.tobacco_listings?.seller_id === user?.id);
  const buyingOffers = offers.filter((o) => o.buyer_id === user?.id && o.tobacco_listings?.seller_id !== user?.id);
  const shown = activeTab === "selling" ? sellingOffers : buyingOffers;

  return (
    <div className="space-y-4">
      {seller && buyer && (
        <div className="inline-flex gap-1 rounded-xl border border-white/10 bg-white/[0.03] p-1">
          {(["selling", "buying"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={cn(
                "rounded-lg px-4 py-1.5 text-xs font-medium capitalize transition",
                activeTab === t ? "bg-secondary/15 text-secondary" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {t}
            </button>
          ))}
        </div>
      )}

      {isLoading ? (
        <Loader2 className="mx-auto h-5 w-5 animate-spin text-secondary" />
      ) : shown.length === 0 ? (
        <EmptyState
          icon={Handshake}
          title={activeTab === "selling" ? "No offers received yet" : "You haven't made any offers"}
          text={
            activeTab === "selling"
              ? "When verified buyers make offers on your listings, they appear here with full negotiation history."
              : "Browse the tobacco market and submit an offer on a listing to start negotiating."
          }
          action={
            activeTab === "buying" ? (
              <Link to="/tobacco" className={primaryBtnSm}>Browse tobacco</Link>
            ) : undefined
          }
        />
      ) : (
        shown.map((o) => <OfferCard key={o.id} offer={o} viewAs={activeTab} />)
      )}
    </div>
  );
}

function OfferCard({ offer, viewAs }: { offer: OfferWithListing; viewAs: "selling" | "buying" }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [err, setErr] = useState<string | null>(null);
  const [countering, setCountering] = useState(false);
  const [counterPrice, setCounterPrice] = useState(String(offer.price_per_kg));
  const [counterMsg, setCounterMsg] = useState("");

  const listing = offer.tobacco_listings;
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["tobacco-offers-page"] });
    qc.invalidateQueries({ queryKey: ["tobacco-my-offers"] });
    qc.invalidateQueries({ queryKey: ["tobacco-my-trades"] });
  };

  const accept = useMutation({
    mutationFn: async () => {
      const { data, error } = await tdb.rpc("accept_tobacco_offer", { _offer_id: offer.id });
      if (error) throw error;
      return data as string;
    },
    onSuccess: () => {
      invalidate();
      navigate({ to: "/dashboard/tobacco/trades" });
    },
    onError: (e: Error) => setErr(e.message),
  });

  const setStatus = useMutation({
    mutationFn: async (status: TobaccoOfferStatus) => {
      const { error } = await tdb.from("tobacco_offers").update({ status }).eq("id", offer.id);
      if (error) throw error;
      await logTobaccoAudit(user!.id, `offer_${status}`, "tobacco_offer", offer.id);
    },
    onSuccess: invalidate,
    onError: (e: Error) => setErr(e.message),
  });

  const counter = useMutation({
    mutationFn: async () => {
      const price = Number(counterPrice);
      if (!price || price <= 0) throw new Error("Enter a counter price.");
      const { error: e1 } = await tdb.from("tobacco_offers").update({ status: "countered" }).eq("id", offer.id);
      if (e1) throw e1;
      const { error: e2 } = await tdb.from("tobacco_offers").insert({
        listing_id: offer.listing_id,
        buyer_id: offer.buyer_id,
        parent_offer_id: offer.id,
        created_by: user!.id,
        price_per_kg: price,
        requested_weight_kg: offer.requested_weight_kg,
        requested_bales: offer.requested_bales,
        currency: offer.currency,
        delivery_method: offer.delivery_method,
        payment_terms: offer.payment_terms,
        inspection_required: offer.inspection_required,
        message: counterMsg.trim(),
      });
      if (e2) throw e2;
      await logTobaccoAudit(user!.id, "offer_countered", "tobacco_offer", offer.id, { counter_price: price });
    },
    onSuccess: () => {
      setCountering(false);
      invalidate();
    },
    onError: (e: Error) => setErr(e.message),
  });

  const iAmSeller = viewAs === "selling";
  const isCounterToMe = offer.created_by !== user?.id;
  const actionable = ["open", "clarification_requested"].includes(offer.status);
  const mine = offer.created_by === user?.id;

  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {listing ? (
              <Link
                to="/tobacco/$listingId"
                params={{ listingId: listing.id }}
                className="truncate text-sm font-semibold text-foreground hover:text-secondary"
              >
                {listing.title || "Listing"}
              </Link>
            ) : (
              <span className="text-sm font-semibold text-foreground">Listing unavailable</span>
            )}
            <ToneBadge tone={OFFER_TONE[offer.status]}>{OFFER_LABEL[offer.status]}</ToneBadge>
            {offer.parent_offer_id && <ToneBadge tone="neutral">Counteroffer</ToneBadge>}
          </div>
          <div className="mt-1 text-xs text-muted-foreground">
            <span className="font-semibold text-secondary">{fmtMoney(offer.price_per_kg, offer.currency)}/kg</span>
            {" · "}{fmtKg(offer.requested_weight_kg)}
            {offer.requested_bales > 0 && ` · ${offer.requested_bales} bales`}
            {" · "}{offer.delivery_method}
            {offer.inspection_required && " · inspection required"}
            {offer.expires_at && ` · expires ${new Date(offer.expires_at).toLocaleDateString()}`}
          </div>
          {offer.payment_terms && (
            <div className="mt-0.5 text-[11px] text-muted-foreground">Terms: {offer.payment_terms}</div>
          )}
          {offer.message && (
            <p className="mt-2 rounded-xl bg-white/[0.04] px-3 py-2 text-xs text-muted-foreground">“{offer.message}”</p>
          )}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {actionable && (iAmSeller ? !mine : isCounterToMe) && (
            <>
              <button type="button" className={primaryBtnSm} disabled={accept.isPending}
                onClick={() => { if (window.confirm("Accept this offer? This creates a conditional trade.")) accept.mutate(); }}>
                {accept.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                Accept
              </button>
              <button type="button" className={ghostBtnSm} onClick={() => setCountering((v) => !v)}>
                <RotateCcw className="h-3.5 w-3.5" /> Counter
              </button>
              {iAmSeller && offer.status === "open" && (
                <button type="button" className={ghostBtnSm} disabled={setStatus.isPending}
                  onClick={() => setStatus.mutate("clarification_requested")}>
                  <MessageCircleQuestion className="h-3.5 w-3.5" /> Clarify
                </button>
              )}
              <button type="button" className={dangerBtnSm} disabled={setStatus.isPending}
                onClick={() => setStatus.mutate("rejected")}>
                <X className="h-3.5 w-3.5" /> Reject
              </button>
            </>
          )}
          {!iAmSeller && mine && ["open", "clarification_requested"].includes(offer.status) && (
            <button type="button" className={dangerBtnSm} disabled={setStatus.isPending}
              onClick={() => setStatus.mutate("withdrawn")}>
              <X className="h-3.5 w-3.5" /> Withdraw
            </button>
          )}
        </div>
      </div>

      {countering && (
        <div className="mt-3 flex flex-col gap-2 rounded-xl border border-secondary/20 bg-secondary/[0.05] p-3 sm:flex-row">
          <input type="number" step="0.01" min="0" className={cn(inputSm, "sm:w-36")}
            value={counterPrice} onChange={(e) => setCounterPrice(e.target.value)} placeholder="Counter $/kg" />
          <input className={inputSm} value={counterMsg} onChange={(e) => setCounterMsg(e.target.value)}
            placeholder="Message (optional)" />
          <button type="button" className={primaryBtnSm} disabled={counter.isPending} onClick={() => counter.mutate()}>
            {counter.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Send counteroffer"}
          </button>
        </div>
      )}

      {err && <p className="mt-3 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">{err}</p>}
    </div>
  );
}
