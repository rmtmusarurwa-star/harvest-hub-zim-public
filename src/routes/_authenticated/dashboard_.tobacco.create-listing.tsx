/**
 * /dashboard/tobacco/create-listing — sellers draft or submit tobacco listings.
 * Unverified sellers can only save drafts (DB triggers enforce this server-side).
 */
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ImagePlus, Loader2, Save, Send, X } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import {
  TobaccoShell,
  ghostBtnSm,
  inputSm,
  primaryBtnSm,
} from "@/components/tobacco/TobaccoShell";
import {
  CURRENT_SEASON,
  TOBACCO_TYPES,
  ZW_PROVINCES,
  canSell,
  isVerified,
  logTobaccoAudit,
  sanitizeFileName,
  tdb,
  useTobaccoProfile,
} from "@/lib/tobacco";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/dashboard_/tobacco/create-listing")({
  component: () => (
    <TobaccoShell>
      <CreateListing />
    </TobaccoShell>
  ),
});

type Photo = { file: File; preview: string; kind: "tobacco" | "bale" };

function CreateListing() {
  const { user } = useAuth();
  const { data: profile } = useTobaccoProfile();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [err, setErr] = useState<string | null>(null);
  const [photos, setPhotos] = useState<Photo[]>([]);

  const [f, setF] = useState({
    title: "",
    tobacco_type: "flue_cured",
    variety: "",
    crop_season: CURRENT_SEASON,
    province: "",
    district: "",
    general_location: "",
    contracted: false,
    contractor_name: "",
    bale_count: "",
    estimated_weight_kg: "",
    estimated_grade: "",
    moisture_info: "",
    curing_method: "",
    asking_price_per_kg: "",
    currency: "USD",
    negotiable: true,
    min_quantity_kg: "",
    available_from: "",
    collection_available: true,
    delivery_available: false,
    inspection_available: true,
    preferred_sale_location: "",
    description: "",
    traceability: "",
  });
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));

  const save = useMutation({
    mutationFn: async (submitForReview: boolean) => {
      if (!f.title.trim()) throw new Error("Give your listing a title.");
      if (!f.province) throw new Error("Select a province.");
      if (submitForReview) {
        if (!Number(f.bale_count) || !Number(f.estimated_weight_kg))
          throw new Error("Bale count and estimated weight are required to submit.");
        if (!Number(f.asking_price_per_kg)) throw new Error("Set an asking price per kg.");
      }
      const { data: listing, error } = await tdb
        .from("tobacco_listings")
        .insert({
          seller_id: user!.id,
          title: f.title.trim(),
          tobacco_type: f.tobacco_type,
          variety: f.variety.trim(),
          crop_season: f.crop_season,
          province: f.province,
          district: f.district.trim(),
          general_location: f.general_location.trim(),
          contracted: f.contracted,
          contractor_name: f.contracted ? f.contractor_name.trim() : "",
          bale_count: Number(f.bale_count) || 0,
          estimated_weight_kg: Number(f.estimated_weight_kg) || 0,
          estimated_grade: f.estimated_grade.trim(),
          moisture_info: f.moisture_info.trim(),
          curing_method: f.curing_method.trim(),
          asking_price_per_kg: Number(f.asking_price_per_kg) || 0,
          currency: f.currency,
          negotiable: f.negotiable,
          min_quantity_kg: Number(f.min_quantity_kg) || 0,
          available_from: f.available_from || null,
          collection_available: f.collection_available,
          delivery_available: f.delivery_available,
          inspection_available: f.inspection_available,
          preferred_sale_location: f.preferred_sale_location.trim(),
          description: f.description.trim(),
          traceability: f.traceability.trim(),
          country: profile?.country ?? "ZW",
          status: submitForReview ? "pending_review" : "draft",
        })
        .select("id, status")
        .single();
      if (error) throw error;

      // Photos: public bucket (marketing images only, never documents)
      for (let i = 0; i < photos.length; i++) {
        const p = photos[i];
        const path = `${user!.id}/${listing.id}/${Date.now()}_${i}_${sanitizeFileName(p.file.name)}`;
        const { error: upErr } = await tdb.storage
          .from("tobacco-listing-images")
          .upload(path, p.file, { contentType: p.file.type });
        if (upErr) throw upErr;
        await tdb.from("tobacco_listing_images").insert({
          listing_id: listing.id,
          storage_path: path,
          kind: p.kind,
          sort: i,
        });
      }
      await logTobaccoAudit(user!.id, submitForReview ? "listing_submitted" : "listing_drafted", "tobacco_listing", listing.id);
      return listing;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tobacco-my-listings"] });
      navigate({ to: "/dashboard/tobacco/listings" });
    },
    onError: (e: Error) => setErr(e.message),
  });

  if (!profile) return null;
  if (!canSell(profile.tobacco_role)) {
    return (
      <p className="rounded-2xl border border-white/10 bg-white/[0.03] p-6 text-sm text-muted-foreground">
        Your tobacco role ({profile.tobacco_role}) doesn't include selling. Contact support if this is wrong.
      </p>
    );
  }
  const verified = isVerified(profile.verification_status);

  return (
    <div className="max-w-3xl space-y-6">
      {!verified && (
        <p className="rounded-2xl border border-secondary/25 bg-secondary/[0.06] px-4 py-3 text-xs leading-relaxed text-muted-foreground">
          You're not verified yet, so you can prepare this listing as a <strong className="text-foreground">draft</strong>.
          Once verified, submit it for admin review to go live.
        </p>
      )}

      <Section title="Tobacco details">
        <Grid>
          <Field label="Listing title" full>
            <input className={inputSm} value={f.title} onChange={(e) => set("title", e.target.value)} placeholder="e.g. 42 bales flue-cured, Karoi" />
          </Field>
          <Field label="Tobacco type">
            <select className={inputSm} value={f.tobacco_type} onChange={(e) => set("tobacco_type", e.target.value)}>
              {TOBACCO_TYPES.map((t) => (
                <option key={t.value} value={t.value}>{t.label}</option>
              ))}
            </select>
          </Field>
          <Field label="Variety">
            <input className={inputSm} value={f.variety} onChange={(e) => set("variety", e.target.value)} placeholder="e.g. KRK26" />
          </Field>
          <Field label="Crop season">
            <input className={inputSm} value={f.crop_season} onChange={(e) => set("crop_season", e.target.value)} />
          </Field>
          <Field label="Estimated grade">
            <input className={inputSm} value={f.estimated_grade} onChange={(e) => set("estimated_grade", e.target.value)} placeholder="e.g. L2, X3F" />
          </Field>
          <Field label="Number of bales">
            <input type="number" min="0" className={inputSm} value={f.bale_count} onChange={(e) => set("bale_count", e.target.value)} />
          </Field>
          <Field label="Estimated weight (kg)">
            <input type="number" min="0" className={inputSm} value={f.estimated_weight_kg} onChange={(e) => set("estimated_weight_kg", e.target.value)} />
          </Field>
          <Field label="Moisture information">
            <input className={inputSm} value={f.moisture_info} onChange={(e) => set("moisture_info", e.target.value)} placeholder="e.g. 12–13%" />
          </Field>
          <Field label="Curing method">
            <input className={inputSm} value={f.curing_method} onChange={(e) => set("curing_method", e.target.value)} placeholder="e.g. rocket barn" />
          </Field>
        </Grid>
      </Section>

      <Section title="Location & contract">
        <Grid>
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
          <Field label="General farm area (public)">
            <input className={inputSm} value={f.general_location} onChange={(e) => set("general_location", e.target.value)} placeholder="Shown on the marketplace — keep it general" />
          </Field>
          <Field label="Preferred sale / delivery point">
            <input className={inputSm} value={f.preferred_sale_location} onChange={(e) => set("preferred_sale_location", e.target.value)} placeholder="Authorised location" />
          </Field>
          <Field label="Contract status">
            <div className="flex gap-2">
              {([false, true] as const).map((v) => (
                <button key={String(v)} type="button" onClick={() => set("contracted", v)}
                  className={cn("flex-1 rounded-xl border px-3 py-2 text-xs transition",
                    f.contracted === v ? "border-secondary/60 bg-secondary/15 text-foreground" : "border-white/10 bg-white/[0.03] text-muted-foreground hover:border-white/20")}>
                  {v ? "Contracted" : "Independent"}
                </button>
              ))}
            </div>
          </Field>
          {f.contracted && (
            <Field label="Contractor name">
              <input className={inputSm} value={f.contractor_name} onChange={(e) => set("contractor_name", e.target.value)} />
            </Field>
          )}
        </Grid>
      </Section>

      <Section title="Price & terms">
        <Grid>
          <Field label="Asking price per kg">
            <input type="number" min="0" step="0.01" className={inputSm} value={f.asking_price_per_kg} onChange={(e) => set("asking_price_per_kg", e.target.value)} />
          </Field>
          <Field label="Currency">
            <select className={inputSm} value={f.currency} onChange={(e) => set("currency", e.target.value)}>
              <option value="USD">USD</option>
              <option value="ZiG">ZiG</option>
            </select>
          </Field>
          <Field label="Minimum quantity (kg)">
            <input type="number" min="0" className={inputSm} value={f.min_quantity_kg} onChange={(e) => set("min_quantity_kg", e.target.value)} />
          </Field>
          <Field label="Available from">
            <input type="date" className={inputSm} value={f.available_from} onChange={(e) => set("available_from", e.target.value)} />
          </Field>
        </Grid>
        <div className="mt-3 flex flex-wrap gap-2">
          <Toggle label="Negotiable" value={f.negotiable} onChange={(v) => set("negotiable", v)} />
          <Toggle label="Collection available" value={f.collection_available} onChange={(v) => set("collection_available", v)} />
          <Toggle label="Delivery available" value={f.delivery_available} onChange={(v) => set("delivery_available", v)} />
          <Toggle label="Inspection available" value={f.inspection_available} onChange={(v) => set("inspection_available", v)} />
        </div>
      </Section>

      <Section title="Description & traceability">
        <textarea
          className={cn(inputSm, "h-24 py-2")}
          value={f.description}
          onChange={(e) => set("description", e.target.value)}
          placeholder="Condition, storage, handling, anything a buyer should know."
        />
        <textarea
          className={cn(inputSm, "mt-2 h-16 py-2")}
          value={f.traceability}
          onChange={(e) => set("traceability", e.target.value)}
          placeholder="Traceability: barn/lot numbers, grower number, farm-origin notes."
        />
      </Section>

      <Section title="Photographs">
        <div className="flex flex-wrap gap-3">
          {photos.map((p, i) => (
            <div key={i} className="relative h-24 w-24 overflow-hidden rounded-xl border border-white/10">
              <img src={p.preview} alt="" className="h-full w-full object-cover" />
              <span className="absolute bottom-0 left-0 right-0 bg-black/60 px-1 py-0.5 text-center text-[9px] uppercase tracking-wide text-white">
                {p.kind}
              </span>
              <button
                type="button"
                onClick={() => setPhotos((ps) => ps.filter((_, j) => j !== i))}
                className="absolute right-1 top-1 grid h-5 w-5 place-items-center rounded-full bg-black/60 text-white"
                aria-label="Remove photo"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          ))}
          {(["tobacco", "bale"] as const).map((kind) => (
            <label
              key={kind}
              className="grid h-24 w-24 cursor-pointer place-items-center rounded-xl border border-dashed border-white/15 text-center text-[10px] text-muted-foreground transition hover:border-secondary/40 hover:text-foreground"
            >
              <div>
                <ImagePlus className="mx-auto mb-1 h-4 w-4" />
                Add {kind} photo
              </div>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  if (file.size > 5 * 1024 * 1024) { setErr("Photos must be 5 MB or smaller."); return; }
                  setPhotos((ps) => [...ps, { file, preview: URL.createObjectURL(file), kind }]);
                  e.target.value = "";
                }}
              />
            </label>
          ))}
        </div>
      </Section>

      {err && (
        <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">{err}</p>
      )}

      <div className="flex flex-wrap gap-2">
        <button type="button" className={ghostBtnSm} disabled={save.isPending} onClick={() => save.mutate(false)}>
          {save.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
          Save as draft
        </button>
        <button
          type="button"
          className={primaryBtnSm}
          disabled={save.isPending || !verified}
          title={verified ? undefined : "Complete verification to submit for review"}
          onClick={() => save.mutate(true)}
        >
          {save.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
          Submit for admin review
        </button>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
      <h2 className="mb-4 font-display text-lg text-foreground">{title}</h2>
      {children}
    </div>
  );
}
function Grid({ children }: { children: React.ReactNode }) {
  return <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{children}</div>;
}
function Field({ label, children, full }: { label: string; children: React.ReactNode; full?: boolean }) {
  return (
    <div className={full ? "sm:col-span-2 lg:col-span-3" : undefined}>
      <div className="mb-1.5 text-[11px] uppercase tracking-[0.14em] text-muted-foreground">{label}</div>
      {children}
    </div>
  );
}
function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      onClick={() => onChange(!value)}
      aria-pressed={value}
      className={cn(
        "rounded-xl border px-3 py-2 text-xs transition",
        value
          ? "border-secondary/60 bg-secondary/15 text-foreground"
          : "border-white/10 bg-white/[0.03] text-muted-foreground hover:border-white/20",
      )}
    >
      {label}
    </button>
  );
}
