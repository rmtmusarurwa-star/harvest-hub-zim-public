-- Prepare Harvest Hub for multiple local markets while keeping Zimbabwe as
-- the first active market. These columns are additive and default existing
-- records into the current launch market.

alter table public.listings
  add column if not exists country text not null default 'Zimbabwe',
  add column if not exists region text,
  add column if not exists district text,
  add column if not exists currency text not null default 'USD',
  add column if not exists unit_system text not null default 'metric',
  add column if not exists local_payment_methods text[] not null default array[]::text[],
  add column if not exists market_category text,
  add column if not exists transport_zone text;

update public.listings
set
  region = coalesce(nullif(region, ''), nullif(province, '')),
  district = coalesce(nullif(district, ''), nullif(location, ''))
where region is null or district is null;

create index if not exists listings_market_location_idx
  on public.listings(country, region, district)
  where status = 'active';

create index if not exists listings_currency_idx
  on public.listings(currency);

alter table public.profiles
  add column if not exists operating_country text not null default 'Zimbabwe',
  add column if not exists service_areas text[] not null default array[]::text[],
  add column if not exists preferred_currency text not null default 'USD',
  add column if not exists preferred_language text not null default 'English',
  add column if not exists unit_system text not null default 'metric';

create index if not exists profiles_market_idx
  on public.profiles(operating_country);

alter table public.transport_requests
  add column if not exists country text not null default 'Zimbabwe',
  add column if not exists pickup_region text,
  add column if not exists destination_region text,
  add column if not exists currency text not null default 'USD',
  add column if not exists transport_zone text,
  add column if not exists cross_border boolean not null default false;

create index if not exists transport_requests_market_route_idx
  on public.transport_requests(country, pickup_region, destination_region, transport_zone)
  where status = 'open';
