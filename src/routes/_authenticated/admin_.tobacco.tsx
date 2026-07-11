/**
 * /admin/tobacco — Tobacco Control Centre.
 * Tabs: Verifications · Listings · Trades & disputes · Requirements · Audit log.
 * UI gate uses the same useIsAdmin() as /admin; real enforcement is the
 * is_admin() RLS on every tobacco_* table, so a non-admin who reaches this
 * page simply sees no data and all writes fail.
 */
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Ban,
  Check,
  Download,
  Eye,
  FileCheck2,
  History,
  Loader2,
  Scale,
  Settings2,
  Shield,
  X,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { useIsAdmin } from "@/lib/use-is-admin";
import {
  EmptyState,
  ToneBadge,
  dangerBtnSm,
  fmtKg,
  fmtMoney,
  ghostBtnSm,
  inputSm,
  primaryBtnSm,
} from "@/components/tobacco/TobaccoShell";
import {
  LISTING_STATUS_LABEL,
  TOBACCO_ROLE_LABEL,
  TRADE_STATUS_LABEL,
  VERIFICATION_LABEL,
  VERIFICATION_TONE,
  logTobaccoAudit,
  signedDocumentUrl,
  tdb,
  type TobaccoDocument,
  type TobaccoListing,
  type TobaccoProfile,
  type TobaccoTrade,
  type TobaccoVerificationStatus,
} from "@/lib/tobacco";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/admin_/tobacco")({
  component: AdminTobacco,
});

const TABS = [
  { id: "verifications", label: "Verifications", icon: FileCheck2 },
  { id: "listings", label: "Listings", icon: Scale },
  { id: "trades", label: "Trades & disputes", icon: Shield },
  { id: "requirements", label: "Requirements", icon: Settings2 },
  { id: "audit", label: "Audit log", icon: History },
] as const;
type TabId = (typeof TABS)[number]["id"];

function AdminTobacco() {
  const { isAdmin, loading } = useIsAdmin();
  const navigate = useNavigate();
  const [tab, setTab] = useState<TabId>("verifications");

  useEffect(() => {
    if (!loading && !isAdmin) navigate({ to: "/dashboard" });
  }, [loading, isAdmin, navigate]);

  if (loading) return <Loader2 className="mx-auto mt-16 h-5 w-5 animate-spin text-secondary" />;
  if (!isAdmin) return null;

  return (
    <div>
      <div className="mb-5">
        <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.2em] text-secondary/80">
          <Shield className="h-3.5 w-3.5" /> Admin
        </div>
        <h1 className="mt-1 font-display text-2xl text-foreground sm:text-3xl">Tobacco Control Centre</h1>
      </div>

      <nav className="mb-6 flex gap-1.5 overflow-x-auto rounded-2xl border border-white/10 bg-white/[0.03] p-1.5">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={cn(
              "inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium transition",
              tab === id ? "bg-secondary/15 text-secondary" : "text-muted-foreground hover:bg-white/[0.05] hover:text-foreground",
            )}
          >
            <Icon className="h-3.5 w-3.5" /> {label}
          </button>
        ))}
      </nav>

      {tab === "verifications" && <VerificationsTab />}
      {tab === "listings" && <ListingsTab />}
      {tab === "trades" && <TradesTab />}
      {tab === "requirements" && <RequirementsTab />}
      {tab === "audit" && <AuditTab />}
    </div>
  );
}

