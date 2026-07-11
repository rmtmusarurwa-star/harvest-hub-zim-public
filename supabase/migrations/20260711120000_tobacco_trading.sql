-- ============================================================
-- Tobacco Trading vertical: profiles, verification wallet,
-- listings, offers, conditional trades, inspections, transport,
-- payments, disputes, reviews, admin config + immutable audit.
-- ============================================================

-- ---------- Enums ----------
DO $$ BEGIN
  CREATE TYPE public.tobacco_role AS ENUM (
    'grower_seller','licensed_buyer','buyer_seller','contractor','transporter','inspector'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.tobacco_verification_status AS ENUM (
    'not_started','incomplete','documents_required','submitted','under_review',
    'more_info_required','verified','partially_verified','rejected','suspended','expired'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.tobacco_document_status AS ENUM (
    'upload_required','uploaded','submitted','under_review','verified',
    'rejected','expired','resubmission_required'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.tobacco_listing_status AS ENUM (
    'draft','awaiting_verification','pending_review','approved','active',
    'offer_received','negotiation','reserved','inspection_scheduled',
    'conditional_trade','awaiting_delivery','awaiting_payment','completed',
    'rejected','suspended','expired','cancelled'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.tobacco_offer_status AS ENUM (
    'open','clarification_requested','countered','accepted','rejected','withdrawn','expired'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.tobacco_trade_status AS ENUM (
    'conditional','compliance_review','inspection_scheduled','inspection_complete',
    'transport_arranged','collected','delivered','quantity_confirmed',
    'payment_recorded','payment_confirmed','completed','disputed','frozen','cancelled'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Reuse the existing notification pipeline for tobacco events.
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'tobacco';

-- ---------- Core profile ----------
CREATE TABLE IF NOT EXISTS public.tobacco_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  tobacco_role public.tobacco_role NOT NULL,
  entity_type text NOT NULL DEFAULT 'individual' CHECK (entity_type IN ('individual','company')),
  legal_name text NOT NULL DEFAULT '',
  business_name text NOT NULL DEFAULT '',
  timb_number text NOT NULL DEFAULT '',
  province text NOT NULL DEFAULT '',
  district text NOT NULL DEFAULT '',
  farm_location text NOT NULL DEFAULT '',
  crop_season text NOT NULL DEFAULT '',
  tobacco_types text[] NOT NULL DEFAULT '{}',
  contracted boolean NOT NULL DEFAULT false,
  contractor_name text NOT NULL DEFAULT '',
  verification_status public.tobacco_verification_status NOT NULL DEFAULT 'not_started',
  suspension_reason text NOT NULL DEFAULT '',
  profile_completion int NOT NULL DEFAULT 0 CHECK (profile_completion BETWEEN 0 AND 100),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ---------- Admin-configurable document requirements ----------
CREATE TABLE IF NOT EXISTS public.tobacco_document_requirements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  doc_type text NOT NULL UNIQUE,
  label text NOT NULL,
  description text NOT NULL DEFAULT '',
  applies_to public.tobacco_role[] NOT NULL,
  required boolean NOT NULL DEFAULT true,
  active boolean NOT NULL DEFAULT true,
  sort int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ---------- Documents (files live in private storage) ----------
CREATE TABLE IF NOT EXISTS public.tobacco_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  requirement_id uuid REFERENCES public.tobacco_document_requirements(id) ON DELETE SET NULL,
  doc_type text NOT NULL,
  file_name text NOT NULL,
  storage_path text NOT NULL,
  status public.tobacco_document_status NOT NULL DEFAULT 'uploaded',
  issue_date date,
  expiry_date date,
  licence_number text NOT NULL DEFAULT '',
  reviewer uuid REFERENCES auth.users(id),
  review_date timestamptz,
  rejection_reason text NOT NULL DEFAULT '',
  admin_notes text NOT NULL DEFAULT '',
  version int NOT NULL DEFAULT 1,
  superseded_by uuid REFERENCES public.tobacco_documents(id),
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_tobacco_documents_user ON public.tobacco_documents(user_id, doc_type);
CREATE INDEX IF NOT EXISTS idx_tobacco_documents_expiry ON public.tobacco_documents(expiry_date) WHERE expiry_date IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.tobacco_verification_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  previous_status public.tobacco_verification_status,
  new_status public.tobacco_verification_status NOT NULL,
  changed_by uuid REFERENCES auth.users(id),
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_tvh_user ON public.tobacco_verification_history(user_id, created_at DESC);

-- ---------- Listings ----------
CREATE TABLE IF NOT EXISTS public.tobacco_listings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT '',
  tobacco_type text NOT NULL DEFAULT 'flue_cured',
  variety text NOT NULL DEFAULT '',
  crop_season text NOT NULL DEFAULT '',
  province text NOT NULL DEFAULT '',
  district text NOT NULL DEFAULT '',
  general_location text NOT NULL DEFAULT '',
  contracted boolean NOT NULL DEFAULT false,
  contractor_name text NOT NULL DEFAULT '',
  bale_count int NOT NULL DEFAULT 0 CHECK (bale_count >= 0),
  estimated_weight_kg numeric(12,2) NOT NULL DEFAULT 0 CHECK (estimated_weight_kg >= 0),
  estimated_grade text NOT NULL DEFAULT '',
  moisture_info text NOT NULL DEFAULT '',
  curing_method text NOT NULL DEFAULT '',
  asking_price_per_kg numeric(12,2) NOT NULL DEFAULT 0 CHECK (asking_price_per_kg >= 0),
  currency text NOT NULL DEFAULT 'USD',
  negotiable boolean NOT NULL DEFAULT true,
  min_quantity_kg numeric(12,2) NOT NULL DEFAULT 0,
  available_from date,
  collection_available boolean NOT NULL DEFAULT true,
  delivery_available boolean NOT NULL DEFAULT false,
  inspection_available boolean NOT NULL DEFAULT true,
  preferred_sale_location text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  traceability text NOT NULL DEFAULT '',
  status public.tobacco_listing_status NOT NULL DEFAULT 'draft',
  admin_feedback text NOT NULL DEFAULT '',
  approved_by uuid REFERENCES auth.users(id),
  approved_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_tobacco_listings_status ON public.tobacco_listings(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tobacco_listings_seller ON public.tobacco_listings(seller_id);
CREATE INDEX IF NOT EXISTS idx_tobacco_listings_filters ON public.tobacco_listings(tobacco_type, province, crop_season);

CREATE TABLE IF NOT EXISTS public.tobacco_listing_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id uuid NOT NULL REFERENCES public.tobacco_listings(id) ON DELETE CASCADE,
  storage_path text NOT NULL,
  kind text NOT NULL DEFAULT 'tobacco' CHECK (kind IN ('tobacco','bale','quality_doc')),
  sort int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_tli_listing ON public.tobacco_listing_images(listing_id, sort);

-- ---------- Offers & negotiation ----------
CREATE TABLE IF NOT EXISTS public.tobacco_offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id uuid NOT NULL REFERENCES public.tobacco_listings(id) ON DELETE CASCADE,
  buyer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  parent_offer_id uuid REFERENCES public.tobacco_offers(id),
  created_by uuid NOT NULL REFERENCES auth.users(id),
  price_per_kg numeric(12,2) NOT NULL CHECK (price_per_kg > 0),
  requested_weight_kg numeric(12,2) NOT NULL DEFAULT 0,
  requested_bales int NOT NULL DEFAULT 0,
  currency text NOT NULL DEFAULT 'USD',
  delivery_method text NOT NULL DEFAULT 'collection' CHECK (delivery_method IN ('collection','delivery')),
  proposed_date date,
  payment_terms text NOT NULL DEFAULT '',
  inspection_required boolean NOT NULL DEFAULT false,
  expires_at timestamptz,
  conditions text NOT NULL DEFAULT '',
  message text NOT NULL DEFAULT '',
  status public.tobacco_offer_status NOT NULL DEFAULT 'open',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_tobacco_offers_listing ON public.tobacco_offers(listing_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tobacco_offers_buyer ON public.tobacco_offers(buyer_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.tobacco_offer_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  offer_id uuid NOT NULL REFERENCES public.tobacco_offers(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES auth.users(id),
  event text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_toe_offer ON public.tobacco_offer_events(offer_id, created_at);

-- ---------- Conditional trades ----------
CREATE TABLE IF NOT EXISTS public.tobacco_trades (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id uuid NOT NULL REFERENCES public.tobacco_listings(id),
  offer_id uuid NOT NULL REFERENCES public.tobacco_offers(id),
  seller_id uuid NOT NULL REFERENCES auth.users(id),
  buyer_id uuid NOT NULL REFERENCES auth.users(id),
  status public.tobacco_trade_status NOT NULL DEFAULT 'conditional',
  agreed_price_per_kg numeric(12,2) NOT NULL,
  agreed_weight_kg numeric(12,2) NOT NULL DEFAULT 0,
  final_grade text NOT NULL DEFAULT '',
  final_weight_kg numeric(12,2),
  final_value numeric(14,2),
  currency text NOT NULL DEFAULT 'USD',
  approved_route text NOT NULL DEFAULT '',
  seller_confirmed_payment boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_tobacco_trades_parties ON public.tobacco_trades(seller_id, buyer_id, status);

CREATE TABLE IF NOT EXISTS public.tobacco_trade_status_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trade_id uuid NOT NULL REFERENCES public.tobacco_trades(id) ON DELETE CASCADE,
  previous_status public.tobacco_trade_status,
  new_status public.tobacco_trade_status NOT NULL,
  changed_by uuid REFERENCES auth.users(id),
  notes text NOT NULL DEFAULT '',
  evidence_path text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_ttsh_trade ON public.tobacco_trade_status_history(trade_id, created_at);

-- ---------- Inspections ----------
CREATE TABLE IF NOT EXISTS public.tobacco_inspections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id uuid REFERENCES public.tobacco_listings(id) ON DELETE CASCADE,
  trade_id uuid REFERENCES public.tobacco_trades(id) ON DELETE CASCADE,
  requested_by uuid NOT NULL REFERENCES auth.users(id),
  inspector_id uuid REFERENCES auth.users(id),
  status text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested','assigned','scheduled','completed','cancelled')),
  scheduled_at timestamptz,
  grade text NOT NULL DEFAULT '',
  moisture_pct numeric(5,2),
  confirmed_weight_kg numeric(12,2),
  notes text NOT NULL DEFAULT '',
  evidence_paths text[] NOT NULL DEFAULT '{}',
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_ti_inspector ON public.tobacco_inspections(inspector_id, status);

-- ---------- Transport ----------
CREATE TABLE IF NOT EXISTS public.tobacco_transport_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trade_id uuid REFERENCES public.tobacco_trades(id) ON DELETE CASCADE,
  listing_id uuid REFERENCES public.tobacco_listings(id) ON DELETE CASCADE,
  requested_by uuid NOT NULL REFERENCES auth.users(id),
  transporter_id uuid REFERENCES auth.users(id),
  pickup_location text NOT NULL DEFAULT '',
  delivery_location text NOT NULL DEFAULT '',
  bale_count int NOT NULL DEFAULT 0,
  estimated_weight_kg numeric(12,2) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','quoted','assigned','collected','delivered','cancelled')),
  quote_amount numeric(12,2),
  currency text NOT NULL DEFAULT 'USD',
  proof_collection_path text NOT NULL DEFAULT '',
  proof_delivery_path text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_ttr_transporter ON public.tobacco_transport_requests(transporter_id, status);
CREATE INDEX IF NOT EXISTS idx_ttr_open ON public.tobacco_transport_requests(status) WHERE status = 'open';

-- ---------- Payments ----------
CREATE TABLE IF NOT EXISTS public.tobacco_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trade_id uuid NOT NULL REFERENCES public.tobacco_trades(id) ON DELETE CASCADE,
  amount numeric(14,2) NOT NULL CHECK (amount > 0),
  currency text NOT NULL DEFAULT 'USD',
  method text NOT NULL DEFAULT '',
  reference text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'initiated' CHECK (status IN ('initiated','recorded','confirmed','failed','reversed')),
  recorded_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ---------- Disputes / reviews / saved ----------
CREATE TABLE IF NOT EXISTS public.tobacco_disputes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trade_id uuid NOT NULL REFERENCES public.tobacco_trades(id) ON DELETE CASCADE,
  raised_by uuid NOT NULL REFERENCES auth.users(id),
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','investigating','resolved','dismissed')),
  resolution text NOT NULL DEFAULT '',
  resolved_by uuid REFERENCES auth.users(id),
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.tobacco_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trade_id uuid NOT NULL REFERENCES public.tobacco_trades(id) ON DELETE CASCADE,
  reviewer_id uuid NOT NULL REFERENCES auth.users(id),
  reviewee_id uuid NOT NULL REFERENCES auth.users(id),
  rating int NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (trade_id, reviewer_id)
);

CREATE TABLE IF NOT EXISTS public.tobacco_saved_listings (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  listing_id uuid NOT NULL REFERENCES public.tobacco_listings(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, listing_id)
);

-- ---------- Admin notes + immutable audit ----------
CREATE TABLE IF NOT EXISTS public.tobacco_admin_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL REFERENCES auth.users(id),
  subject_user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  listing_id uuid REFERENCES public.tobacco_listings(id) ON DELETE CASCADE,
  trade_id uuid REFERENCES public.tobacco_trades(id) ON DELETE CASCADE,
  note text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.tobacco_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES auth.users(id),
  action text NOT NULL,
  subject_type text NOT NULL,
  subject_id uuid,
  detail jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_tal_created ON public.tobacco_audit_logs(created_at DESC);

-- ---------- updated_at triggers ----------
CREATE OR REPLACE FUNCTION public.tobacco_touch_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END $$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'tobacco_profiles','tobacco_document_requirements','tobacco_documents',
    'tobacco_listings','tobacco_offers','tobacco_trades','tobacco_inspections',
    'tobacco_transport_requests','tobacco_payments'
  ] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_touch_%I ON public.%I', t, t);
    EXECUTE format('CREATE TRIGGER trg_touch_%I BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.tobacco_touch_updated_at()', t, t);
  END LOOP;
END $$;

-- ---------- Helper functions ----------
CREATE OR REPLACE FUNCTION public.tobacco_verification(_user_id uuid)
RETURNS public.tobacco_verification_status
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT verification_status FROM public.tobacco_profiles WHERE user_id = _user_id
$$;

CREATE OR REPLACE FUNCTION public.is_tobacco_verified(_user_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(
    (SELECT verification_status IN ('verified','partially_verified')
     FROM public.tobacco_profiles WHERE user_id = _user_id), false)
$$;

CREATE OR REPLACE FUNCTION public.tobacco_role_of(_user_id uuid)
RETURNS public.tobacco_role
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT tobacco_role FROM public.tobacco_profiles WHERE user_id = _user_id
$$;

GRANT EXECUTE ON FUNCTION public.tobacco_verification(uuid), public.is_tobacco_verified(uuid), public.tobacco_role_of(uuid) TO authenticated;

-- ---------- Guards ----------
-- Users may not self-approve: verification_status transitions users can make
-- themselves are limited; everything else requires admin.
CREATE OR REPLACE FUNCTION public.guard_tobacco_profile_update()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.verification_status IS DISTINCT FROM OLD.verification_status THEN
    IF NOT public.is_admin(auth.uid())
       AND NOT (NEW.verification_status IN ('incomplete','documents_required','submitted')) THEN
      RAISE EXCEPTION 'Only administrators can set verification status %', NEW.verification_status;
    END IF;
    INSERT INTO public.tobacco_verification_history (user_id, previous_status, new_status, changed_by)
    VALUES (NEW.user_id, OLD.verification_status, NEW.verification_status, auth.uid());
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_guard_tobacco_profile ON public.tobacco_profiles;
CREATE TRIGGER trg_guard_tobacco_profile BEFORE UPDATE ON public.tobacco_profiles
FOR EACH ROW EXECUTE FUNCTION public.guard_tobacco_profile_update();

-- Document review fields are admin-only.
CREATE OR REPLACE FUNCTION public.guard_tobacco_document_update()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_admin(auth.uid()) THEN
    IF NEW.status NOT IN ('uploaded','submitted')
       AND NEW.status IS DISTINCT FROM OLD.status THEN
      RAISE EXCEPTION 'Only administrators can set document status %', NEW.status;
    END IF;
    NEW.reviewer := OLD.reviewer;
    NEW.review_date := OLD.review_date;
    NEW.rejection_reason := OLD.rejection_reason;
    NEW.admin_notes := OLD.admin_notes;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_guard_tobacco_document ON public.tobacco_documents;
CREATE TRIGGER trg_guard_tobacco_document BEFORE UPDATE ON public.tobacco_documents
FOR EACH ROW EXECUTE FUNCTION public.guard_tobacco_document_update();

-- Listing lifecycle: sellers can only move between draft/pending_review/cancelled;
-- publishing requires verification; approved/active/rejected/suspended are admin-only.
CREATE OR REPLACE FUNCTION public.guard_tobacco_listing()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT public.is_admin(auth.uid()) AND NEW.status NOT IN ('draft','awaiting_verification','pending_review') THEN
      RAISE EXCEPTION 'New listings must start as draft or pending review';
    END IF;
    IF NEW.status = 'pending_review' AND NOT public.is_tobacco_verified(NEW.seller_id) THEN
      NEW.status := 'awaiting_verification';
    END IF;
  ELSIF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
    IF NOT public.is_admin(auth.uid()) THEN
      IF NEW.status IN ('approved','active','rejected','suspended') THEN
        RAISE EXCEPTION 'Status % requires admin approval', NEW.status;
      END IF;
      IF NEW.status = 'pending_review' AND NOT public.is_tobacco_verified(OLD.seller_id) THEN
        RAISE EXCEPTION 'Complete tobacco verification before submitting listings';
      END IF;
    END IF;
    IF NEW.status = 'active' AND OLD.status IN ('pending_review','approved') THEN
      NEW.approved_by := auth.uid();
      NEW.approved_at := now();
    END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_guard_tobacco_listing ON public.tobacco_listings;
CREATE TRIGGER trg_guard_tobacco_listing BEFORE INSERT OR UPDATE ON public.tobacco_listings
FOR EACH ROW EXECUTE FUNCTION public.guard_tobacco_listing();

-- Trade status history + notification on every change.
CREATE OR REPLACE FUNCTION public.log_tobacco_trade_status()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.tobacco_trade_status_history (trade_id, previous_status, new_status, changed_by)
    VALUES (NEW.id, NULL, NEW.status, auth.uid());
  ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO public.tobacco_trade_status_history (trade_id, previous_status, new_status, changed_by)
    VALUES (NEW.id, OLD.status, NEW.status, auth.uid());
    INSERT INTO public.notifications (user_id, type, message, link)
    SELECT unnest(ARRAY[NEW.seller_id, NEW.buyer_id]), 'tobacco',
           'Tobacco trade status changed to ' || replace(NEW.status::text, '_', ' '),
           '/dashboard/tobacco/trades';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_log_tobacco_trade ON public.tobacco_trades;
CREATE TRIGGER trg_log_tobacco_trade AFTER INSERT OR UPDATE ON public.tobacco_trades
FOR EACH ROW EXECUTE FUNCTION public.log_tobacco_trade_status();

-- Offer notifications + event log.
CREATE OR REPLACE FUNCTION public.log_tobacco_offer()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_seller uuid;
BEGIN
  SELECT seller_id INTO v_seller FROM public.tobacco_listings WHERE id = NEW.listing_id;
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.tobacco_offer_events (offer_id, actor_id, event, payload)
    VALUES (NEW.id, auth.uid(), 'created', jsonb_build_object('price_per_kg', NEW.price_per_kg, 'status', NEW.status));
    INSERT INTO public.notifications (user_id, type, message, link)
    VALUES (CASE WHEN auth.uid() = v_seller THEN NEW.buyer_id ELSE v_seller END, 'tobacco',
            CASE WHEN NEW.parent_offer_id IS NULL THEN 'New tobacco offer received' ELSE 'Counteroffer received' END,
            '/dashboard/tobacco/offers');
  ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO public.tobacco_offer_events (offer_id, actor_id, event, payload)
    VALUES (NEW.id, auth.uid(), NEW.status::text, jsonb_build_object('price_per_kg', NEW.price_per_kg));
    INSERT INTO public.notifications (user_id, type, message, link)
    VALUES (CASE WHEN auth.uid() = NEW.buyer_id THEN v_seller ELSE NEW.buyer_id END, 'tobacco',
            'Tobacco offer ' || replace(NEW.status::text, '_', ' '), '/dashboard/tobacco/offers');
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_log_tobacco_offer ON public.tobacco_offers;
CREATE TRIGGER trg_log_tobacco_offer AFTER INSERT OR UPDATE ON public.tobacco_offers
FOR EACH ROW EXECUTE FUNCTION public.log_tobacco_offer();

-- ---------- Transaction-safe accept → conditional trade ----------
CREATE OR REPLACE FUNCTION public.accept_tobacco_offer(_offer_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_offer public.tobacco_offers;
  v_listing public.tobacco_listings;
  v_trade_id uuid;
BEGIN
  SELECT * INTO v_offer FROM public.tobacco_offers WHERE id = _offer_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Offer not found'; END IF;
  SELECT * INTO v_listing FROM public.tobacco_listings WHERE id = v_offer.listing_id FOR UPDATE;

  -- Seller accepts a buyer offer; buyer accepts a seller counteroffer.
  IF auth.uid() NOT IN (v_listing.seller_id, v_offer.buyer_id) AND NOT public.is_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Not authorised to accept this offer';
  END IF;
  IF v_offer.status NOT IN ('open','countered') THEN
    RAISE EXCEPTION 'Offer is no longer open';
  END IF;
  IF NOT public.is_tobacco_verified(v_listing.seller_id) OR NOT public.is_tobacco_verified(v_offer.buyer_id) THEN
    RAISE EXCEPTION 'Both parties must be verified before a trade can be created';
  END IF;

  UPDATE public.tobacco_offers SET status = 'accepted', updated_at = now() WHERE id = _offer_id;
  UPDATE public.tobacco_listings SET status = 'conditional_trade', updated_at = now() WHERE id = v_listing.id;

  INSERT INTO public.tobacco_trades (listing_id, offer_id, seller_id, buyer_id, agreed_price_per_kg, agreed_weight_kg, currency)
  VALUES (v_listing.id, _offer_id, v_listing.seller_id, v_offer.buyer_id, v_offer.price_per_kg,
          COALESCE(NULLIF(v_offer.requested_weight_kg, 0), v_listing.estimated_weight_kg), v_offer.currency)
  RETURNING id INTO v_trade_id;

  INSERT INTO public.tobacco_audit_logs (actor_id, action, subject_type, subject_id, detail)
  VALUES (auth.uid(), 'offer_accepted', 'tobacco_offer', _offer_id, jsonb_build_object('trade_id', v_trade_id));

  RETURN v_trade_id;
END $$;
GRANT EXECUTE ON FUNCTION public.accept_tobacco_offer(uuid) TO authenticated;

-- ---------- RLS ----------
ALTER TABLE public.tobacco_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tobacco_document_requirements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tobacco_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tobacco_verification_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tobacco_listings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tobacco_listing_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tobacco_offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tobacco_offer_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tobacco_trades ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tobacco_trade_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tobacco_inspections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tobacco_transport_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tobacco_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tobacco_disputes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tobacco_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tobacco_saved_listings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tobacco_admin_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tobacco_audit_logs ENABLE ROW LEVEL SECURITY;

-- profiles
CREATE POLICY tp_own_select ON public.tobacco_profiles FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_admin(auth.uid()));
CREATE POLICY tp_own_insert ON public.tobacco_profiles FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());
CREATE POLICY tp_own_update ON public.tobacco_profiles FOR UPDATE TO authenticated
  USING (user_id = auth.uid() OR public.is_admin(auth.uid()));

-- requirements: readable by all authenticated; admin manages
CREATE POLICY tdr_read ON public.tobacco_document_requirements FOR SELECT TO authenticated USING (true);
CREATE POLICY tdr_admin ON public.tobacco_document_requirements FOR ALL TO authenticated
  USING (public.is_admin(auth.uid())) WITH CHECK (public.is_admin(auth.uid()));

-- documents
CREATE POLICY td_own ON public.tobacco_documents FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_admin(auth.uid()));
CREATE POLICY td_insert ON public.tobacco_documents FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());
CREATE POLICY td_update ON public.tobacco_documents FOR UPDATE TO authenticated
  USING (user_id = auth.uid() OR public.is_admin(auth.uid()));

-- verification history: subject + admin read; writes via triggers (definer)
CREATE POLICY tvh_read ON public.tobacco_verification_history FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_admin(auth.uid()));

-- listings: public sees live statuses; owner + admin see everything
CREATE POLICY tl_public_read ON public.tobacco_listings FOR SELECT
  USING (
    status IN ('active','offer_received','negotiation','reserved','inspection_scheduled')
    OR seller_id = auth.uid() OR public.is_admin(auth.uid())
  );
CREATE POLICY tl_insert ON public.tobacco_listings FOR INSERT TO authenticated
  WITH CHECK (seller_id = auth.uid() AND public.tobacco_role_of(auth.uid()) IN ('grower_seller','buyer_seller','contractor'));
CREATE POLICY tl_update ON public.tobacco_listings FOR UPDATE TO authenticated
  USING (seller_id = auth.uid() OR public.is_admin(auth.uid()));

CREATE POLICY tli_read ON public.tobacco_listing_images FOR SELECT USING (
  EXISTS (SELECT 1 FROM public.tobacco_listings l WHERE l.id = listing_id
          AND (l.status IN ('active','offer_received','negotiation','reserved','inspection_scheduled')
               OR l.seller_id = auth.uid() OR public.is_admin(auth.uid())))
);
CREATE POLICY tli_write ON public.tobacco_listing_images FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.tobacco_listings l WHERE l.id = listing_id AND (l.seller_id = auth.uid() OR public.is_admin(auth.uid()))))
  WITH CHECK (EXISTS (SELECT 1 FROM public.tobacco_listings l WHERE l.id = listing_id AND (l.seller_id = auth.uid() OR public.is_admin(auth.uid()))));

-- offers: verified buyers create; parties + admin read/update
CREATE POLICY tof_read ON public.tobacco_offers FOR SELECT TO authenticated
  USING (
    buyer_id = auth.uid() OR public.is_admin(auth.uid())
    OR EXISTS (SELECT 1 FROM public.tobacco_listings l WHERE l.id = listing_id AND l.seller_id = auth.uid())
  );
CREATE POLICY tof_insert ON public.tobacco_offers FOR INSERT TO authenticated
  WITH CHECK (
    created_by = auth.uid()
    AND (
      -- buyer making/amending an offer
      (buyer_id = auth.uid()
        AND public.is_tobacco_verified(auth.uid())
        AND public.tobacco_role_of(auth.uid()) IN ('licensed_buyer','buyer_seller'))
      -- seller countering (buyer_id stays the original buyer)
      OR EXISTS (SELECT 1 FROM public.tobacco_listings l WHERE l.id = listing_id AND l.seller_id = auth.uid()
                 AND public.is_tobacco_verified(auth.uid()))
    )
  );
CREATE POLICY tof_update ON public.tobacco_offers FOR UPDATE TO authenticated
  USING (
    buyer_id = auth.uid() OR public.is_admin(auth.uid())
    OR EXISTS (SELECT 1 FROM public.tobacco_listings l WHERE l.id = listing_id AND l.seller_id = auth.uid())
  );

CREATE POLICY toe_read ON public.tobacco_offer_events FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.tobacco_offers o
    JOIN public.tobacco_listings l ON l.id = o.listing_id
    WHERE o.id = offer_id AND (o.buyer_id = auth.uid() OR l.seller_id = auth.uid() OR public.is_admin(auth.uid()))
  ));

-- trades: parties + admin; updates by parties + admin (guarded by trigger history)
CREATE POLICY tt_read ON public.tobacco_trades FOR SELECT TO authenticated
  USING (seller_id = auth.uid() OR buyer_id = auth.uid() OR public.is_admin(auth.uid()));
CREATE POLICY tt_update ON public.tobacco_trades FOR UPDATE TO authenticated
  USING (seller_id = auth.uid() OR buyer_id = auth.uid() OR public.is_admin(auth.uid()));

CREATE POLICY ttsh_read ON public.tobacco_trade_status_history FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.tobacco_trades t WHERE t.id = trade_id
                 AND (t.seller_id = auth.uid() OR t.buyer_id = auth.uid() OR public.is_admin(auth.uid()))));

