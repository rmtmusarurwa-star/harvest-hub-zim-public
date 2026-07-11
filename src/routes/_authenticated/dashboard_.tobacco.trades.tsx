/**
 * /dashboard/tobacco/trades — conditional trade workflow, inspections,
 * logistics and payments in one place.
 *  - Buyers/sellers: advance their trades step-by-step with full history
 *  - Transporters: see open tobacco transport requests, quote, deliver
 *  - Inspectors: see assigned inspections and submit results
 * Status transitions are recorded in tobacco_trade_status_history by a
 * DB trigger; parties can only move along the allowed forward path.
 */
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ClipboardCheck,
  Loader2,
  Truck,
  Wallet,
} from "lucide-react";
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
  TRADE_FLOW,
  TRADE_STATUS_LABEL,
  logTobaccoAudit,
  tdb,
  useTobaccoProfile,
  type TobaccoListing,
  type TobaccoTrade,
  type TobaccoTradeStatus,
} from "@/lib/tobacco";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/dashboard_/tobacco/trades")({
  component: () => (
    <TobaccoShell>
      <TradesPage />
    </TobaccoShell>
  ),
});

type TradeRow = TobaccoTrade & { tobacco_listings: TobaccoListing | null };
type HistoryRow = {
  id: string;
  previous_status: TobaccoTradeStatus | null;
  new_status: TobaccoTradeStatus;
  notes: string;
  created_at: string;
};
type TransportRow = {
  id: string;
  trade_id: string | null;
  requested_by: string;
  transporter_id: string | null;
  pickup_location: string;
  delivery_location: string;
  bale_count: number;
  estimated_weight_kg: number;
  status: string;
  quote_amount: number | null;
  currency: string;
};
type InspectionRow = {
  id: string;
  trade_id: string | null;
  listing_id: string | null;
  inspector_id: string | null;
  status: string;
  scheduled_at: string | null;
  grade: string;
  moisture_pct: number | null;
  confirmed_weight_kg: number | null;
  notes: string;
};
type PaymentRow = {
  id: string;
  trade_id: string;
  amount: number;
  currency: string;
  method: string;
  reference: string;
  status: string;
};

const TRADE_TONE = (s: TobaccoTradeStatus): "neutral" | "progress" | "good" | "bad" =>
  s === "completed" ? "good" : ["disputed", "frozen", "cancelled"].includes(s) ? "bad" : "progress";