// ================= Verifications =================
function VerificationsTab() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [err, setErr] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  const { data: profiles = [], isLoading } = useQuery({
    queryKey: ["admin-tobacco-profiles"],
    queryFn: async () => {
      const { data, error } = await tdb
        .from("tobacco_profiles")
        .select("*")
        .order("updated_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as TobaccoProfile[];
    },
  });

  const { data: documents = [] } = useQuery({
    queryKey: ["admin-tobacco-documents"],
    queryFn: async () => {
      const { data, error } = await tdb
        .from("tobacco_documents")
        .select("*")
        .is("deleted_at", null)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as TobaccoDocument[];
    },
  });

  const setProfileStatus = useMutation({
    mutationFn: async ({ p, status }: { p: TobaccoProfile; status: TobaccoVerificationStatus }) => {
      const patch: Record<string, unknown> = { verification_status: status };
      if (status === "suspended") patch.suspension_reason = notes[p.user_id] ?? "";
      const { error } = await tdb.from("tobacco_profiles").update(patch).eq("user_id", p.user_id);
      if (error) throw error;
      await tdb.from("notifications").insert({
        user_id: p.user_id,
        type: "tobacco",
        message:
          status === "verified"
            ? "Your Tobacco Trader account has been verified — marketplace actions are unlocked."
            : `Tobacco verification status: ${VERIFICATION_LABEL[status]}`,
        link: "/dashboard/tobacco/verification",
      });
      await logTobaccoAudit(user!.id, `verification_${status}`, "tobacco_profile", p.id, {
        subject_user: p.user_id,
        notes: notes[p.user_id] ?? "",
      });
    },
    onSuccess: () => {
      setErr(null);
      qc.invalidateQueries({ queryKey: ["admin-tobacco-profiles"] });
    },
    onError: (e: Error) => setErr(e.message),
  });

  const reviewDoc = useMutation({
    mutationFn: async ({ d, status, reason }: { d: TobaccoDocument; status: string; reason?: string }) => {
      const { error } = await tdb
        .from("tobacco_documents")
        .update({
          status,
          reviewer: user!.id,
          review_date: new Date().toISOString(),
          rejection_reason: reason ?? "",
        })
        .eq("id", d.id);
      if (error) throw error;
      await tdb.from("notifications").insert({
        user_id: d.user_id,
        type: "tobacco",
        message: status === "verified" ? `Document approved: ${d.doc_type}` : `Document ${status.replace("_", " ")}: ${d.doc_type}`,
        link: "/dashboard/tobacco/verification",
      });
      await logTobaccoAudit(user!.id, `document_${status}`, "tobacco_document", d.id, { reason: reason ?? "" });
    },
    onSuccess: () => {
      setErr(null);
      qc.invalidateQueries({ queryKey: ["admin-tobacco-documents"] });
    },
    onError: (e: Error) => setErr(e.message),
  });

  if (isLoading) return <Loader2 className="mx-auto h-5 w-5 animate-spin text-secondary" />;

  const queue = profiles.filter((p) => ["submitted", "under_review", "more_info_required"].includes(p.verification_status));
  const others = profiles.filter((p) => !queue.includes(p));

  return (
    <div className="space-y-6">
      {err && <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">{err}</p>}
      <div>
        <h2 className="mb-2 font-display text-lg text-foreground">Verification queue ({queue.length})</h2>
        {queue.length === 0 ? (
          <p className="text-xs text-muted-foreground">Nothing waiting for review.</p>
        ) : (
          queue.map((p) => (
            <ProfileReviewCard
              key={p.id}
              profile={p}
              documents={documents.filter((d) => d.user_id === p.user_id)}
              note={notes[p.user_id] ?? ""}
              setNote={(v) => setNotes((n) => ({ ...n, [p.user_id]: v }))}
              onSetStatus={(status) => setProfileStatus.mutate({ p, status })}
              onReviewDoc={(d, status, reason) => reviewDoc.mutate({ d, status, reason })}
              busy={setProfileStatus.isPending || reviewDoc.isPending}
            />
          ))
        )}
      </div>

      <div>
        <h2 className="mb-2 font-display text-lg text-foreground">All tobacco accounts ({profiles.length})</h2>
        <div className="space-y-2">
          {others.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3">
              <div className="text-xs text-muted-foreground">
                <span className="text-sm font-medium text-foreground">{p.legal_name || p.business_name || p.user_id.slice(0, 8)}</span>
                {" · "}{TOBACCO_ROLE_LABEL[p.tobacco_role]} · {p.province || "no province"} · profile {p.profile_completion}%
              </div>
              <div className="flex items-center gap-2">
                <ToneBadge tone={VERIFICATION_TONE[p.verification_status]}>{VERIFICATION_LABEL[p.verification_status]}</ToneBadge>
                {p.verification_status === "verified" ? (
                  <button type="button" className={dangerBtnSm} onClick={() => setProfileStatus.mutate({ p, status: "suspended" })}>
                    <Ban className="h-3.5 w-3.5" /> Suspend
                  </button>
                ) : p.verification_status === "suspended" ? (
                  <button type="button" className={ghostBtnSm} onClick={() => setProfileStatus.mutate({ p, status: "verified" })}>
                    Reinstate
                  </button>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function ProfileReviewCard({
  profile: p,
  documents,
  note,
  setNote,
  onSetStatus,
  onReviewDoc,
  busy,
}: {
  profile: TobaccoProfile;
  documents: TobaccoDocument[];
  note: string;
  setNote: (v: string) => void;
  onSetStatus: (s: TobaccoVerificationStatus) => void;
  onReviewDoc: (d: TobaccoDocument, status: string, reason?: string) => void;
  busy: boolean;
}) {
  const [viewing, setViewing] = useState<string | null>(null);
  return (
    <div className="mb-3 rounded-2xl border border-secondary/20 bg-secondary/[0.04] p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold text-foreground">{p.legal_name || p.business_name || "Unnamed"}</span>
        <ToneBadge tone={VERIFICATION_TONE[p.verification_status]}>{VERIFICATION_LABEL[p.verification_status]}</ToneBadge>
        <span className="text-xs text-muted-foreground">
          {TOBACCO_ROLE_LABEL[p.tobacco_role]} · {p.entity_type} · {p.province}{p.district ? `, ${p.district}` : ""} ·
          TIMB {p.timb_number || "—"} · {p.contracted ? `contracted (${p.contractor_name || "?"})` : "independent"}
        </span>
      </div>

      <div className="mt-3 space-y-1.5">
        {documents.length === 0 && <p className="text-xs text-muted-foreground">No documents uploaded.</p>}
        {documents.map((d) => (
          <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/[0.04] px-3 py-2">
            <div className="text-xs text-muted-foreground">
              <span className="font-medium text-foreground">{d.doc_type}</span> · {d.file_name} · v{d.version}
              {d.licence_number && ` · No. ${d.licence_number}`}
              {d.expiry_date && ` · expires ${new Date(d.expiry_date).toLocaleDateString()}`}
              {" · "}{d.status}
            </div>
            <div className="flex items-center gap-1.5">
              <button type="button" className={ghostBtnSm} disabled={viewing === d.id}
                onClick={async () => {
                  setViewing(d.id);
                  try {
                    window.open(await signedDocumentUrl(d.storage_path, 300), "_blank", "noopener,noreferrer");
                  } finally { setViewing(null); }
                }}>
                {viewing === d.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
              {["submitted", "uploaded", "under_review"].includes(d.status) && (
                <>
                  <button type="button" className={primaryBtnSm} disabled={busy} onClick={() => onReviewDoc(d, "verified")}>
                    <Check className="h-3.5 w-3.5" />
                  </button>
                  <button type="button" className={dangerBtnSm} disabled={busy}
                    onClick={() => {
                      const reason = window.prompt("Rejection reason (shown to the user):") ?? "";
                      if (reason) onReviewDoc(d, "rejected", reason);
                    }}>
                    <X className="h-3.5 w-3.5" />
                  </button>
                  <button type="button" className={ghostBtnSm} disabled={busy}
                    onClick={() => {
                      const reason = window.prompt("What needs to be resubmitted?") ?? "";
                      if (reason) onReviewDoc(d, "resubmission_required", reason);
                    }}>
                    Resubmit
                  </button>
                </>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input className={cn(inputSm, "max-w-xs")} placeholder="Note / reason (kept in audit)" value={note} onChange={(e) => setNote(e.target.value)} />
        <button type="button" className={primaryBtnSm} disabled={busy} onClick={() => onSetStatus("verified")}>
          <Check className="h-3.5 w-3.5" /> Verify account
        </button>
        <button type="button" className={ghostBtnSm} disabled={busy} onClick={() => onSetStatus("more_info_required")}>
          Request more info
        </button>
        <button type="button" className={dangerBtnSm} disabled={busy} onClick={() => onSetStatus("rejected")}>
          <X className="h-3.5 w-3.5" /> Reject
        </button>
      </div>
    </div>
  );
}

// ================= Listings =================
function ListingsTab() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [err, setErr] = useState<string | null>(null);

  const { data: listings = [], isLoading } = useQuery({
    queryKey: ["admin-tobacco-listings"],
    queryFn: async () => {
      const { data, error } = await tdb
        .from("tobacco_listings")
        .select("*")
        .is("deleted_at", null)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as TobaccoListing[];
    },
  });

  const act = useMutation({
    mutationFn: async ({ l, status, feedback }: { l: TobaccoListing; status: string; feedback?: string }) => {
      const { error } = await tdb
        .from("tobacco_listings")
        .update({ status, admin_feedback: feedback ?? "" })
        .eq("id", l.id);
      if (error) throw error;
      await tdb.from("notifications").insert({
        user_id: l.seller_id,
        type: "tobacco",
        message: `Listing "${l.title}" ${status === "active" ? "approved and live" : status}`,
        link: "/dashboard/tobacco/listings",
      });
      await logTobaccoAudit(user!.id, `admin_listing_${status}`, "tobacco_listing", l.id, { feedback: feedback ?? "" });
    },
    onSuccess: () => {
      setErr(null);
      qc.invalidateQueries({ queryKey: ["admin-tobacco-listings"] });
    },
    onError: (e: Error) => setErr(e.message),
  });

  if (isLoading) return <Loader2 className="mx-auto h-5 w-5 animate-spin text-secondary" />;
  const pending = listings.filter((l) => l.status === "pending_review");
  const rest = listings.filter((l) => l.status !== "pending_review");

  const Row = ({ l }: { l: TobaccoListing }) => (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3">
      <div className="text-xs text-muted-foreground">
        <span className="text-sm font-medium text-foreground">{l.title || "Untitled"}</span>
        {" · "}{l.bale_count} bales · {fmtKg(l.estimated_weight_kg)} · {fmtMoney(l.asking_price_per_kg, l.currency)}/kg · {l.province} · {LISTING_STATUS_LABEL[l.status]}
      </div>
      <div className="flex items-center gap-1.5">
        {l.status === "pending_review" && (
          <>
            <button type="button" className={primaryBtnSm} disabled={act.isPending}
              onClick={() => act.mutate({ l, status: "active" })}>
              <Check className="h-3.5 w-3.5" /> Approve & publish
            </button>
            <button type="button" className={dangerBtnSm} disabled={act.isPending}
              onClick={() => {
                const feedback = window.prompt("Rejection feedback for the seller:") ?? "";
                if (feedback) act.mutate({ l, status: "rejected", feedback });
              }}>
              <X className="h-3.5 w-3.5" /> Reject
            </button>
          </>
        )}
        {["active", "offer_received", "negotiation"].includes(l.status) && (
          <button type="button" className={dangerBtnSm} disabled={act.isPending}
            onClick={() => {
              const feedback = window.prompt("Suspension reason:") ?? "";
              if (feedback) act.mutate({ l, status: "suspended", feedback });
            }}>
            <Ban className="h-3.5 w-3.5" /> Suspend
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      {err && <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">{err}</p>}
      <div>
        <h2 className="mb-2 font-display text-lg text-foreground">Awaiting approval ({pending.length})</h2>
        {pending.length === 0 ? <p className="text-xs text-muted-foreground">No listings waiting.</p> : <div className="space-y-2">{pending.map((l) => <Row key={l.id} l={l} />)}</div>}
      </div>
      <div>
        <h2 className="mb-2 font-display text-lg text-foreground">All listings ({listings.length})</h2>
        <div className="space-y-2">{rest.map((l) => <Row key={l.id} l={l} />)}</div>
      </div>
    </div>
  );
}

// ================= Trades =================
function TradesTab() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [err, setErr] = useState<string | null>(null);

  const { data: trades = [], isLoading } = useQuery({
    queryKey: ["admin-tobacco-trades"],
    queryFn: async () => {
      const { data, error } = await tdb.from("tobacco_trades").select("*").order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as TobaccoTrade[];
    },
  });

  const act = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      const { error } = await tdb.from("tobacco_trades").update({ status }).eq("id", id);
      if (error) throw error;
      await logTobaccoAudit(user!.id, `admin_trade_${status}`, "tobacco_trade", id);
    },
    onSuccess: () => {
      setErr(null);
      qc.invalidateQueries({ queryKey: ["admin-tobacco-trades"] });
    },
    onError: (e: Error) => setErr(e.message),
  });

  function exportCsv() {
    const header = "id,listing_id,seller_id,buyer_id,status,agreed_price_per_kg,agreed_weight_kg,final_weight_kg,final_value,currency,created_at";
    const rows = trades.map((t) =>
      [t.id, t.listing_id, t.seller_id, t.buyer_id, t.status, t.agreed_price_per_kg, t.agreed_weight_kg, t.final_weight_kg ?? "", t.final_value ?? "", t.currency, t.created_at].join(","),
    );
    const blob = new Blob([[header, ...rows].join("\n")], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `tobacco-trades-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  if (isLoading) return <Loader2 className="mx-auto h-5 w-5 animate-spin text-secondary" />;

  return (
    <div className="space-y-4">
      {err && <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">{err}</p>}
      <div className="flex items-center justify-between">
        <h2 className="font-display text-lg text-foreground">Trades ({trades.length})</h2>
        <button type="button" className={ghostBtnSm} onClick={exportCsv} disabled={trades.length === 0}>
          <Download className="h-3.5 w-3.5" /> Export CSV
        </button>
      </div>
      {trades.length === 0 ? (
        <EmptyState icon={Shield} title="No trades yet" text="Conditional trades appear here as offers are accepted." />
      ) : (
        <div className="space-y-2">
          {trades.map((t) => (
            <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3">
              <div className="text-xs text-muted-foreground">
                <span className="text-sm font-medium text-foreground">{t.id.slice(0, 8)}</span>
                {" · "}{TRADE_STATUS_LABEL[t.status]} · {fmtMoney(t.agreed_price_per_kg, t.currency)}/kg · {fmtKg(t.agreed_weight_kg)}
                {t.final_value != null && ` · final ${fmtMoney(t.final_value, t.currency)}`}
              </div>
              <div className="flex items-center gap-1.5">
                {t.status === "disputed" && (
                  <>
                    <button type="button" className={primaryBtnSm} disabled={act.isPending}
                      onClick={() => act.mutate({ id: t.id, status: "compliance_review" })}>
                      Resolve → review
                    </button>
                    <button type="button" className={dangerBtnSm} disabled={act.isPending}
                      onClick={() => act.mutate({ id: t.id, status: "cancelled" })}>
                      Cancel trade
                    </button>
                  </>
                )}
                {!["completed", "cancelled", "frozen", "disputed"].includes(t.status) && (
                  <button type="button" className={dangerBtnSm} disabled={act.isPending}
                    onClick={() => act.mutate({ id: t.id, status: "frozen" })}>
                    <Ban className="h-3.5 w-3.5" /> Freeze
                  </button>
                )}
                {t.status === "frozen" && (
                  <button type="button" className={ghostBtnSm} disabled={act.isPending}
                    onClick={() => act.mutate({ id: t.id, status: "compliance_review" })}>
                    Unfreeze
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ================= Requirements (no-code config) =================
function RequirementsTab() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [err, setErr] = useState<string | null>(null);

  const { data: reqs = [], isLoading } = useQuery({
    queryKey: ["admin-tobacco-requirements"],
    queryFn: async () => {
      const { data, error } = await tdb.from("tobacco_document_requirements").select("*").order("sort");
      if (error) throw error;
      return (data ?? []) as { id: string; doc_type: string; label: string; applies_to: string[]; required: boolean; active: boolean }[];
    },
  });

  const patch = useMutation({
    mutationFn: async ({ id, field, value }: { id: string; field: string; value: boolean }) => {
      const { error } = await tdb.from("tobacco_document_requirements").update({ [field]: value }).eq("id", id);
      if (error) throw error;
      await logTobaccoAudit(user!.id, "requirement_updated", "tobacco_document_requirement", id, { [field]: value });
    },
    onSuccess: () => {
      setErr(null);
      qc.invalidateQueries({ queryKey: ["admin-tobacco-requirements"] });
    },
    onError: (e: Error) => setErr(e.message),
  });

  if (isLoading) return <Loader2 className="mx-auto h-5 w-5 animate-spin text-secondary" />;

  return (
    <div className="space-y-2">
      {err && <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">{err}</p>}
      <p className="mb-2 text-xs text-muted-foreground">
        Toggle which documents each tobacco role must provide — no code changes needed.
      </p>
      {reqs.map((r) => (
        <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3">
          <div className="text-xs text-muted-foreground">
            <span className="text-sm font-medium text-foreground">{r.label}</span>
            <span className="ml-2">({r.applies_to.map((a) => TOBACCO_ROLE_LABEL[a as keyof typeof TOBACCO_ROLE_LABEL] ?? a).join(", ")})</span>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" disabled={patch.isPending}
              className={r.required ? primaryBtnSm : ghostBtnSm}
              onClick={() => patch.mutate({ id: r.id, field: "required", value: !r.required })}>
              {r.required ? "Required" : "Optional"}
            </button>
            <button type="button" disabled={patch.isPending}
              className={r.active ? ghostBtnSm : dangerBtnSm}
              onClick={() => patch.mutate({ id: r.id, field: "active", value: !r.active })}>
              {r.active ? "Active" : "Disabled"}
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

// ================= Audit =================
function AuditTab() {
  const { data: logs = [], isLoading } = useQuery({
    queryKey: ["admin-tobacco-audit"],
    queryFn: async () => {
      const { data, error } = await tdb
        .from("tobacco_audit_logs")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return (data ?? []) as { id: string; actor_id: string | null; action: string; subject_type: string; subject_id: string | null; detail: Record<string, unknown>; created_at: string }[];
    },
  });

  if (isLoading) return <Loader2 className="mx-auto h-5 w-5 animate-spin text-secondary" />;
  if (logs.length === 0) {
    return <EmptyState icon={History} title="No audit entries yet" text="Every tobacco action — uploads, reviews, approvals, trades — is recorded here immutably." />;
  }
  return (
    <div className="overflow-x-auto rounded-2xl border border-white/10">
      <table className="w-full text-left text-xs">
        <thead className="bg-white/[0.04] text-[10px] uppercase tracking-wide text-muted-foreground">
          <tr>
            <th className="px-3 py-2">When</th>
            <th className="px-3 py-2">Actor</th>
            <th className="px-3 py-2">Action</th>
            <th className="px-3 py-2">Subject</th>
            <th className="px-3 py-2">Detail</th>
          </tr>
        </thead>
        <tbody>
          {logs.map((l) => (
            <tr key={l.id} className="border-t border-white/5 text-muted-foreground">
              <td className="whitespace-nowrap px-3 py-2">{new Date(l.created_at).toLocaleString()}</td>
              <td className="px-3 py-2">{l.actor_id?.slice(0, 8) ?? "system"}</td>
              <td className="px-3 py-2 text-foreground">{l.action}</td>
              <td className="px-3 py-2">{l.subject_type} {l.subject_id?.slice(0, 8)}</td>
              <td className="max-w-[240px] truncate px-3 py-2">{JSON.stringify(l.detail)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