-- inspections: parties, assigned inspector, admin
CREATE POLICY ti_read ON public.tobacco_inspections FOR SELECT TO authenticated
  USING (
    requested_by = auth.uid() OR inspector_id = auth.uid() OR public.is_admin(auth.uid())
    OR EXISTS (SELECT 1 FROM public.tobacco_trades t WHERE t.id = trade_id AND (t.seller_id = auth.uid() OR t.buyer_id = auth.uid()))
    OR EXISTS (SELECT 1 FROM public.tobacco_listings l WHERE l.id = listing_id AND l.seller_id = auth.uid())
  );
CREATE POLICY ti_insert ON public.tobacco_inspections FOR INSERT TO authenticated
  WITH CHECK (requested_by = auth.uid());
CREATE POLICY ti_update ON public.tobacco_inspections FOR UPDATE TO authenticated
  USING (inspector_id = auth.uid() OR requested_by = auth.uid() OR public.is_admin(auth.uid()));

-- transport: requester, assigned transporter, open pool for transporters, admin
CREATE POLICY ttrq_read ON public.tobacco_transport_requests FOR SELECT TO authenticated
  USING (
    requested_by = auth.uid() OR transporter_id = auth.uid() OR public.is_admin(auth.uid())
    OR (status = 'open' AND public.tobacco_role_of(auth.uid()) = 'transporter')
  );
