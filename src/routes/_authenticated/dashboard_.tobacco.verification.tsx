/**
 * /dashboard/tobacco/verification — profile + Tobacco Verification Wallet.
 * Documents are uploaded to the private `tobacco-docs` bucket and viewed
 * through short-lived signed URLs. Review outcomes are admin-only (enforced
 * by SQL triggers + RLS, not just here).
 */
import { createFileRoute } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  FileUp,
  Loader2,
  RefreshCw,
  Send,
  XCircle,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import {
  EmptyState,
  TobaccoShell,
  ToneBadge,
  ghostBtnSm,
  inputSm,
  primaryBtnSm,
} from "@/components/tobacco/TobaccoShell";
import {
  VERIFICATION_LABEL,
  VERIFICATION_TONE,
  ZW_PROVINCES,
  computeProfileCompletion,
  logTobaccoAudit,
  sanitizeFileName,
  signedDocumentUrl,
  tdb,
  useTobaccoDocuments,
  useTobaccoProfile,
  useTobaccoRequirements,
  validateDocumentFile,
  type TobaccoDocument,
  type TobaccoDocumentRequirement,
  type TobaccoDocumentStatus,
} from "@/lib/tobacco";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/dashboard_/tobacco/verification")({
  component: () => (
    <TobaccoShell>
      <VerificationPage />
    </TobaccoShell>
  ),
});

const DOC_TONE: Record<TobaccoDocumentStatus, "neutral" | "progress" | "good" | "bad"> = {
  upload_required: "neutral",
  uploaded: "progress",
  submitted: "progress",
  under_review: "progress",
  verified: "good",
  rejected: "bad",
  expired: "bad",
  resubmission_required: "bad",
};

const DOC_LABEL: Record<TobaccoDocumentStatus, string> = {
  upload_required: "Upload required",
  uploaded: "Uploaded",
  submitted: "Submitted",
  under_review: "Under review",
  verified: "Verified",
  rejected: "Rejected",
  expired: "Expired",
  resubmission_required: "Resubmission required",
};

function VerificationPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const { data: profile } = useTobaccoProfile();
  const { data: requirements = [] } = useTobaccoRequirements(
    profile?.tobacco_role,
    profile?.country ?? "ZW",
  );
  const { data: documents = [] } = useTobaccoDocuments();
  const [err, setErr] = useState<string | null>(null);

  const latestByType = new Map<string, TobaccoDocument>();
  for (const d of documents) {
    const cur = latestByType.get(d.doc_type);
    if (!cur || d.version > cur.version) latestByType.set(d.doc_type, d);
  }

  const requiredReqs = requirements.filter((r) => r.required);
  const satisfied = requiredReqs.filter((r) => {
    const d = latestByType.get(r.doc_type);
    return d && !["rejected", "expired", "resubmission_required"].includes(d.status);
  });
  const progress = requiredReqs.length
    ? Math.round((satisfied.length / requiredReqs.length) * 100)
    : 0;
  const allRequiredUploaded = satisfied.length === requiredReqs.length && requiredReqs.length > 0;

  const submit = useMutation({
    mutationFn: async () => {
      const { error: e1 } = await tdb
        .from("tobacco_documents")
        .update({ status: "submitted" })
        .eq("user_id", user!.id)
        .eq("status", "uploaded");
      if (e1) throw e1;
      const { error: e2 } = await tdb
        .from("tobacco_profiles")
        .update({ verification_status: "submitted" })
        .eq("user_id", user!.id);
      if (e2) throw e2;
      await logTobaccoAudit(user!.id, "verification_submitted", "tobacco_profile", profile!.id);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tobacco-profile"] });
      qc.invalidateQueries({ queryKey: ["tobacco-documents"] });
    },
    onError: (e: Error) => setErr(e.message),
  });

  if (!profile) return null;
  const canSubmit =
    allRequiredUploaded &&
    ["not_started", "incomplete", "documents_required", "more_info_required", "rejected"].includes(
      profile.verification_status,
    );

  return (
    <div className="space-y-8">
      {/* Progress header */}
      <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="text-sm font-semibold text-foreground">Verification progress</div>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {satisfied.length} of {requiredReqs.length} required documents provided ·{" "}
              status: {VERIFICATION_LABEL[profile.verification_status]}
            </p>
          </div>
          <ToneBadge tone={VERIFICATION_TONE[profile.verification_status]}>
            {VERIFICATION_LABEL[profile.verification_status]}
          </ToneBadge>
        </div>
        <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/[0.06]">
          <div
            className="h-full rounded-full bg-secondary transition-all"
            style={{ width: `${progress}%` }}
          />
        </div>
        {canSubmit && (
          <button
            type="button"
            onClick={() => submit.mutate()}
            disabled={submit.isPending}
            className={cn(primaryBtnSm, "mt-4")}
          >
            {submit.isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Send className="h-3.5 w-3.5" />
            )}
            Submit for verification
          </button>
        )}
        {err && (
          <p className="mt-3 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
            {err}
          </p>
        )}
      </div>

      <ProfileSection />

      {/* Wallet */}
      <div>
        <h2 className="mb-1 font-display text-lg text-foreground">Verification wallet</h2>
        <p className="mb-4 text-xs leading-relaxed text-muted-foreground">
          Files are stored privately and only visible to you and Harvest Hub reviewers.
          Accepted formats: PDF, JPG, PNG, WebP (max 10 MB).
        </p>
        {requirements.length === 0 ? (
          <EmptyState
            icon={FileUp}
            title="No document requirements configured"
            text="An administrator has not yet configured requirements for your tobacco role."
          />
        ) : (
          <div className="space-y-3">
            {requirements.map((r) => (
              <DocumentRow key={r.id} requirement={r} document={latestByType.get(r.doc_type) ?? null} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ---------- profile ----------
function ProfileSection() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const { data: profile } = useTobaccoProfile();
  const [form, setForm] = useState<Record<string, string> | null>(null);
  const [saved, setSaved] = useState(false);

  const save = useMutation({
    mutationFn: async () => {
      if (!form) return;
      const update = {
        legal_name: form.legal_name,
        business_name: form.business_name,
        timb_number: form.timb_number,
        province: form.province,
        district: form.district,
        farm_location: form.farm_location,
        contractor_name: form.contractor_name,
      };
      const completion = computeProfileCompletion({ ...profile!, ...update });
      const { error } = await tdb
        .from("tobacco_profiles")
        .update({ ...update, profile_completion: completion })
        .eq("user_id", user!.id);
      if (error) throw error;
    },
    onSuccess: () => {
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
      qc.invalidateQueries({ queryKey: ["tobacco-profile"] });
    },
  });

  if (!profile) return null;
  const f = form ?? {
    legal_name: profile.legal_name,
    business_name: profile.business_name,
    timb_number: profile.timb_number,
    province: profile.province,
    district: profile.district,
    farm_location: profile.farm_location,
    contractor_name: profile.contractor_name,
  };
  const set = (k: string, v: string) => setForm({ ...f, [k]: v });

  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
      <h2 className="mb-4 font-display text-lg text-foreground">Tobacco profile</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Legal name">
          <input className={inputSm} value={f.legal_name} onChange={(e) => set("legal_name", e.target.value)} />
        </Field>
        <Field label="Business name">
          <input className={inputSm} value={f.business_name} onChange={(e) => set("business_name", e.target.value)} />
        </Field>
        <Field label="TIMB registration / licence no.">
          <input className={inputSm} value={f.timb_number} onChange={(e) => set("timb_number", e.target.value)} />
        </Field>
        <Field label="Province">
          <select className={inputSm} value={f.province} onChange={(e) => set("province", e.target.value)}>
            <option value="">Select province</option>
            {ZW_PROVINCES.map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
        </Field>
        <Field label="District">
          <input className={inputSm} value={f.district} onChange={(e) => set("district", e.target.value)} />
        </Field>
        <Field label="Farm / business location">
          <input className={inputSm} value={f.farm_location} onChange={(e) => set("farm_location", e.target.value)} />
        </Field>
        {profile.contracted && (
          <Field label="Contractor name">
            <input className={inputSm} value={f.contractor_name} onChange={(e) => set("contractor_name", e.target.value)} />
          </Field>
        )}
      </div>
      <div className="mt-4 flex items-center gap-3">
        <button
          type="button"
          className={primaryBtnSm}
          disabled={!form || save.isPending}
          onClick={() => save.mutate()}
        >
          {save.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Save profile"}
        </button>
        {saved && (
          <span className="inline-flex items-center gap-1 text-xs text-emerald-400">
            <CheckCircle2 className="h-3.5 w-3.5" /> Saved
          </span>
        )}
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-1.5 text-[11px] uppercase tracking-[0.14em] text-muted-foreground">{label}</div>
      {children}
    </div>
  );
}

// ---------- document row ----------
function DocumentRow({
  requirement,
  document,
}: {
  requirement: TobaccoDocumentRequirement;
  document: TobaccoDocument | null;
}) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [err, setErr] = useState<string | null>(null);
  const [viewing, setViewing] = useState(false);
  const [licence, setLicence] = useState("");
  const [issueDate, setIssueDate] = useState("");
  const [expiryDate, setExpiryDate] = useState("");

  const status: TobaccoDocumentStatus = document?.status ?? "upload_required";
  const needsAction = ["upload_required", "rejected", "expired", "resubmission_required"].includes(status);

  const upload = useMutation({
    mutationFn: async (file: File) => {
      const invalid = validateDocumentFile(file);
      if (invalid) throw new Error(invalid);
      const clean = sanitizeFileName(file.name);
      const path = `${user!.id}/${requirement.doc_type}/${Date.now()}_${clean}`;
      const { error: upErr } = await tdb.storage.from("tobacco-docs").upload(path, file, {
        contentType: file.type,
        upsert: false,
      });
      if (upErr) throw upErr;
      const { error } = await tdb.from("tobacco_documents").insert({
        user_id: user!.id,
        requirement_id: requirement.id,
        doc_type: requirement.doc_type,
        file_name: clean,
        storage_path: path,
        status: "uploaded",
        licence_number: licence.trim(),
        issue_date: issueDate || null,
        expiry_date: expiryDate || null,
        version: (document?.version ?? 0) + 1,
      });
      if (error) throw error;
      await logTobaccoAudit(user!.id, "document_uploaded", "tobacco_document", null, {
        doc_type: requirement.doc_type,
      });
    },
    onSuccess: () => {
      setErr(null);
      qc.invalidateQueries({ queryKey: ["tobacco-documents"] });
    },
    onError: (e: Error) => setErr(e.message),
  });

  async function view() {
    if (!document) return;
    setViewing(true);
    try {
      const url = await signedDocumentUrl(document.storage_path);
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setViewing(false);
    }
  }

  const expiringSoon =
    document?.expiry_date &&
    new Date(document.expiry_date).getTime() - Date.now() < 30 * 86400_000 &&
    status !== "expired";

  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium text-foreground">{requirement.label}</span>
            {requirement.required ? (
              <span className="rounded-full border border-white/10 bg-white/[0.05] px-2 py-0.5 text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
                Required
              </span>
            ) : (
              <span className="rounded-full border border-white/10 px-2 py-0.5 text-[9px] uppercase tracking-[0.12em] text-muted-foreground/60">
                If applicable
              </span>
            )}
            <ToneBadge tone={DOC_TONE[status]}>
              {status === "verified" && <CheckCircle2 className="h-3 w-3" />}
              {["under_review", "submitted", "uploaded"].includes(status) && <Clock className="h-3 w-3" />}
              {["rejected", "expired", "resubmission_required"].includes(status) && <XCircle className="h-3 w-3" />}
              {DOC_LABEL[status]}
            </ToneBadge>
            {expiringSoon && (
              <ToneBadge tone="bad">
                <AlertTriangle className="h-3 w-3" /> Expires {new Date(document!.expiry_date!).toLocaleDateString()}
              </ToneBadge>
            )}
          </div>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{requirement.description}</p>
          {document && (
            <p className="mt-1 text-[11px] text-muted-foreground/70">
              {document.file_name} · v{document.version} · uploaded{" "}
              {new Date(document.created_at).toLocaleDateString()}
              {document.licence_number && ` · No. ${document.licence_number}`}
            </p>
          )}
          {document?.rejection_reason && ["rejected", "resubmission_required"].includes(status) && (
            <p className="mt-2 rounded-xl border border-red-500/25 bg-red-500/[0.07] px-3 py-2 text-xs text-red-400">
              Reviewer feedback: {document.rejection_reason}
            </p>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {document && (
            <button type="button" onClick={view} disabled={viewing} className={ghostBtnSm}>
              {viewing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Eye className="h-3.5 w-3.5" />}
              View
            </button>
          )}
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={upload.isPending}
            className={needsAction ? primaryBtnSm : ghostBtnSm}
          >
            {upload.isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : needsAction && document ? (
              <RefreshCw className="h-3.5 w-3.5" />
            ) : (
              <FileUp className="h-3.5 w-3.5" />
            )}
            {document ? "Replace" : "Upload"}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".pdf,.jpg,.jpeg,.png,.webp"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) upload.mutate(file);
              e.target.value = "";
            }}
          />
        </div>
      </div>

      {/* Optional metadata for licence-style documents */}
      {needsAction && ["buyer_licence", "timb_grower_registration", "season_registration", "transporter_licence"].includes(requirement.doc_type) && (
        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          <input
            className={inputSm}
            placeholder="Licence / registration number"
            value={licence}
            onChange={(e) => setLicence(e.target.value)}
          />
          <label className="flex items-center gap-2 text-[10px] text-muted-foreground">
            Issued
            <input type="date" className={inputSm} value={issueDate} onChange={(e) => setIssueDate(e.target.value)} />
          </label>
          <label className="flex items-center gap-2 text-[10px] text-muted-foreground">
            Expires
            <input type="date" className={inputSm} value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} />
          </label>
        </div>
      )}

      {err && (
        <p className="mt-3 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">{err}</p>
      )}
    </div>
  );
}
