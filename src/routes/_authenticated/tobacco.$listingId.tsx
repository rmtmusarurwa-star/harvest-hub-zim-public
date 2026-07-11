/**
 * /tobacco/:listingId — public tobacco listing detail.
 * Guests + unverified users see the public card only. Verified tobacco
 * buyers get the offer form. No private seller data is ever rendered here;
 * the query itself is limited by RLS to public listing fields.
 */
import { createFileRoute, Link, useParams } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BadgeCheck,
  CalendarDays,
  Handshake,
  Leaf,
  Loader2,
  MapPin,
  Scale,
  ShieldCheck,
  Truck,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import {
  ToneBadge,
  fmtKg,
  fmtMoney,
  ghostBtnSm,
  inputSm,
  primaryBtnSm,
} from "@/components/tobacco/TobaccoShell";
import {
  TOBACCO_MARKETS,
  TOBACCO_TYPES,
  canBuy,
  isVerified,
  logTobaccoAudit,
  tdb,
  useTobaccoBidStats,
  useTobaccoProfile,
  type TobaccoListing,
} from "@/lib/tobacco";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/tobacco/$listingId")({
  component: TobaccoListingDetail,
});

function TobaccoListingDetail() {
  const { listingId } = useParams({ from: "/_authenticated/tobacco/$listingId" });
  const { session, user } = useAuth();
  const { data: profile } = useTobaccoProfile();

  const { data: listing, isLoading } = useQuery({
    queryKey: ["tobacco-listing", listingId],
    queryFn: async () => {
      const { data, error } = await tdb
        .from("tobacco_listings")
        .select("*")
        .eq("id", listingId)
        .maybeSingle();
      if (error) throw error;
      return data as TobaccoListing | null;
    },
  });

  const { data: images = [] } = useQuery({
    queryKey: ["tobacco-listing-images", listingId],
    queryFn: async () => {
      const { data, error } = await tdb
        .from("tobacco_listing_images")
        .select("storage_path, kind, sort")
        .eq("listing_id", listingId)
        .order("sort");
      if (error) throw error;
      return (data ?? []) as { storage_path: string; kind: string }[];
    },
  });

  if (isLoading) {
    return (
      <div className="grid min-h-[40vh] place-items-center">
        <Loader2 className="h-5 w-5 animate-spin text-secondary" />
      </div>
    );
  }
  if (!listing) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center">
        <p className="text-sm text-muted-foreground">
          This listing isn't available. It may have been sold, suspended or removed.
        </p>
        <Link to="/tobacco" className={cn(ghostBtnSm, "mt-4")}>Back to tobacco market</Link>
      </div>
    );
  }

  const isOwner = user?.id === listing.seller_id;
  const buyerEligible =
    !!profile && canBuy(profile.tobacco_role) && isVerified(profile.verification_status) && !isOwner;
  const typeLabel = TOBACCO_TYPES.find((t) => t.value === listing.tobacco_type)?.label ?? listing.tobacco_type;

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 lg:px-0">
      <Link to="/tobacco" className="text-xs text-muted-foreground hover:text-foreground">
        ← Tobacco market
      </Link>

      <div className="mt-4 grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
        <div>
          {/* Gallery */}
          <div className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.04]">
            {images.length > 0 ? (
              <div className="grid grid-cols-2 gap-1">
                {images.slice(0, 4).map((img, i) => (
                  <img
                    key={i}
                    src={supabase.storage.from("tobacco-listing-images").getPublicUrl(img.storage_path).data.publicUrl}
                    alt={`${listing.title} — ${img.kind}`}
                    className={cn("h-44 w-full object-cover", images.length === 1 && "col-span-2 h-64")}
                  />
                ))}
              </div>
            ) : (
              <div className="grid h-56 place-items-center text-muted-foreground/40">
                <Leaf className="h-10 w-10" />
              </div>
            )}
          </div>

          <div className="mt-5">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-2xl text-foreground">{listing.title}</h1>
              <ToneBadge tone="good"><BadgeCheck className="h-3 w-3" /> Verified seller</ToneBadge>
            </div>
            <div className="mt-2 flex flex-wrap gap-3 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3" />{listing.province}{listing.district ? `, ${listing.district}` : ""}{listing.general_location ? ` (${listing.general_location})` : ""}</span>
              <span className="inline-flex items-center gap-1"><CalendarDays className="h-3 w-3" />Season {listing.crop_season}</span>
              <span className="inline-flex items-center gap-1"><Scale className="h-3 w-3" />{listing.bale_count} bales · {fmtKg(listing.estimated_weight_kg)}</span>
            </div>

            <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Spec label="Type" value={typeLabel} />
              {listing.variety && <Spec label="Variety" value={listing.variety} />}
              {listing.estimated_grade && <Spec label="Est. grade" value={listing.estimated_grade} />}
              {listing.moisture_info && <Spec label="Moisture" value={listing.moisture_info} />}
              {listing.curing_method && <Spec label="Curing" value={listing.curing_method} />}
              <Spec label="Contract" value={listing.contracted ? `Contracted${listing.contractor_name ? ` — ${listing.contractor_name}` : ""}` : "Independent"} />
              {listing.min_quantity_kg > 0 && <Spec label="Min quantity" value={fmtKg(listing.min_quantity_kg)} />}
              {listing.available_from && <Spec label="Available from" value={new Date(listing.available_from).toLocaleDateString()} />}
              <Spec
                label="Fulfilment"
                value={[listing.collection_available && "Collection", listing.delivery_available && "Delivery"].filter(Boolean).join(" · ") || "—"}
              />
            </dl>

            {listing.description && (
              <div className="mt-5">
                <h2 className="mb-1 text-sm font-semibold text-foreground">Description</h2>
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">{listing.description}</p>
              </div>
            )}
            {listing.traceability && (
              <div className="mt-4">
                <h2 className="mb-1 text-sm font-semibold text-foreground">Traceability</h2>
                <p className="whitespace-pre-wrap text-xs leading-relaxed text-muted-foreground">{listing.traceability}</p>
              </div>
            )}

            <p className="mt-6 flex items-start gap-2 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 text-[11px] leading-relaxed text-muted-foreground">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-secondary" />
              Accepted offers create a conditional trade — final grade, weight and settlement are
              confirmed through inspection and recorded transport before completion. Physical sale
              and settlement must follow the approved/authorised channels for the active market.
            </p>
          </div>
        </div>

        {/* Offer panel */}
        <div className="lg:sticky lg:top-20 lg:self-start">
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
            <div className="font-display text-3xl text-secondary">
              {fmtMoney(listing.asking_price_per_kg, listing.currency)}
              <span className="text-sm text-muted-foreground">/kg {listing.negotiable ? "· negotiable" : ""}</span>
            </div>
            <div className="mt-1 text-xs text-muted-foreground">
              Indicative value {fmtMoney(listing.asking_price_per_kg * listing.estimated_weight_kg, listing.currency)} for the full lot
              {" · "}{TOBACCO_MARKETS.find((m) => m.code === (listing.country ?? "ZW"))?.name ?? "Zimbabwe"} market
            </div>
            <BidActivity listing={listing} />

            <div className="mt-4 border-t border-white/5 pt-4">
              {isOwner ? (
                <Link to="/dashboard/tobacco/offers" className={cn(primaryBtnSm, "w-full")}>
                  <Handshake className="h-3.5 w-3.5" /> View offers on this listing
                </Link>
              ) : !session ? (
                <>
                  <Link to="/signup" className={cn(primaryBtnSm, "w-full")}>Create account to make offers</Link>
                  <p className="mt-2 text-center text-[11px] text-muted-foreground">
                    Tobacco buying requires buyer verification.
                  </p>
                </>
              ) : !profile ? (
                <>
                  <Link to="/dashboard/tobacco" className={cn(primaryBtnSm, "w-full")}>Add the Tobacco Trader role</Link>
                  <p className="mt-2 text-center text-[11px] text-muted-foreground">
                    Set up your tobacco profile to participate in this market.
                  </p>
                </>
              ) : !buyerEligible ? (
                <>
                  <Link to="/dashboard/tobacco/verification" className={cn(primaryBtnSm, "w-full")}>
                    Complete buyer verification
                  </Link>
                  <p className="mt-2 text-center text-[11px] text-muted-foreground">
                    {canBuy(profile.tobacco_role)
                      ? "Offers unlock once an administrator verifies your buyer documents."
                      : "Your tobacco role doesn't include buying."}
                  </p>
                </>
              ) : (
                <OfferForm listing={listing} />
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Spec({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-white/8 bg-white/[0.03] px-3 py-2">
      <dt className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-xs text-foreground">{value}</dd>
    </div>
  );
}

function BidActivity({ listing }: { listing: TobaccoListing }) {
  const { data: bidStats } = useTobaccoBidStats();
  const stats = bidStats?.get(listing.id);
  if (!stats) return null;
  return (
    <div className="mt-3 rounded-xl border border-secondary/25 bg-secondary/[0.08] px-3 py-2 text-xs text-secondary">
      Live bidding: {stats.open_bids} open bid{stats.open_bids === 1 ? "" : "s"} · current top{" "}
      {fmtMoney(stats.top_price, listing.currency)}/kg
    </div>
  );
}

function OfferForm({ listing }: { listing: TobaccoListing }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [f, setF] = useState({
    price: String(listing.asking_price_per_kg || ""),
    weight: String(listing.estimated_weight_kg || ""),
    bales: String(listing.bale_count || ""),
    method: listing.collection_available ? "collection" : "delivery",
    date: "",
    terms: "",
    inspection: listing.inspection_available,
    expires: "",
    conditions: "",
    message: "",
  });
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));

  const submit = useMutation({
    mutationFn: async () => {
      const price = Number(f.price);
      const weight = Number(f.weight);
      if (!price || price <= 0) throw new Error("Enter a price per kg.");
      if (!weight || weight <= 0) throw new Error("Enter the weight you want.");
      if (listing.min_quantity_kg > 0 && weight < listing.min_quantity_kg)
        throw new Error(`Seller's minimum quantity is ${listing.min_quantity_kg} kg.`);
      const { data, error } = await tdb
        .from("tobacco_offers")
        .insert({
          listing_id: listing.id,
          buyer_id: user!.id,
          created_by: user!.id,
          price_per_kg: price,
          requested_weight_kg: weight,
          requested_bales: Number(f.bales) || 0,
          currency: listing.currency,
          delivery_method: f.method,
          proposed_date: f.date || null,
          payment_terms: f.terms.trim(),
          inspection_required: f.inspection,
          expires_at: f.expires ? new Date(f.expires).toISOString() : null,
          conditions: f.conditions.trim(),
          message: f.message.trim(),
        })
        .select("id")
        .single();
      if (error) throw error;
      await logTobaccoAudit(user!.id, "offer_submitted", "tobacco_offer", data.id, { listing_id: listing.id });
    },
    onSuccess: () => {
      setDone(true);
      qc.invalidateQueries({ queryKey: ["tobacco-my-offers"] });
    },
    onError: (e: Error) => setErr(e.message),
  });

  if (done) {
    return (
      <div className="text-center">
        <BadgeCheck className="mx-auto h-8 w-8 text-emerald-400" />
        <p className="mt-2 text-sm font-semibold text-foreground">Offer sent to the seller</p>
        <Link to="/dashboard/tobacco/offers" className={cn(ghostBtnSm, "mt-3 w-full")}>
          Track it in Offers
        </Link>
      </div>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit.mutate();
      }}
      className="space-y-2.5"
    >
      <div className="grid grid-cols-2 gap-2">
        <label className="text-[10px] text-muted-foreground">
          Offer $/kg
          <input type="number" step="0.01" min="0" className={inputSm} value={f.price} onChange={(e) => set("price", e.target.value)} />
        </label>
        <label className="text-[10px] text-muted-foreground">
          Weight (kg)
          <input type="number" min="0" className={inputSm} value={f.weight} onChange={(e) => set("weight", e.target.value)} />
        </label>
        <label className="text-[10px] text-muted-foreground">
          Bales
          <input type="number" min="0" className={inputSm} value={f.bales} onChange={(e) => set("bales", e.target.value)} />
        </label>
        <label className="text-[10px] text-muted-foreground">
          Collection / delivery
          <select className={inputSm} value={f.method} onChange={(e) => set("method", e.target.value)}>
            {listing.collection_available && <option value="collection">Collection</option>}
            {listing.delivery_available && <option value="delivery">Delivery</option>}
            {!listing.collection_available && !listing.delivery_available && <option value="collection">Collection</option>}
          </select>
        </label>
        <label className="text-[10px] text-muted-foreground">
          Proposed date
          <input type="date" className={inputSm} value={f.date} onChange={(e) => set("date", e.target.value)} />
        </label>
        <label className="text-[10px] text-muted-foreground">
          Offer expires
          <input type="date" className={inputSm} value={f.expires} onChange={(e) => set("expires", e.target.value)} />
        </label>
      </div>
      <input className={inputSm} placeholder="Payment terms (e.g. on confirmed delivery)" value={f.terms} onChange={(e) => set("terms", e.target.value)} />
      <input className={inputSm} placeholder="Conditions (optional)" value={f.conditions} onChange={(e) => set("conditions", e.target.value)} />
      <textarea className={cn(inputSm, "h-16 py-2")} placeholder="Message to seller (no phone numbers needed — chat opens after acceptance)" value={f.message} onChange={(e) => set("message", e.target.value)} />
      <label className="flex items-center gap-2 text-[11px] text-muted-foreground">
        <input type="checkbox" checked={f.inspection} onChange={(e) => set("inspection", e.target.checked)} className="accent-[#C9A84C]" />
        Require inspection before completion
      </label>
      {err && <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">{err}</p>}
      <button type="submit" disabled={submit.isPending} className={cn(primaryBtnSm, "w-full")}>
        {submit.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Handshake className="h-3.5 w-3.5" />}
        Submit offer
      </button>
      <p className="text-center text-[10px] leading-relaxed text-muted-foreground">
        <Truck className="mr-1 inline h-3 w-3" />
        Acceptance creates a conditional trade — not an instant sale.
      </p>
    </form>
  );
}