CREATE POLICY ttrq_insert ON public.tobacco_transport_requests FOR INSERT TO authenticated
  WITH CHECK (requested_by = auth.uid());
CREATE POLICY ttrq_update ON public.tobacco_transport_requests FOR UPDATE TO authenticated
  USING (
    requested_by = auth.uid() OR transporter_id = auth.uid() OR public.is_admin(auth.uid())
    OR (status = 'open' AND public.tobacco_role_of(auth.uid()) = 'transporter')
  );

-- payments: trade parties + admin
CREATE POLICY tpay_read ON public.tobacco_payments FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.tobacco_trades t WHERE t.id = trade_id
                 AND (t.seller_id = auth.uid() OR t.buyer_id = auth.uid() OR public.is_admin(auth.uid()))));
CREATE POLICY tpay_write ON public.tobacco_payments FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.tobacco_trades t WHERE t.id = trade_id
                      AND (t.seller_id = auth.uid() OR t.buyer_id = auth.uid() OR public.is_admin(auth.uid()))));
CREATE POLICY tpay_update ON public.tobacco_payments FOR UPDATE TO authenticated
  USING (public.is_admin(auth.uid()) OR EXISTS (SELECT 1 FROM public.tobacco_trades t WHERE t.id = trade_id
         AND (t.seller_id = auth.uid() OR t.buyer_id = auth.uid())));

