/**
 * Tobacco Trading vertical — shared types, constants and hooks.
 *
 * The generated Supabase types don't yet include the tobacco_* tables
 * (they're refreshed from the hosted project), so this module exposes a
 * loosely-typed client handle (`tdb`) alongside strong local row types.
 * Server-side enforcement lives in RLS policies + SQL guards; the client
 * checks here are UX only.
 */
import { useQuery } from "@tanstack/react-query";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";

// Untyped escape hatch for tables not yet in the generated Database type.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const tdb = supabase as unknown as SupabaseClient<any, "public", any>;

// ---------- Enums (mirror the SQL enums) ----------
export type TobaccoRole =
  | "grower_seller"
  | "licensed_buyer"
  | "buyer_seller"
  | "contractor"
  | "transporter"
  | "inspector";

export type TobaccoVerificationStatus =
  | "not_started"
  | "incomplete"
  | "documents_required"
  | "submitted"
  | "under_review"
  | "more_info_required"
  | "verified"
  | "partially_verified"
  | "rejected"
  | "suspended"
  | "expired";

export type TobaccoDocumentStatus =
  | "upload_required"
  | "uploaded"
  | "submitted"
  | "under_review"
  | "verified"
  | "rejected"
  | "expired"
  | "resubmission_required";

export type TobaccoListingStatus =
  | "draft"
  | "awaiting_verification"
  | "pending_review"
  | "approved"
  | "active"
  | "offer_received"
  | "negotiation"
  | "reserved"
  | "inspection_scheduled"
  | "conditional_trade"
  | "awaiting_delivery"
  | "awaiting_payment"
  | "completed"
  | "rejected"
  | "suspended"
  | "expired"
  | "cancelled";

export type TobaccoOfferStatus =
  | "open"
  | "clarification_requested"
  | "countered"
  | "accepted"
  | "rejected"
  | "withdrawn"
  | "expired";

export type TobaccoTradeStatus =
  | "conditional"
  | "compliance_review"
  | "inspection_scheduled"
  | "inspection_complete"
  | "transport_arranged"
  | "collected"
  | "delivered"
  | "quantity_confirmed"
  | "payment_recorded"
  | "payment_confirmed"
  | "completed"
  | "disputed"
  | "frozen"
  | "cancelled";

// ---------- Rows ----------
export type TobaccoProfile = {
  id: string;
  user_id: string;
  tobacco_role: TobaccoRole;
  entity_type: "individual" | "company";
  legal_name: string;
  business_name: string;
  timb_number: string;
  province: string;
  district: string;
  farm_location: string;
  crop_season: string;
  tobacco_types: string[];
  contracted: boolean;
  contractor_name: string;
  verification_status: TobaccoVerificationStatus;
  suspension_reason: string;
  profile_completion: number;
  country?: string;
  created_at: string;
  updated_at: string;
};

export type TobaccoDocumentRequirement = {
  id: string;
  doc_type: string;
  label: string;
  description: string;
  applies_to: TobaccoRole[];
  required: boolean;
  active: boolean;
  sort: number;
  country?: string;
};

/** Markets shown in the requirements guide. Zimbabwe is the active market. */
export const TOBACCO_MARKETS: { code: string; name: string; active: boolean }[] = [
  { code: "ZW", name: "Zimbabwe", active: true },
  { code: "ZM", name: "Zambia", active: false },
  { code: "MW", name: "Malawi", active: false },
  { code: "ZA", name: "South Africa", active: false },
  { code: "BW", name: "Botswana", active: false },
  { code: "MZ", name: "Mozambique", active: false },
  { code: "KE", name: "Kenya", active: false },
];

export type TobaccoDocument = {
  id: string;
  user_id: string;
  requirement_id: string | null;
  doc_type: string;
  file_name: string;
  storage_path: string;
  status: TobaccoDocumentStatus;
  issue_date: string | null;
  expiry_date: string | null;
  licence_number: string;
  reviewer: string | null;
  review_date: string | null;
  rejection_reason: string;
  admin_notes: string;
  version: number;
  created_at: string;
};

export type TobaccoListing = {
  id: string;
  seller_id: string;
  title: string;
  tobacco_type: string;
  variety: string;
  crop_season: string;
  province: string;
  district: string;
  general_location: string;
  contracted: boolean;
  contractor_name: string;
  bale_count: number;
  estimated_weight_kg: number;
  estimated_grade: string;
  moisture_info: string;
  curing_method: string;
  asking_price_per_kg: number;
  currency: string;
  negotiable: boolean;
  min_quantity_kg: number;
  available_from: string | null;
  collection_available: boolean;
  delivery_available: boolean;
  inspection_available: boolean;
  preferred_sale_location: string;
  description: string;
  traceability: string;
  status: TobaccoListingStatus;
  admin_feedback: string;
  country?: string;
  created_at: string;
  updated_at: string;
};

