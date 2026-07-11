-- ============================================================
-- Regional tobacco requirements: document requirements become
-- per-country, profiles carry a country, and requirements are
-- publicly readable so the in-app guide can show every region.
-- ============================================================

-- Profiles get a country (ISO-3166 alpha-2), Zimbabwe by default.
ALTER TABLE public.tobacco_profiles
  ADD COLUMN IF NOT EXISTS country text NOT NULL DEFAULT 'ZW';

-- Requirements get a country dimension.
ALTER TABLE public.tobacco_document_requirements
  ADD COLUMN IF NOT EXISTS country text NOT NULL DEFAULT 'ZW';

-- doc_type is now unique per country, not globally.
ALTER TABLE public.tobacco_document_requirements
  DROP CONSTRAINT IF EXISTS tobacco_document_requirements_doc_type_key;
DO $$ BEGIN
  ALTER TABLE public.tobacco_document_requirements
    ADD CONSTRAINT tdr_country_doc_type_key UNIQUE (country, doc_type);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Public (guest) read access so the requirements guide works logged out.
DROP POLICY IF EXISTS tdr_public_read ON public.tobacco_document_requirements;
CREATE POLICY tdr_public_read ON public.tobacco_document_requirements
  FOR SELECT TO anon USING (active = true);

-- ---------- Seed requirements for upcoming markets ----------
-- Labels are kept generic per national authority; administrators can
-- rename, add or disable these from the Tobacco Control Centre without
-- code changes. No regulatory API integration is implied.

-- Zambia (Tobacco Board of Zambia)
INSERT INTO public.tobacco_document_requirements (country, doc_type, label, description, applies_to, required, sort) VALUES
  ('ZM','national_id','National Registration Card','NRC or passport of the individual or authorised representative', ARRAY['grower_seller','licensed_buyer','buyer_seller','contractor','transporter','inspector']::public.tobacco_role[], true, 1),
  ('ZM','company_registration','Company registration (PACRA)','Certificate of incorporation or business registration', ARRAY['grower_seller','licensed_buyer','buyer_seller','contractor']::public.tobacco_role[], false, 2),
  ('ZM','tbz_grower_registration','Tobacco Board of Zambia grower registration','Current TBZ grower registration', ARRAY['grower_seller','buyer_seller']::public.tobacco_role[], true, 3),
  ('ZM','tbz_buyer_licence','TBZ buyer licence','Valid tobacco buyer licence with number and expiry', ARRAY['licensed_buyer','buyer_seller']::public.tobacco_role[], true, 4),
  ('ZM','season_registration','Current season registration','Registration for the current marketing season', ARRAY['grower_seller','buyer_seller','contractor']::public.tobacco_role[], true, 5),
  ('ZM','farm_details','Farm details & proof of land access','Farm location, hectarage under tobacco and land access proof', ARRAY['grower_seller','buyer_seller']::public.tobacco_role[], true, 6),
  ('ZM','tax_registration','Tax registration (ZRA TPIN)','Taxpayer identification for the trading entity', ARRAY['licensed_buyer','buyer_seller','contractor']::public.tobacco_role[], true, 7),
  ('ZM','payment_details','Bank or approved payment details','Settlement account details', ARRAY['grower_seller','licensed_buyer','buyer_seller','contractor','transporter']::public.tobacco_role[], true, 8),
  ('ZM','compliance_declaration','Compliance declaration','Signed declaration of compliance with tobacco marketing rules', ARRAY['grower_seller','licensed_buyer','buyer_seller','contractor','transporter','inspector']::public.tobacco_role[], true, 9),
  ('ZM','transporter_licence','Transport operator documents','Vehicle registration and goods-in-transit documents', ARRAY['transporter']::public.tobacco_role[], true, 10),
  ('ZM','inspector_accreditation','Inspector or grader accreditation','Professional grading/inspection accreditation', ARRAY['inspector']::public.tobacco_role[], true, 11)
ON CONFLICT (country, doc_type) DO NOTHING;