-- disputes
CREATE POLICY tdis_read ON public.tobacco_disputes FOR SELECT TO authenticated
  USING (raised_by = auth.uid() OR public.is_admin(auth.uid())
         OR EXISTS (SELECT 1 FROM public.tobacco_trades t WHERE t.id = trade_id AND (t.seller_id = auth.uid() OR t.buyer_id = auth.uid())));
CREATE POLICY tdis_insert ON public.tobacco_disputes FOR INSERT TO authenticated
  WITH CHECK (raised_by = auth.uid());
CREATE POLICY tdis_admin ON public.tobacco_disputes FOR UPDATE TO authenticated
  USING (public.is_admin(auth.uid()));

-- reviews: only trade parties, only after completion
CREATE POLICY trev_read ON public.tobacco_reviews FOR SELECT TO authenticated USING (true);
CREATE POLICY trev_insert ON public.tobacco_reviews FOR INSERT TO authenticated
  WITH CHECK (
    reviewer_id = auth.uid()
    AND EXISTS (SELECT 1 FROM public.tobacco_trades t WHERE t.id = trade_id AND t.status = 'completed'
                AND (t.seller_id = auth.uid() OR t.buyer_id = auth.uid()))
  );

-- saved listings
CREATE POLICY tsl_all ON public.tobacco_saved_listings FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- admin notes: admin-only
CREATE POLICY tan_admin ON public.tobacco_admin_notes FOR ALL TO authenticated
  USING (public.is_admin(auth.uid())) WITH CHECK (public.is_admin(auth.uid()) AND author_id = auth.uid());