function TradesPage() {
  const { user } = useAuth();
  const { data: profile } = useTobaccoProfile();

  const { data: trades = [], isLoading } = useQuery({
    queryKey: ["tobacco-trades-page", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await tdb
        .from("tobacco_trades")
        .select("*, tobacco_listings(*)")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as TradeRow[];
    },
  });

  if (!profile) return null;

  return (
    <div className="space-y-8">
      {profile.tobacco_role === "transporter" && <TransporterBoard />}
      {profile.tobacco_role === "inspector" && <InspectorBoard />}

      {profile.tobacco_role !== "transporter" && profile.tobacco_role !== "inspector" && (
        <div>
          {isLoading ? (
            <Loader2 className="mx-auto h-5 w-5 animate-spin text-secondary" />
          ) : trades.length === 0 ? (
            <EmptyState
              icon={Truck}
              title="No trades yet"
              text="When an offer is accepted, a conditional trade is created here and moves through inspection, transport, delivery and payment before completion."
            />
          ) : (
            <div className="space-y-3">
              {trades.map((t) => (
                <TradeCard key={t.id} trade={t} />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ---------------- trade card ----------------
function TradeCard({ trade }: { trade: TradeRow }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const isSeller = trade.seller_id === user?.id;

  const { data: history = [] } = useQuery({
    queryKey: ["tobacco-trade-history", trade.id],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await tdb
        .from("tobacco_trade_status_history")
        .select("*")
        .eq("trade_id", trade.id)
        .order("created_at");
      if (error) throw error;
      return (data ?? []) as HistoryRow[];
    },
  });

  const { data: payments = [] } = useQuery({
    queryKey: ["tobacco-trade-payments", trade.id],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await tdb.from("tobacco_payments").select("*").eq("trade_id", trade.id);
      if (error) throw error;
      return (data ?? []) as PaymentRow[];
    },
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["tobacco-trades-page"] });
    qc.invalidateQueries({ queryKey: ["tobacco-trade-history", trade.id] });
    qc.invalidateQueries({ queryKey: ["tobacco-trade-payments", trade.id] });
  };

  const advance = useMutation({
    mutationFn: async (payload: Partial<TobaccoTrade> & { status: TobaccoTradeStatus }) => {
      const { error } = await tdb.from("tobacco_trades").update(payload).eq("id", trade.id);
      if (error) throw error;
      await logTobaccoAudit(user!.id, `trade_${payload.status}`, "tobacco_trade", trade.id);
    },
    onSuccess: invalidate,
    onError: (e: Error) => setErr(e.message),
  });

  const idx = TRADE_FLOW.indexOf(trade.status);
  const agreedValue = trade.final_value ?? trade.agreed_price_per_kg * trade.agreed_weight_kg;

  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.03]">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-3 p-4 text-left"
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate text-sm font-semibold text-foreground">
              {trade.tobacco_listings?.title ?? "Tobacco trade"}
            </span>
            <ToneBadge tone={TRADE_TONE(trade.status)}>{TRADE_STATUS_LABEL[trade.status]}</ToneBadge>
            <ToneBadge tone="neutral">{isSeller ? "Selling" : "Buying"}</ToneBadge>
          </div>
          <div className="mt-1 text-xs text-muted-foreground">
            {fmtMoney(trade.agreed_price_per_kg, trade.currency)}/kg · {fmtKg(trade.agreed_weight_kg)} ·
            value {fmtMoney(agreedValue, trade.currency)}
            {trade.final_weight_kg != null && ` · confirmed ${fmtKg(trade.final_weight_kg)}`}
          </div>
        </div>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition", open && "rotate-180")} />
      </button>

      {open && (
        <div className="space-y-4 border-t border-white/5 p-4">
          {/* Progress */}
          {idx >= 0 && (
            <ol className="flex flex-wrap gap-1.5">
              {TRADE_FLOW.map((s, i) => (
                <li
                  key={s}
                  className={cn(
                    "rounded-full border px-2 py-0.5 text-[9px] uppercase tracking-wide",
                    i < idx && "border-emerald-500/25 bg-emerald-500/10 text-emerald-400",
                    i === idx && "border-secondary/40 bg-secondary/15 text-secondary",
                    i > idx && "border-white/8 text-muted-foreground/50",
                  )}
                >
                  {TRADE_STATUS_LABEL[s]}
                </li>
              ))}
            </ol>
          )}

          <TradeActions trade={trade} isSeller={isSeller} advance={advance} payments={payments} onError={setErr} onDone={invalidate} />

          <TradeLogistics trade={trade} isSeller={isSeller} />

          {/* Payments */}
          {payments.length > 0 && (
            <div>
              <div className="mb-1 text-xs font-semibold text-foreground">Payments</div>
              <ul className="space-y-1 text-xs text-muted-foreground">
                {payments.map((p) => (
                  <li key={p.id}>
                    {fmtMoney(p.amount, p.currency)} · {p.method || "method n/a"}
                    {p.reference && ` · ref ${p.reference}`} · {p.status}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* History */}
          <div>
            <div className="mb-1 text-xs font-semibold text-foreground">History</div>
            <ul className="space-y-1 text-[11px] text-muted-foreground">
              {history.map((h) => (
                <li key={h.id}>
                  {new Date(h.created_at).toLocaleString()} —{" "}
                  {h.previous_status ? `${TRADE_STATUS_LABEL[h.previous_status]} → ` : ""}
                  {TRADE_STATUS_LABEL[h.new_status]}
                  {h.notes && ` · ${h.notes}`}
                </li>
              ))}
            </ul>
          </div>

          {err && <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">{err}</p>}
        </div>
      )}
    </div>
  );
}

// ---------------- role-aware next actions ----------------
function TradeActions({
  trade,
  isSeller,
  advance,
  payments,
  onError,
  onDone,
}: {
  trade: TradeRow;
  isSeller: boolean;
  advance: ReturnType<typeof useMutation<unknown, Error, Partial<TobaccoTrade> & { status: TobaccoTradeStatus }>>;
  payments: PaymentRow[];
  onError: (m: string) => void;
  onDone: () => void;
}) {
  const { user } = useAuth();
  const [finalWeight, setFinalWeight] = useState("");
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState("");
  const [payRef, setPayRef] = useState("");
  const busy = advance.isPending;
  const s = trade.status;

  const recordPayment = useMutation({
    mutationFn: async () => {
      const amount = Number(payAmount);
      if (!amount || amount <= 0) throw new Error("Enter the payment amount.");
      const { error } = await tdb.from("tobacco_payments").insert({
        trade_id: trade.id,
        amount,
        currency: trade.currency,
        method: payMethod.trim(),
        reference: payRef.trim(),
        status: "recorded",
        recorded_by: user!.id,
      });
      if (error) throw error;
      await advance.mutateAsync({ status: "payment_recorded" });
    },
    onSuccess: onDone,
    onError: (e: Error) => onError(e.message),
  });

  if (["completed", "cancelled", "frozen"].includes(s)) return null;

  return (
    <div className="flex flex-wrap items-end gap-2">
      {s === "conditional" && (
        <button type="button" className={primaryBtnSm} disabled={busy}
          onClick={() => advance.mutate({ status: "compliance_review" })}>
          <Check className="h-3.5 w-3.5" /> Start compliance review
        </button>
      )}
      {["conditional", "compliance_review"].includes(s) && (
        <button type="button" className={ghostBtnSm} disabled={busy}
          onClick={() => advance.mutate({ status: "inspection_scheduled" })}>
          <ClipboardCheck className="h-3.5 w-3.5" /> Schedule inspection
        </button>
      )}
      {s === "inspection_scheduled" && (
        <div className="flex items-end gap-2">
          <label className="text-[10px] text-muted-foreground">
            Confirmed weight (kg)
            <input type="number" min="0" className={cn(inputSm, "w-40")} value={finalWeight}
              onChange={(e) => setFinalWeight(e.target.value)} />
          </label>
          <button type="button" className={primaryBtnSm} disabled={busy}
            onClick={() => {
              const w = Number(finalWeight) || trade.agreed_weight_kg;
              advance.mutate({
                status: "inspection_complete",
                final_weight_kg: w,
                final_value: w * trade.agreed_price_per_kg,
              });
            }}>
            Confirm grade & weight
          </button>
        </div>
      )}
      {s === "inspection_complete" && (
        <button type="button" className={primaryBtnSm} disabled={busy}
          onClick={() => advance.mutate({ status: "transport_arranged" })}>
          <Truck className="h-3.5 w-3.5" /> Transport arranged
        </button>
      )}
      {s === "transport_arranged" && isSeller && (
        <button type="button" className={primaryBtnSm} disabled={busy}
          onClick={() => advance.mutate({ status: "collected" })}>
          Tobacco collected
        </button>
      )}
      {s === "collected" && (
        <button type="button" className={primaryBtnSm} disabled={busy}
          onClick={() => advance.mutate({ status: "delivered" })}>
          Delivered
        </button>
      )}
      {s === "delivered" && (
        <button type="button" className={primaryBtnSm} disabled={busy}
          onClick={() => advance.mutate({ status: "quantity_confirmed" })}>
          Confirm final quantity & value
        </button>
      )}
      {s === "quantity_confirmed" && !isSeller && (
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-[10px] text-muted-foreground">
            Amount
            <input type="number" min="0" step="0.01" className={cn(inputSm, "w-32")}
              value={payAmount} onChange={(e) => setPayAmount(e.target.value)} />
          </label>
          <label className="text-[10px] text-muted-foreground">
            Method
            <input className={cn(inputSm, "w-32")} placeholder="e.g. bank transfer"
              value={payMethod} onChange={(e) => setPayMethod(e.target.value)} />
          </label>
          <label className="text-[10px] text-muted-foreground">
            Reference
            <input className={cn(inputSm, "w-32")} value={payRef} onChange={(e) => setPayRef(e.target.value)} />
          </label>
          <button type="button" className={primaryBtnSm} disabled={recordPayment.isPending}
            onClick={() => recordPayment.mutate()}>
            <Wallet className="h-3.5 w-3.5" /> Record payment
          </button>
        </div>
      )}
      {s === "payment_recorded" && isSeller && (
        <button type="button" className={primaryBtnSm} disabled={busy}
          onClick={() => advance.mutate({ status: "payment_confirmed", seller_confirmed_payment: true })}>
          <Check className="h-3.5 w-3.5" /> Confirm payment received
        </button>
      )}
      {s === "payment_confirmed" && (
        <button type="button" className={primaryBtnSm} disabled={busy}
          onClick={() => advance.mutate({ status: "completed" })}>
          <Check className="h-3.5 w-3.5" /> Complete trade
        </button>
      )}
      {payments.length === 0 && s !== "quantity_confirmed" && (
        <span className="text-[10px] text-muted-foreground/60">
          Steps update for both parties and are recorded in the audit history.
        </span>
      )}
      <button type="button" className={dangerBtnSm} disabled={busy}
        onClick={() => {
          if (window.confirm("Flag this trade as disputed? An administrator will review it.")) {
            advance.mutate({ status: "disputed" });
          }
        }}>
        <AlertTriangle className="h-3.5 w-3.5" /> Dispute
      </button>
    </div>
  );
}

// ---------------- logistics inside a trade ----------------
function TradeLogistics({ trade, isSeller }: { trade: TradeRow; isSeller: boolean }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [pickup, setPickup] = useState("");
  const [dropoff, setDropoff] = useState("");
  const [err, setErr] = useState<string | null>(null);

  const { data: requests = [] } = useQuery({
    queryKey: ["tobacco-trade-transport", trade.id],
    queryFn: async () => {
      const { data, error } = await tdb
        .from("tobacco_transport_requests")
        .select("*")
        .eq("trade_id", trade.id);
      if (error) throw error;
      return (data ?? []) as TransportRow[];
    },
  });

  const create = useMutation({
    mutationFn: async () => {
      if (!pickup.trim() || !dropoff.trim()) throw new Error("Enter pickup and delivery locations.");
      const { error } = await tdb.from("tobacco_transport_requests").insert({
        trade_id: trade.id,
        listing_id: trade.listing_id,
        requested_by: user!.id,
        pickup_location: pickup.trim(),
        delivery_location: dropoff.trim(),
        bale_count: trade.tobacco_listings?.bale_count ?? 0,
        estimated_weight_kg: trade.final_weight_kg ?? trade.agreed_weight_kg,
        currency: trade.currency,
      });
      if (error) throw error;
      await logTobaccoAudit(user!.id, "transport_requested", "tobacco_trade", trade.id);
    },
    onSuccess: () => {
      setErr(null);
      setPickup("");
      setDropoff("");
      qc.invalidateQueries({ queryKey: ["tobacco-trade-transport", trade.id] });
    },
    onError: (e: Error) => setErr(e.message),
  });

  return (
    <div>
      <div className="mb-1 text-xs font-semibold text-foreground">Logistics</div>
      {requests.length > 0 ? (
        <ul className="space-y-1 text-xs text-muted-foreground">
          {requests.map((r) => (
            <li key={r.id}>
              {r.pickup_location} → {r.delivery_location} · {r.status}
              {r.quote_amount != null && ` · quote ${fmtMoney(r.quote_amount, r.currency)}`}
            </li>
          ))}
        </ul>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <input className={cn(inputSm, "w-44")} placeholder={isSeller ? "Pickup (your farm area)" : "Pickup"}
            value={pickup} onChange={(e) => setPickup(e.target.value)} />
          <input className={cn(inputSm, "w-44")} placeholder="Delivery location"
            value={dropoff} onChange={(e) => setDropoff(e.target.value)} />
          <button type="button" className={ghostBtnSm} disabled={create.isPending} onClick={() => create.mutate()}>
            {create.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Truck className="h-3.5 w-3.5" />}
            Request transport
          </button>
        </div>
      )}
      {err && <p className="mt-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">{err}</p>}
    </div>
  );
}

// ---------------- transporter board ----------------
function TransporterBoard() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [quotes, setQuotes] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);

  const { data: requests = [], isLoading } = useQuery({
    queryKey: ["tobacco-transport-board", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await tdb
        .from("tobacco_transport_requests")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as TransportRow[];
    },
  });

  const act = useMutation({
    mutationFn: async ({ id, patch, action }: { id: string; patch: Record<string, unknown>; action: string }) => {
      const { error } = await tdb.from("tobacco_transport_requests").update(patch).eq("id", id);
      if (error) throw error;
      await logTobaccoAudit(user!.id, action, "tobacco_transport_request", id);
    },
    onSuccess: () => {
      setErr(null);
      qc.invalidateQueries({ queryKey: ["tobacco-transport-board"] });
    },
    onError: (e: Error) => setErr(e.message),
  });

  if (isLoading) return <Loader2 className="mx-auto h-5 w-5 animate-spin text-secondary" />;

  const open = requests.filter((r) => r.status === "open");
  const mine = requests.filter((r) => r.transporter_id === user?.id);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="mb-2 font-display text-lg text-foreground">Available tobacco transport requests</h2>
        {open.length === 0 ? (
          <EmptyState icon={Truck} title="No open requests" text="New tobacco collection and delivery jobs will appear here." />
        ) : (
          <div className="space-y-2">
            {open.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                <div className="text-xs text-muted-foreground">
                  <span className="text-sm font-medium text-foreground">{r.pickup_location} → {r.delivery_location}</span>
                  <div className="mt-0.5">{r.bale_count} bales · {fmtKg(r.estimated_weight_kg)}</div>
                </div>
                <div className="flex items-center gap-2">
                  <input type="number" min="0" step="0.01" className={cn(inputSm, "w-28")} placeholder="Quote $"
                    value={quotes[r.id] ?? ""} onChange={(e) => setQuotes((q) => ({ ...q, [r.id]: e.target.value }))} />
                  <button type="button" className={primaryBtnSm} disabled={act.isPending}
                    onClick={() => {
                      const amount = Number(quotes[r.id]);
                      if (!amount) { setErr("Enter a quote amount first."); return; }
                      act.mutate({
                        id: r.id,
                        patch: { transporter_id: user!.id, quote_amount: amount, status: "assigned" },
                        action: "transport_quoted",
                      });
                    }}>
                    Quote & accept
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div>
        <h2 className="mb-2 font-display text-lg text-foreground">My assignments</h2>
        {mine.length === 0 ? (
          <p className="text-xs text-muted-foreground">No assigned jobs yet.</p>
        ) : (
          <div className="space-y-2">
            {mine.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                <div className="text-xs text-muted-foreground">
                  <span className="text-sm font-medium text-foreground">{r.pickup_location} → {r.delivery_location}</span>
                  <div className="mt-0.5">
                    {r.bale_count} bales · {fmtKg(r.estimated_weight_kg)} · {r.status}
                    {r.quote_amount != null && ` · ${fmtMoney(r.quote_amount, r.currency)}`}
                  </div>
                </div>
                <div className="flex gap-2">
                  {r.status === "assigned" && (
                    <button type="button" className={primaryBtnSm} disabled={act.isPending}
                      onClick={() => act.mutate({ id: r.id, patch: { status: "collected" }, action: "transport_collected" })}>
                      Mark collected
                    </button>
                  )}
                  {r.status === "collected" && (
                    <button type="button" className={primaryBtnSm} disabled={act.isPending}
                      onClick={() => act.mutate({ id: r.id, patch: { status: "delivered" }, action: "transport_delivered" })}>
                      Mark delivered
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      {err && <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">{err}</p>}
    </div>
  );
}

// ---------------- inspector board ----------------
function InspectorBoard() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [forms, setForms] = useState<Record<string, { grade: string; moisture: string; weight: string; notes: string }>>({});
  const [err, setErr] = useState<string | null>(null);

  const { data: inspections = [], isLoading } = useQuery({
    queryKey: ["tobacco-inspector-board", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await tdb
        .from("tobacco_inspections")
        .select("*")
        .eq("inspector_id", user!.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as InspectionRow[];
    },
  });

  const complete = useMutation({
    mutationFn: async (i: InspectionRow) => {
      const f = forms[i.id] ?? { grade: "", moisture: "", weight: "", notes: "" };
      if (!f.grade.trim()) throw new Error("Record a grade assessment.");
      const { error } = await tdb
        .from("tobacco_inspections")
        .update({
          status: "completed",
          grade: f.grade.trim(),
          moisture_pct: Number(f.moisture) || null,
          confirmed_weight_kg: Number(f.weight) || null,
          notes: f.notes.trim(),
          completed_at: new Date().toISOString(),
        })
        .eq("id", i.id);
      if (error) throw error;
      await logTobaccoAudit(user!.id, "inspection_completed", "tobacco_inspection", i.id);
    },
    onSuccess: () => {
      setErr(null);
      qc.invalidateQueries({ queryKey: ["tobacco-inspector-board"] });
    },
    onError: (e: Error) => setErr(e.message),
  });

  if (isLoading) return <Loader2 className="mx-auto h-5 w-5 animate-spin text-secondary" />;

  const pending = inspections.filter((i) => i.status !== "completed" && i.status !== "cancelled");
  const doneList = inspections.filter((i) => i.status === "completed");

  return (
    <div className="space-y-5">
      <h2 className="font-display text-lg text-foreground">Assigned inspections</h2>
      {pending.length === 0 ? (
        <EmptyState icon={ClipboardCheck} title="No pending inspections" text="Inspections assigned to you by an administrator will appear here." />
      ) : (
        pending.map((i) => {
          const f = forms[i.id] ?? { grade: "", moisture: "", weight: "", notes: "" };
          const setF = (k: keyof typeof f, v: string) => setForms((all) => ({ ...all, [i.id]: { ...f, [k]: v } }));
          return (
            <div key={i.id} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
              <div className="text-xs text-muted-foreground">
                Inspection {i.id.slice(0, 8)} · status {i.status}
                {i.scheduled_at && ` · scheduled ${new Date(i.scheduled_at).toLocaleString()}`}
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-4">
                <input className={inputSm} placeholder="Grade" value={f.grade} onChange={(e) => setF("grade", e.target.value)} />
                <input type="number" step="0.1" className={inputSm} placeholder="Moisture %" value={f.moisture} onChange={(e) => setF("moisture", e.target.value)} />
                <input type="number" className={inputSm} placeholder="Weight (kg)" value={f.weight} onChange={(e) => setF("weight", e.target.value)} />
                <input className={inputSm} placeholder="Notes" value={f.notes} onChange={(e) => setF("notes", e.target.value)} />
              </div>
              <button type="button" className={cn(primaryBtnSm, "mt-3")} disabled={complete.isPending}
                onClick={() => complete.mutate(i)}>
                <Check className="h-3.5 w-3.5" /> Submit inspection report
              </button>
            </div>
          );
        })
      )}
      {doneList.length > 0 && (
        <div>
          <h3 className="mb-1 text-sm font-semibold text-foreground">Completed</h3>
          <ul className="space-y-1 text-xs text-muted-foreground">
            {doneList.map((i) => (
              <li key={i.id}>
                {i.id.slice(0, 8)} · grade {i.grade || "—"} · {i.moisture_pct != null ? `${i.moisture_pct}% moisture` : "moisture —"} ·{" "}
                {i.confirmed_weight_kg != null ? fmtKg(i.confirmed_weight_kg) : "weight —"}
              </li>
            ))}
          </ul>
        </div>
      )}
      {err && <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">{err}</p>}
    </div>
  );
}
