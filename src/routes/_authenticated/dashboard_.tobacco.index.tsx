/**
 * /dashboard/tobacco — role-personalised Tobacco Trader overview.
 * All numbers are live queries against the tobacco_* tables — no mock data.
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ClipboardList,
  FileCheck2,
  Handshake,
  Leaf,
  PackagePlus,
  Store,
  Truck,
  Wallet,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import {
  EmptyState,
  StatCard,
  TobaccoShell,
  fmtMoney,
  ghostBtnSm,
  primaryBtnSm,
} from "@/components/tobacco/TobaccoShell";
import {
  canBuy,
  canSell,
  isVerified,
  tdb,
  useTobaccoDocuments,
  useTobaccoProfile,
  type TobaccoListing,
  type TobaccoOffer,
  type TobaccoTrade,
} from "@/lib/tobacco";

export const Route = createFileRoute("/_authenticated/dashboard_/tobacco/")({
  component: () => (
    <TobaccoShell>
      <TobaccoOverview />
    </TobaccoShell>
  ),
});

function TobaccoOverview() {
  const { user } = useAuth();
  const { data: profile } = useTobaccoProfile();
  const { data: documents = [] } = useTobaccoDocuments();

  const { data: listings = [] } = useQuery({
    queryKey: ["tobacco-my-listings", user?.id],
    enabled: !!user && canSell(profile?.tobacco_role),
    queryFn: async () => {
      const { data, error } = await tdb
        .from("tobacco_listings")
        .select("*")
        .eq("seller_id", user!.id)
        .is("deleted_at", null);
      if (error) throw error;
      return (data ?? []) as TobaccoListing[];
    },
  });

  const { data: offers = [] } = useQuery({
    queryKey: ["tobacco-my-offers", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await tdb.from("tobacco_offers").select("*");
      if (error) throw error;
      return (data ?? []) as TobaccoOffer[];
    },
  });

  const { data: trades = [] } = useQuery({
    queryKey: ["tobacco-my-trades", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await tdb.from("tobacco_trades").select("*");
      if (error) throw error;
      return (data ?? []) as TobaccoTrade[];
    },
  });

  const { data: transport = [] } = useQuery({
    queryKey: ["tobacco-transport-overview", user?.id],
    enabled: !!user && profile?.tobacco_role === "transporter",
    queryFn: async () => {
      const { data, error } = await tdb.from("tobacco_transport_requests").select("*");
      if (error) throw error;
      return (data ?? []) as { status: string; transporter_id: string | null }[];
    },
  });

  const { data: inspections = [] } = useQuery({
    queryKey: ["tobacco-inspections-overview", user?.id],
    enabled: !!user && profile?.tobacco_role === "inspector",
    queryFn: async () => {
      const { data, error } = await tdb
        .from("tobacco_inspections")
        .select("*")
        .eq("inspector_id", user!.id);
      if (error) throw error;
      return (data ?? []) as { status: string }[];
    },
  });

  if (!profile) return null;
  const role = profile.tobacco_role;
  const verified = isVerified(profile.verification_status);

  const soon = new Date();
  soon.setDate(soon.getDate() + 30);
  const expiring = documents.filter(
    (d) => d.expiry_date && new Date(d.expiry_date) <= soon && d.status !== "expired",
  );

  const activeStatuses = ["active", "offer_received", "negotiation", "reserved", "inspection_scheduled"];
  const openTrades = trades.filter((t) => !["completed", "cancelled"].includes(t.status));
  const completedTrades = trades.filter((t) => t.status === "completed");
  const buyerOffers = offers.filter((o) => o.buyer_id === user?.id);
  const purchasedValue = completedTrades
    .filter((t) => t.buyer_id === user?.id)
    .reduce((s, t) => s + (t.final_value ?? t.agreed_price_per_kg * t.agreed_weight_kg), 0);

  return (
    <div className="space-y-6">
      {/* Stats */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Profile completion"
          value={`${profile.profile_completion}%`}
          hint={profile.profile_completion < 100 ? "Finish your profile to speed up review" : "Complete"}
          icon={FileCheck2}
        />
        {canSell(role) && (
          <>
            <StatCard
              label="Active listings"
              value={listings.filter((l) => activeStatuses.includes(l.status)).length}
              hint={`${listings.filter((l) => l.status === "draft").length} draft · ${listings.filter((l) => l.status === "pending_review").length} awaiting approval`}
              icon={ClipboardList}
            />
            <StatCard
              label="Offers received"
              value={offers.filter((o) => o.buyer_id !== user?.id && o.status === "open").length}
              hint="Open offers on your listings"
              icon={Handshake}
            />
          </>
        )}
        {canBuy(role) && (
          <>
            <StatCard
              label="My open offers"
              value={buyerOffers.filter((o) => ["open", "countered"].includes(o.status)).length}
              hint={`${buyerOffers.filter((o) => o.status === "countered").length} counteroffers to review`}
              icon={Handshake}
            />
            <StatCard
              label="Total purchased"
              value={fmtMoney(purchasedValue)}
              hint={`${completedTrades.filter((t) => t.buyer_id === user?.id).length} completed trades`}
              icon={Wallet}
            />
          </>
        )}
        {role === "transporter" && (
          <>
            <StatCard
              label="Available requests"
              value={transport.filter((t) => t.status === "open").length}
              hint="Open tobacco transport jobs"
              icon={Truck}
            />
            <StatCard
              label="My assignments"
              value={transport.filter((t) => t.transporter_id === user?.id && ["assigned", "collected"].includes(t.status)).length}
              hint="Collections and deliveries in progress"
              icon={ClipboardList}
            />
          </>
        )}
        {role === "inspector" && (
          <>
            <StatCard
              label="Assigned inspections"
              value={inspections.filter((i) => ["assigned", "scheduled"].includes(i.status)).length}
              icon={ClipboardList}
            />
            <StatCard
              label="Completed"
              value={inspections.filter((i) => i.status === "completed").length}
              icon={FileCheck2}
            />
          </>
        )}
        <StatCard
          label="Trades in progress"
          value={openTrades.length}
          hint={`${completedTrades.length} completed`}
          icon={Truck}
        />
      </div>

      {/* Compliance alerts */}
      {expiring.length > 0 && (
        <div className="rounded-2xl border border-amber-500/25 bg-amber-500/[0.06] p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-amber-400">
            <AlertTriangle className="h-4 w-4" /> Documents expiring within 30 days
          </div>
          <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
            {expiring.map((d) => (
              <li key={d.id}>
                {d.file_name} — expires {new Date(d.expiry_date!).toLocaleDateString()}
              </li>
            ))}
          </ul>
          <Link to="/dashboard/tobacco/verification" className={ghostBtnSm + " mt-3"}>
            Review documents
          </Link>
        </div>
      )}

      {/* Primary actions */}
      <div>
        <h2 className="mb-3 font-display text-lg text-foreground">Next steps</h2>
        <div className="flex flex-wrap gap-2">
          {!verified && (
            <Link to="/dashboard/tobacco/verification" className={primaryBtnSm}>
              <FileCheck2 className="h-3.5 w-3.5" /> Complete verification
            </Link>
          )}
          {canSell(role) && verified && (
            <Link to="/dashboard/tobacco/create-listing" className={primaryBtnSm}>
              <PackagePlus className="h-3.5 w-3.5" /> Create tobacco listing
            </Link>
          )}
          {canBuy(role) && (
            <Link to="/tobacco" className={verified && !canSell(role) ? primaryBtnSm : ghostBtnSm}>
              <Store className="h-3.5 w-3.5" /> Browse tobacco
            </Link>
          )}
          {(canSell(role) || canBuy(role)) && (
            <Link to="/dashboard/tobacco/offers" className={ghostBtnSm}>
              <Handshake className="h-3.5 w-3.5" /> Review offers
            </Link>
          )}
          <Link to="/dashboard/tobacco/trades" className={ghostBtnSm}>
            <Truck className="h-3.5 w-3.5" /> View trades
          </Link>
        </div>
      </div>

      {/* Empty-state onboarding hint */}
      {canSell(role) && listings.length === 0 && (
        <EmptyState
          icon={Leaf}
          title="No tobacco listings yet"
          text={
            verified
              ? "Create your first listing — it will go to admin review before appearing on the marketplace."
              : "Complete verification first, then create listings. You can prepare a draft in the meantime."
          }
          action={
            <Link to="/dashboard/tobacco/create-listing" className={primaryBtnSm}>
              <PackagePlus className="h-3.5 w-3.5" /> {verified ? "Create listing" : "Prepare a draft"}
            </Link>
          }
        />
      )}
    </div>
  );
}