-- audit logs: insert-only for authenticated, read for admin; no update/delete policies = immutable
CREATE POLICY tal_insert ON public.tobacco_audit_logs FOR INSERT TO authenticated
  WITH CHECK (actor_id = auth.uid());
CREATE POLICY tal_read ON public.tobacco_audit_logs FOR SELECT TO authenticated
  USING (public.is_admin(auth.uid()));

-- ---------- Private storage bucket ----------
INSERT INTO storage.buckets (id, name, public)
VALUES ('tobacco-docs', 'tobacco-docs', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Tobacco docs owner read" ON storage.objects;
CREATE POLICY "Tobacco docs owner read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'tobacco-docs'
         AND ((auth.uid())::text = (storage.foldername(name))[1] OR public.is_admin(auth.uid())));

DROP POLICY IF EXISTS "Tobacco docs owner upload" ON storage.objects;
CREATE POLICY "Tobacco docs owner upload" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'tobacco-docs' AND (auth.uid())::text = (storage.foldername(name))[1]);

DROP POLICY IF EXISTS "Tobacco docs owner delete" ON storage.objects;
CREATE POLICY "Tobacco docs owner delete" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'tobacco-docs' AND (auth.uid())::text = (storage.foldername(name))[1]);

-- Public bucket for tobacco listing photos (reuses listing-images pattern)
INSERT INTO storage.buckets (id, name, public)
VALUES ('tobacco-listing-images', 'tobacco-listing-images', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Tobacco listing images public read" ON storage.objects;
CREATE POLICY "Tobacco listing images public read" ON storage.objects FOR SELECT
  USING (bucket_id = 'tobacco-listing-images');

DROP POLICY IF EXISTS "Tobacco listing images owner write" ON storage.objects;
CREATE POLICY "Tobacco listing images owner write" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'tobacco-listing-images' AND (auth.uid())::text = (storage.foldername(name))[1]);