export type TobaccoBidStats = {
  listing_id: string;
  open_bids: number;
  top_price: number;
};

export type TobaccoOffer = {
  id: string;
  listing_id: string;
  buyer_id: string;
  parent_offer_id: string | null;
  created_by: string;
  price_per_kg: number;
  requested_weight_kg: number;
  requested_bales: number;
  currency: string;
  delivery_method: "collection" | "delivery";
  proposed_date: string | null;
  payment_terms: string;
  inspection_required: boolean;
  expires_at: string | null;
  conditions: string;
  message: string;
  status: TobaccoOfferStatus;
  created_at: string;
};

export type TobaccoTrade = {
  id: string;
  listing_id: string;
  offer_id: string;
  seller_id: string;
  buyer_id: string;
  status: TobaccoTradeStatus;
  agreed_price_per_kg: number;
  agreed_weight_kg: number;
  final_grade: string;
  final_weight_kg: number | null;
  final_value: number | null;
  currency: string;
  approved_route: string;
  seller_confirmed_payment: boolean;
  created_at: string;
  updated_at: string;
};

// ---------- Labels ----------
export const TOBACCO_ROLE_LABEL: Record<TobaccoRole, string> = {
  grower_seller: "Grower / Seller",
  licensed_buyer: "Licensed Buyer",
  buyer_seller: "Buyer & Seller",
  contractor: "Contractor",
  transporter: "Tobacco Transporter",
  inspector: "Inspector / Grader",
};

export const TOBACCO_ROLE_DESCRIPTION: Record<TobaccoRole, string> = {
  grower_seller: "I grow tobacco and want to list and sell it",
  licensed_buyer: "I hold a buyer licence and want to source tobacco",
  buyer_seller: "I both sell and buy tobacco",
  contractor: "I finance growers and receive contracted tobacco",
  transporter: "I move tobacco between farms and sale points",
  inspector: "I grade, weigh and inspect tobacco",
};

export const VERIFICATION_LABEL: Record<TobaccoVerificationStatus, string> = {
  not_started: "Not started",
  incomplete: "Incomplete",
  documents_required: "Documents required",
  submitted: "Submitted",
  under_review: "Under review",
  more_info_required: "More information required",
  verified: "Verified",
  partially_verified: "Partially verified",
  rejected: "Rejected",
  suspended: "Suspended",
  expired: "Expired",
};

export const VERIFICATION_TONE: Record<
  TobaccoVerificationStatus,
  "neutral" | "progress" | "good" | "bad"
> = {
  not_started: "neutral",
  incomplete: "neutral",
  documents_required: "progress",
  submitted: "progress",
  under_review: "progress",
  more_info_required: "progress",
  verified: "good",
  partially_verified: "good",
  rejected: "bad",
  suspended: "bad",
  expired: "bad",
};

export const LISTING_STATUS_LABEL: Record<TobaccoListingStatus, string> = {
  draft: "Draft",
  awaiting_verification: "Awaiting verification",
  pending_review: "Pending admin review",
  approved: "Approved",
  active: "Active",
  offer_received: "Offer received",
  negotiation: "In negotiation",
  reserved: "Reserved",
  inspection_scheduled: "Inspection scheduled",
  conditional_trade: "Conditional trade",
  awaiting_delivery: "Awaiting delivery",
  awaiting_payment: "Awaiting payment",
  completed: "Completed",
  rejected: "Rejected",
  suspended: "Suspended",
  expired: "Expired",
  cancelled: "Cancelled",
};

export const TRADE_STATUS_LABEL: Record<TobaccoTradeStatus, string> = {
  conditional: "Conditional",
  compliance_review: "Compliance review",
  inspection_scheduled: "Inspection scheduled",
  inspection_complete: "Inspection complete",
  transport_arranged: "Transport arranged",
  collected: "Collected",
  delivered: "Delivered",
  quantity_confirmed: "Quantity confirmed",
  payment_recorded: "Payment recorded",
  payment_confirmed: "Payment confirmed",
  completed: "Completed",
  disputed: "Disputed",
  frozen: "Frozen",
  cancelled: "Cancelled",
};

/** Ordered forward path of a healthy trade (for progress UI + next-step actions). */
export const TRADE_FLOW: TobaccoTradeStatus[] = [
  "conditional",
  "compliance_review",
  "inspection_scheduled",
  "inspection_complete",
  "transport_arranged",
  "collected",
  "delivered",
  "quantity_confirmed",
  "payment_recorded",
  "payment_confirmed",
  "completed",
];