-- Malawi (Tobacco Commission)
INSERT INTO public.tobacco_document_requirements (country, doc_type, label, description, applies_to, required, sort) VALUES
  ('MW','national_id','National ID','National ID or passport of the individual or representative', ARRAY['grower_seller','licensed_buyer','buyer_seller','contractor','transporter','inspector']::public.tobacco_role[], true, 1),
  ('MW','company_registration','Company registration','Certificate of incorporation or business registration', ARRAY['grower_seller','licensed_buyer','buyer_seller','contractor']::public.tobacco_role[], false, 2),
  ('MW','tc_grower_registration','Tobacco Commission grower registration','Current grower registration and quota where applicable', ARRAY['grower_seller','buyer_seller']::public.tobacco_role[], true, 3),
  ('MW','tc_buyer_licence','Tobacco Commission buyer licence','Valid buyer licence with number and expiry', ARRAY['licensed_buyer','buyer_seller']::public.tobacco_role[], true, 4),
  ('MW','season_registration','Current season registration','Registration for the current marketing season', ARRAY['grower_seller','buyer_seller','contractor']::public.tobacco_role[], true, 5),
  ('MW','farm_details','Farm details & proof of land access','Farm location, hectarage and land access proof', ARRAY['grower_seller','buyer_seller']::public.tobacco_role[], true, 6),
  ('MW','tax_registration','Tax registration (MRA TPIN)','Taxpayer identification for the trading entity', ARRAY['licensed_buyer','buyer_seller','contractor']::public.tobacco_role[], true, 7),
  ('MW','payment_details','Bank or approved payment details','Settlement account details', ARRAY['grower_seller','licensed_buyer','buyer_seller','contractor','transporter']::public.tobacco_role[], true, 8),
  ('MW','compliance_declaration','Compliance declaration','Signed declaration of compliance with tobacco marketing rules', ARRAY['grower_seller','licensed_buyer','buyer_seller','contractor','transporter','inspector']::public.tobacco_role[], true, 9),
  ('MW','transporter_licence','Transport operator documents','Vehicle registration and goods-in-transit documents', ARRAY['transporter']::public.tobacco_role[], true, 10),
  ('MW','inspector_accreditation','Inspector or grader accreditation','Professional grading/inspection accreditation', ARRAY['inspector']::public.tobacco_role[], true, 11)
ON CONFLICT (country, doc_type) DO NOTHING;

-- South Africa
INSERT INTO public.tobacco_document_requirements (country, doc_type, label, description, applies_to, required, sort) VALUES
  ('ZA','national_id','South African ID','ID document or passport of the individual or representative', ARRAY['grower_seller','licensed_buyer','buyer_seller','contractor','transporter','inspector']::public.tobacco_role[], true, 1),
  ('ZA','company_registration','Company registration (CIPC)','Company or co-operative registration documents', ARRAY['grower_seller','licensed_buyer','buyer_seller','contractor']::public.tobacco_role[], false, 2),
  ('ZA','grower_registration','Producer registration','Tobacco producer registration or industry membership', ARRAY['grower_seller','buyer_seller']::public.tobacco_role[], true, 3),
  ('ZA','buyer_licence','Tobacco leaf dealing licence','Licence to deal in unmanufactured tobacco (SARS excise)', ARRAY['licensed_buyer','buyer_seller']::public.tobacco_role[], true, 4),
  ('ZA','farm_details','Farm details & proof of land access','Farm location, hectarage and land access proof', ARRAY['grower_seller','buyer_seller']::public.tobacco_role[], true, 5),
  ('ZA','tax_registration','Tax registration (SARS)','Tax number for the trading entity', ARRAY['licensed_buyer','buyer_seller','contractor']::public.tobacco_role[], true, 6),
  ('ZA','payment_details','Bank details','Settlement account details', ARRAY['grower_seller','licensed_buyer','buyer_seller','contractor','transporter']::public.tobacco_role[], true, 7),
  ('ZA','compliance_declaration','Compliance declaration','Signed declaration of compliance with tobacco control rules', ARRAY['grower_seller','licensed_buyer','buyer_seller','contractor','transporter','inspector']::public.tobacco_role[], true, 8),
  ('ZA','transporter_licence','Transport operator documents','Vehicle registration and goods-in-transit documents', ARRAY['transporter']::public.tobacco_role[], true, 9),
  ('ZA','inspector_accreditation','Inspector or grader accreditation','Professional grading/inspection accreditation', ARRAY['inspector']::public.tobacco_role[], true, 10)
