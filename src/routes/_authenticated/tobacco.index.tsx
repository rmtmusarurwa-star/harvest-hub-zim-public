/**
 * /tobacco — public Tobacco Marketplace.
 * Guests see limited listing cards; verified tobacco buyers can open
 * listings and make offers. Only admin-approved (active+) listings appear.
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BadgeCheck, Filter, Leaf, Loader2, MapPin, Scale, SearchX } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import {
  EmptyState,
  ToneBadge,
  fmtKg,
  fmtMoney,
  inputSm,
} from "@/components/tobacco/TobaccoShell";
import {
  TOBACCO_MARKETS,
  TOBACCO_TYPES,
  ZW_PROVINCES,
  useTobaccoBidStats,
  tdb,
  type TobaccoListing,
} from "@/lib/tobacco";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/tobacco/")({
  component: TobaccoMarket,
});

type ImageRow = { listing_id: string; storage_path: string; sort: number };

function TobaccoMarket() {
  const { session } = useAuth();
  const [market, setMarket] = useState<string>("all");
  const [filters, setFilters] = useState({
    type: "",
    province: "",
    season: "",
    grade: "",
    priceMin: "",
    priceMax: "",
    weightMin: "",
    contracted: "",
    inspection: "",
    q: "",
  });
  const set = (k: keyof typeof filters, v: string) => setFilters((p) => ({ ...p, [k]: v }));

  const { data: listings = [], isLoading } = useQuery({
    queryKey: ["tobacco-market"],
    queryFn: async () => {
      const { data, error } = await tdb
        .from("tobacco_listings")
        .select("*")
        .in("status", ["active", "offer_received", "negotiation", "inspection_scheduled"])
        .is("deleted_at", null)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as TobaccoListing[];
    },
  });

  const { data: images = [] } = useQuery({
    queryKey: ["tobacco-market-images", listings.map((l) => l.id).join(",")],
    enabled: listings.length > 0,
    queryFn: async () => {
      const { data, error } = await tdb
        .from("tobacco_listing_images")
        .select("listing_id, storage_path, sort")
        .in("listing_id", listings.map((l) => l.id))
        .order("sort");
      if (error) throw error;
      return (data ?? []) as ImageRow[];
    },
  });

  const coverByListing = useMemo(() => {
    const map = new Map<string, string>();
    for (const img of images) {
      if (!map.has(img.listing_id)) {
        map.set(
          img.listing_id,
          supabase.storage.from("tobacco-listing-images").getPublicUrl(img.storage_path).data.publicUrl,
        );
      }
    }
    return map;
  }, [images]);

  const { data: bidStats } = useTobaccoBidStats();

  const filtered = listings.filter((l) => {
    if (market !== "all" && (l.country ?? "ZW") !== market) return false;
    if (filters.type && l.tobacco_type !== filters.type) return false;
    if (filters.province && l.province !== filters.province) return false;
    if (filters.season && !l.crop_season.includes(filters.season)) return false;
    if (filters.grade && !l.estimated_grade.toLowerCase().includes(filters.grade.toLowerCase())) return false;
    if (filters.priceMin && l.asking_price_per_kg < Number(filters.priceMin)) return false;
    if (filters.priceMax && l.asking_price_per_kg > Number(filters.priceMax)) return false;
    if (filters.weightMin && l.estimated_weight_kg < Number(filters.weightMin)) return false;
    if (filters.contracted === "yes" && !l.contracted) return false;
    if (filters.contracted === "no" && l.contracted) return false;
    if (filters.inspection === "yes" && !l.inspection_available) return false;
    if (filters.q && !`${l.title} ${l.variety} ${l.district}`.toLowerCase().includes(filters.q.toLowerCase()))
      return false;
    return true;
  });

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 lg:px-0">
      <div className="mb-6">
        <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.2em] text-secondary/80">
          <Leaf className="h-3.5 w-3.5" /> Verified tobacco marketplace
        </div>
        <h1 className="mt-1 font-display text-3xl text-foreground">Tobacco Market</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
          Every listing is from a verified seller and approved by Harvest Hub before going live.
          Trades are recorded end-to-end for compliance; settlement follows approved channels.
        </p>
        {!session && (
          <p className="mt-3 rounded-2xl border border-secondary/20 bg-secondary/[0.06] px-4 py-3 text-xs text-muted-foreground">
            You're browsing as a guest.{" "}
            <Link to="/signup" className="text-secondary hover:underline">Create an account</Link>{" "}
            and complete tobacco buyer verification to make offers.
          </p>
        )}
      </div>

      {/* Market selector */}
      <div className="mb-4 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setMarket("all")}
          className={cn(
            "rounded-xl border px-3 py-2 text-xs font-medium transition",
            market === "all"
              ? "border-secondary/60 bg-secondary/15 text-secondary"
              : "border-white/10 bg-white/[0.03] text-muted-foreground hover:border-white/20",
          )}
        >
          All markets
        </button>
        {TOBACCO_MARKETS.map((m) => {
          const count = listings.filter((l) => (l.country ?? "ZW") === m.code).length;
          return (
            <button
              key={m.code}
              type="button"
              onClick={() => setMarket(m.code)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition",
                market === m.code
                  ? "border-secondary/60 bg-secondary/15 text-secondary"
                  : "border-white/10 bg-white/[0.03] text-muted-foreground hover:border-white/20",
              )}
            >
              {m.name}
              <span className="rounded-full bg-white/[0.07] px-1.5 py-0.5 text-[9px] text-muted-foreground">
                {count}
              </span>
            </button>
          );
        })}
        <Link
          to="/tobacco/requirements"
          className="ml-auto text-xs text-secondary hover:underline"
        >
          Documents needed per region →
        </Link>
      </div>

      {/* Filters */}
      <div className="mb-6 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
        <div className="mb-3 flex items-center gap-2 text-xs font-medium text-foreground">
          <Filter className="h-3.5 w-3.5 text-secondary" /> Filters
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          <input className={inputSm} placeholder="Search title, variety…" value={filters.q} onChange={(e) => set("q", e.target.value)} />
          <select className={inputSm} value={filters.type} onChange={(e) => set("type", e.target.value)}>
            <option value="">All types</option>
            {TOBACCO_TYPES.map((t) => (
              <option key={t.value} value={t.value}>{t.label}</option>
            ))}
          </select>
          <select className={inputSm} value={filters.province} onChange={(e) => set("province", e.target.value)}>
            <option value="">All provinces</option>
            {ZW_PROVINCES.map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
          <input className={inputSm} placeholder="Grade contains…" value={filters.grade} onChange={(e) => set("grade", e.target.value)} />
          <input className={inputSm} placeholder="Season (e.g. 2026)" value={filters.season} onChange={(e) => set("season", e.target.value)} />
          <input type="number" className={inputSm} placeholder="Min $/kg" value={filters.priceMin} onChange={(e) => set("priceMin", e.target.value)} />
          <input type="number" className={inputSm} placeholder="Max $/kg" value={filters.priceMax} onChange={(e) => set("priceMax", e.target.value)} />
          <input type="number" className={inputSm} placeholder="Min weight (kg)" value={filters.weightMin} onChange={(e) => set("weightMin", e.target.value)} />
          <select className={inputSm} value={filters.contracted} onChange={(e) => set("contracted", e.target.value)}>
            <option value="">Contract: any</option>
            <option value="yes">Contracted</option>
            <option value="no">Independent</option>
          </select>
          <select className={inputSm} value={filters.inspection} onChange={(e) => set("inspection", e.target.value)}>
            <option value="">Inspection: any</option>
            <option value="yes">Inspection available</option>
          </select>
        </div>
      </div>

      {isLoading ? (
        <div className="grid place-items-center py-16">
          <Loader2 className="h-5 w-5 animate-spin text-secondary" />
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={SearchX}
          title={listings.length === 0 ? "No live tobacco listings yet" : "Nothing matches those filters"}
          text={
            listings.length === 0
              ? "Approved listings from verified sellers will appear here as the season opens."
              : "Try broadening your filters."
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((l) => (
            <Link
              key={l.id}
              to="/tobacco/$listingId"
              params={{ listingId: l.id }}
              className="group overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03] transition hover:border-secondary/40 hover:bg-white/[0.05]"
            >
              <div className="relative h-36 bg-white/[0.04]">
                {coverByListing.get(l.id) ? (
                  <img
                    src={coverByListing.get(l.id)}
                    alt={l.title}
                    className="h-full w-full object-cover transition group-hover:scale-[1.02]"
                  />
                ) : (
                  <div className="grid h-full w-full place-items-center text-muted-foreground/40">
                    <Leaf className="h-8 w-8" />
                  </div>
                )}
                <div className="absolute left-2 top-2 flex gap-1.5">
                  <ToneBadge tone="good">
                    <BadgeCheck className="h-3 w-3" /> Verified seller
                  </ToneBadge>
                  {l.inspection_available && <ToneBadge tone="progress">Inspection</ToneBadge>}
                </div>
              </div>
              <div className="p-4">
                <div className="truncate text-sm font-semibold text-foreground">{l.title}</div>
                <div className="mt-1 flex items-center gap-1 text-[11px] text-muted-foreground">
                  <MapPin className="h-3 w-3" />
                  {TOBACCO_MARKETS.find((m) => m.code === (l.country ?? "ZW"))?.name ?? l.country}
                  {" · "}{l.province}{l.district ? ` · ${l.district}` : ""} · {l.crop_season}
                </div>
                <div className="mt-2 flex items-center justify-between">
                  <div className="font-display text-lg text-secondary">
                    {fmtMoney(l.asking_price_per_kg, l.currency)}<span className="text-xs text-muted-foreground">/kg</span>
                  </div>
                  <div className={cn("flex items-center gap-1 text-[11px] text-muted-foreground")}>
                    <Scale className="h-3 w-3" />
                    {l.bale_count} bales · {fmtKg(l.estimated_weight_kg)}
                  </div>
                </div>
                <div className="mt-1 text-[11px] text-muted-foreground">
                  {TOBACCO_TYPES.find((t) => t.value === l.tobacco_type)?.label ?? l.tobacco_type}
                  {l.estimated_grade && ` · Est. grade ${l.estimated_grade}`}
                  {" · "}Listed {new Date(l.created_at).toLocaleDateString()}
                </div>
                {bidStats?.get(l.id) && (
                  <div className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-secondary/25 bg-secondary/[0.08] px-2.5 py-1 text-[11px] font-medium text-secondary">
                    {bidStats.get(l.id)!.open_bids} open bid{bidStats.get(l.id)!.open_bids === 1 ? "" : "s"}
                    {" · "}top {fmtMoney(bidStats.get(l.id)!.top_price, l.currency)}/kg
                  </div>
                )}
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