export const TOBACCO_TYPES = [
  { value: "flue_cured", label: "Flue-cured (Virginia)" },
  { value: "burley", label: "Burley" },
  { value: "dark_fired", label: "Dark fired-cured" },
  { value: "dark_air_cured", label: "Dark air-cured" },
  { value: "oriental", label: "Oriental" },
  { value: "traditional_rustica", label: "Traditional (rustica)" },
];

export const ZW_PROVINCES = [
  "Harare",
  "Bulawayo",
  "Manicaland",
  "Mashonaland Central",
  "Mashonaland East",
  "Mashonaland West",
  "Masvingo",
  "Matabeleland North",
  "Matabeleland South",
  "Midlands",
];

export const CURRENT_SEASON = "2026/27";

export const canSell = (r?: TobaccoRole | null) =>
  r === "grower_seller" || r === "buyer_seller" || r === "contractor";
export const canBuy = (r?: TobaccoRole | null) =>
  r === "licensed_buyer" || r === "buyer_seller";
export const isVerified = (s?: TobaccoVerificationStatus | null) =>
  s === "verified" || s === "partially_verified";

/** Client-side profile completion estimate (server stores the last computed value). */
export function computeProfileCompletion(p: Partial<TobaccoProfile>): number {
  const checks = [
    !!p.legal_name,
    !!p.province,
    !!p.district,
    !!p.crop_season,
    (p.tobacco_types?.length ?? 0) > 0,
    p.entity_type === "individual" || !!p.business_name,
    !!p.timb_number || !canSell(p.tobacco_role),
    !p.contracted || !!p.contractor_name,
    !!p.farm_location || !canSell(p.tobacco_role),
  ];
  return Math.round((checks.filter(Boolean).length / checks.length) * 100);
}

// ---------- Hooks ----------
export function useTobaccoProfile() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["tobacco-profile", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await tdb
        .from("tobacco_profiles")
        .select("*")
        .eq("user_id", user!.id)
        .maybeSingle();
      if (error) throw error;
      return (data as TobaccoProfile | null) ?? null;
    },
  });
}

export function useTobaccoRequirements(role?: TobaccoRole | null, country = "ZW") {
  return useQuery({
    queryKey: ["tobacco-requirements", role, country],
    enabled: !!role,
    queryFn: async () => {
      const { data, error } = await tdb
        .from("tobacco_document_requirements")
        .select("*")
        .eq("active", true)
        .eq("country", country)
        .contains("applies_to", [role])
        .order("sort");
      if (error) throw error;
      return (data ?? []) as TobaccoDocumentRequirement[];
    },
  });
}

/** Anonymous bid activity (count + top price) for live listings. */
export function useTobaccoBidStats() {
  return useQuery({
    queryKey: ["tobacco-bid-stats"],
    queryFn: async () => {
      const { data, error } = await tdb.rpc("tobacco_bid_stats");
      if (error) throw error;
      const map = new Map<string, TobaccoBidStats>();
      for (const row of (data ?? []) as TobaccoBidStats[]) map.set(row.listing_id, row);
      return map;
    },
  });
}

/** Every active requirement across every region, for the requirements guide. */
export function useAllTobaccoRequirements() {
  return useQuery({
    queryKey: ["tobacco-requirements-all"],
    queryFn: async () => {
      const { data, error } = await tdb
        .from("tobacco_document_requirements")
        .select("*")
        .eq("active", true)
        .order("country")
        .order("sort");
      if (error) throw error;
      return (data ?? []) as TobaccoDocumentRequirement[];
    },
  });
}

export function useTobaccoDocuments() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["tobacco-documents", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await tdb
        .from("tobacco_documents")
        .select("*")
        .eq("user_id", user!.id)
        .is("deleted_at", null)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as TobaccoDocument[];
    },
  });
}

/** Short-lived signed URL for a private tobacco document. */
export async function signedDocumentUrl(storagePath: string, expiresIn = 120) {
  const { data, error } = await supabase.storage
    .from("tobacco-docs")
    .createSignedUrl(storagePath, expiresIn);
  if (error) throw error;
  return data.signedUrl;
}

const MAX_DOC_BYTES = 10 * 1024 * 1024;
const ALLOWED_DOC_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
];

export function sanitizeFileName(name: string) {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);
}

export function validateDocumentFile(file: File): string | null {
  if (!ALLOWED_DOC_TYPES.includes(file.type))
    return "Only PDF, JPG, PNG or WebP files are accepted.";
  if (file.size > MAX_DOC_BYTES) return "File must be 10 MB or smaller.";
  return null;
}

export async function logTobaccoAudit(
  actorId: string,
  action: string,
  subjectType: string,
  subjectId: string | null,
  detail: Record<string, unknown> = {},
) {
  await tdb.from("tobacco_audit_logs").insert({
    actor_id: actorId,
    action,
    subject_type: subjectType,
    subject_id: subjectId,
    detail,
  });
}