ON CONFLICT (country, doc_type) DO NOTHING;

-- Botswana, Mozambique, Kenya (generic national-authority sets, admin-editable)
INSERT INTO public.tobacco_document_requirements (country, doc_type, label, description, applies_to, required, sort)
SELECT c.code, r.doc_type, r.label, r.description, r.applies_to, r.required, r.sort
FROM (VALUES ('BW'), ('MZ'), ('KE')) AS c(code)
CROSS JOIN (VALUES
  ('national_id','National ID','National ID or passport of the individual or representative', ARRAY['grower_seller','licensed_buyer','buyer_seller','contractor','transporter','inspector']::public.tobacco_role[], true, 1),
  ('company_registration','Company registration','Certificate of incorporation or business registration', ARRAY['grower_seller','licensed_buyer','buyer_seller','contractor']::public.tobacco_role[], false, 2),
  ('grower_registration','National tobacco authority grower registration','Grower registration with the national tobacco authority', ARRAY['grower_seller','buyer_seller']::public.tobacco_role[], true, 3),
  ('buyer_licence','National tobacco buyer licence','Valid buyer licence with number and expiry', ARRAY['licensed_buyer','buyer_seller']::public.tobacco_role[], true, 4),
  ('farm_details','Farm details & proof of land access','Farm location, hectarage and land access proof', ARRAY['grower_seller','buyer_seller']::public.tobacco_role[], true, 5),
  ('tax_registration','Tax registration','Taxpayer identification for the trading entity', ARRAY['licensed_buyer','buyer_seller','contractor']::public.tobacco_role[], true, 6),
  ('payment_details','Bank or approved payment details','Settlement account details', ARRAY['grower_seller','licensed_buyer','buyer_seller','contractor','transporter']::public.tobacco_role[], true, 7),
  ('compliance_declaration','Compliance declaration','Signed declaration of compliance with tobacco marketing rules', ARRAY['grower_seller','licensed_buyer','buyer_seller','contractor','transporter','inspector']::public.tobacco_role[], true, 8),
  ('transporter_licence','Transport operator documents','Vehicle registration and goods-in-transit documents', ARRAY['transporter']::public.tobacco_role[], true, 9),
  ('inspector_accreditation','Inspector or grader accreditation','Professional grading/inspection accreditation', ARRAY['inspector']::public.tobacco_role[], true, 10)
) AS r(doc_type, label, description, applies_to, required, sort)
ON CONFLICT (country, doc_type) DO NOTHING;

-- ---------- Multi-market listings ----------
ALTER TABLE public.tobacco_listings
  ADD COLUMN IF NOT EXISTS country text NOT NULL DEFAULT 'ZW';
CREATE INDEX IF NOT EXISTS idx_tobacco_listings_country ON public.tobacco_listings(country, status);

-- ---------- Public bid stats (no identities exposed) ----------
-- Buyers' individual offers stay private under RLS; this exposes only the
-- open-bid count and the current top price per LIVE listing so the market
-- can show auction-style activity.
CREATE OR REPLACE FUNCTION public.tobacco_bid_stats()
RETURNS TABLE (listing_id uuid, open_bids bigint, top_price numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT o.listing_id, count(*) AS open_bids, max(o.price_per_kg) AS top_price
  FROM public.tobacco_offers o
  JOIN public.tobacco_listings l ON l.id = o.listing_id
  WHERE o.status IN ('open','countered')
    AND l.status IN ('active','offer_received','negotiation','reserved','inspection_scheduled')
  GROUP BY o.listing_id
$$;
GRANT EXECUTE ON FUNCTION public.tobacco_bid_stats() TO anon, authenticated;