-- ---------- Seed document requirements ----------
INSERT INTO public.tobacco_document_requirements (doc_type, label, description, applies_to, required, sort) VALUES
  ('national_id', 'National ID', 'National identity document of the individual or authorised representative', ARRAY['grower_seller','licensed_buyer','buyer_seller','contractor','transporter','inspector']::public.tobacco_role[], true, 1),
  ('company_registration', 'Company registration', 'Certificate of incorporation or company registration documents', ARRAY['grower_seller','licensed_buyer','buyer_seller','contractor']::public.tobacco_role[], false, 2),
  ('timb_grower_registration', 'TIMB grower registration', 'Current TIMB grower registration certificate', ARRAY['grower_seller','buyer_seller']::public.tobacco_role[], true, 3),
  ('season_registration', 'Current season registration', 'Registration for the current tobacco marketing season', ARRAY['grower_seller','buyer_seller','contractor']::public.tobacco_role[], true, 4),
  ('farm_details', 'Farm details & proof of land access', 'Farm location, hectarage under tobacco and proof of access to land', ARRAY['grower_seller','buyer_seller']::public.tobacco_role[], true, 5),
  ('contract_confirmation', 'Contract status / contractor details', 'Contract confirmation where the grower is contracted', ARRAY['grower_seller','buyer_seller']::public.tobacco_role[], false, 6),
  ('payment_details', 'Bank or approved payment details', 'Settlement account or approved payment channel details', ARRAY['grower_seller','licensed_buyer','buyer_seller','contractor','transporter']::public.tobacco_role[], true, 7),
  ('biometric_confirmation', 'Biometric registration confirmation', 'Confirmation of biometric registration where applicable', ARRAY['grower_seller','buyer_seller']::public.tobacco_role[], false, 8),
  ('compliance_declaration', 'Compliance declaration', 'Signed declaration of compliance with applicable tobacco marketing rules', ARRAY['grower_seller','licensed_buyer','buyer_seller','contractor','transporter','inspector']::public.tobacco_role[], true, 9),
  ('farm_origin_declaration', 'Farm-origin declaration', 'Declaration of tobacco farm origin and traceability', ARRAY['grower_seller','buyer_seller']::public.tobacco_role[], true, 10),
  ('buyer_licence', 'Current buyer licence', 'Valid buyer licence with number, issue and expiry dates', ARRAY['licensed_buyer','buyer_seller']::public.tobacco_role[], true, 11),
  ('representative_id', 'Authorised representative ID', 'Identification of the authorised buying representative', ARRAY['licensed_buyer','buyer_seller']::public.tobacco_role[], true, 12),
  ('tax_registration', 'Tax registration', 'Tax registration details for the buying entity', ARRAY['licensed_buyer','buyer_seller','contractor']::public.tobacco_role[], true, 13),
  ('business_address', 'Business address & approved buying locations', 'Registered business address and approved buying locations', ARRAY['licensed_buyer','buyer_seller','contractor']::public.tobacco_role[], true, 14),
  ('purchasing_authority', 'Purchasing-authority declaration', 'Declaration of authority to purchase tobacco', ARRAY['licensed_buyer','buyer_seller']::public.tobacco_role[], true, 15),
  ('transporter_licence', 'Transport operator documents', 'Vehicle registration and goods-in-transit documentation', ARRAY['transporter']::public.tobacco_role[], true, 16),
  ('inspector_accreditation', 'Inspector or grader accreditation', 'Professional accreditation for grading and inspection', ARRAY['inspector']::public.tobacco_role[], true, 17)
ON CONFLICT (doc_type) DO NOTHING;
