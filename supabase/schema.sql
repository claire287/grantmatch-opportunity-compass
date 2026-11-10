-- GrantMatch live funding schema.
-- Run this once in your own Supabase project: Dashboard → SQL Editor → paste → Run.
-- Safe to re-run: every statement is idempotent.

-- One row per official funding opportunity, from every connected source.
create table if not exists public.opportunities (
  id text primary key,                         -- e.g. gov-123456, eu-HORIZON-CL2-2027-01-01
  source text not null,                        -- 'grants.gov' | 'eu-portal'
  name text not null,
  funder text not null,
  programme text,
  region text not null,
  missions text[] not null default '{}',
  type text not null,
  amount numeric not null default 0,
  amount_known boolean not null default false,
  currency text not null,
  status text not null,                        -- 'Open' | 'Upcoming' | 'Closed'
  opens_on date,
  opening_estimated boolean not null default false,
  deadline date,
  url text not null,
  eligibility text not null default '',
  description text not null default '',
  change_key text,                             -- source fields used to spot changed listings
  detail_fetched_at timestamptz,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  fts tsvector generated always as (
    setweight(to_tsvector('english'::regconfig, coalesce(name, '')), 'A') ||
    setweight(to_tsvector('english'::regconfig, coalesce(funder, '') || ' ' || coalesce(programme, '')), 'B') ||
    setweight(to_tsvector('english'::regconfig, coalesce(description, '')), 'C')
  ) stored
);

-- Added November 2026: can a Germany-based nonprofit (Kiron) apply? Set by the refresh job.
alter table public.opportunities add column if not exists kiron_eligibility text;
alter table public.opportunities add column if not exists kiron_eligibility_reason text;
create index if not exists opportunities_eligibility_idx on public.opportunities (kiron_eligibility);

create index if not exists opportunities_fts_idx on public.opportunities using gin (fts);
create index if not exists opportunities_missions_idx on public.opportunities using gin (missions);
create index if not exists opportunities_source_idx on public.opportunities (source, last_seen_at);
create index if not exists opportunities_deadline_idx on public.opportunities (deadline);

-- Refresh bookkeeping, one row per source.
create table if not exists public.source_status (
  source text primary key,
  label text not null,
  refreshed_at timestamptz,
  item_count integer not null default 0,
  last_error text,
  lease_until timestamptz
);

insert into public.source_status (source, label) values
  ('grants.gov', 'Grants.gov (U.S. federal)'),
  ('eu-portal', 'EU Funding & Tenders Portal')
on conflict (source) do nothing;

-- Public, read-only access for the website; only the service role can write.
alter table public.opportunities enable row level security;
alter table public.source_status enable row level security;

drop policy if exists "Public read opportunities" on public.opportunities;
create policy "Public read opportunities" on public.opportunities for select to anon, authenticated using (true);
drop policy if exists "Public read source status" on public.source_status;
create policy "Public read source status" on public.source_status for select to anon, authenticated using (true);

grant select on public.opportunities, public.source_status to anon, authenticated;
grant all on public.opportunities, public.source_status to service_role;

-- Turns "refug educ" into 'refug:* & educ:*' so search works while people are still typing.
create or replace function public.prefix_tsquery(q text)
returns tsquery language sql immutable as $$
  select case when coalesce(w, '') = '' then null else to_tsquery('english', w) end
  from (
    select string_agg(t || ':*', ' & ') as w
    from regexp_split_to_table(lower(regexp_replace(coalesce(q, ''), '[^[:alnum:][:space:]]', ' ', 'g')), '\s+') as t
    where t <> ''
  ) s;
$$;

-- The earlier version of the search function (without the eligibility filter) is replaced below.
drop function if exists public.search_opportunities(text, text[], text[], text[], text[], text[], numeric, text[], integer);

-- Search used by the dashboard. Returns {"total": n, "rows": [...]}.
-- Results are ordered by text relevance, then overlap with the selected profile's missions,
-- then Europe/Global before other regions, then nearest deadline.
create or replace function public.search_opportunities(
  q text default '',
  regions text[] default null,
  missions text[] default null,
  types text[] default null,
  statuses text[] default null,
  sources text[] default null,
  min_eur numeric default 0,
  prefer_missions text[] default '{}',
  max_rows integer default 300,
  eligibility_levels text[] default null
)
returns jsonb language sql stable security invoker set search_path = public as $$
  with query as (
    -- A query made only of stop words ("the", "for") becomes empty; treat it as no search text.
    select case when t is null or numnode(t) = 0 then null else t end as tsq
    from (select public.prefix_tsquery(q) as t) parsed
  ), matched as (
    select o.*,
      case when query.tsq is null then 0 else ts_rank(o.fts, query.tsq) end as rank,
      cardinality(array(select unnest(o.missions) intersect select unnest(coalesce(prefer_missions, '{}')))) as overlap
    from public.opportunities o, query
    where (query.tsq is null or o.fts @@ query.tsq)
      and (regions is null or cardinality(regions) = 0 or o.region = any(regions))
      -- Qualified with the function name: a bare `missions` would resolve to the column.
      and (search_opportunities.missions is null or cardinality(search_opportunities.missions) = 0 or o.missions && search_opportunities.missions)
      and (types is null or cardinality(types) = 0 or o.type = any(types))
      and (statuses is null or cardinality(statuses) = 0 or o.status = any(statuses))
      and (sources is null or cardinality(sources) = 0 or o.source = any(sources))
      and (coalesce(min_eur, 0) = 0 or (o.amount_known and o.currency = 'EUR' and o.amount >= min_eur))
      -- Rows not yet assessed count as 'check'.
      and (eligibility_levels is null or cardinality(eligibility_levels) = 0 or coalesce(o.kiron_eligibility, 'check') = any(eligibility_levels))
      -- Deadlines can pass between refreshes.
      and (statuses is null or cardinality(statuses) = 0 or 'Closed' = any(statuses) or o.deadline is null or o.deadline >= current_date)
  ), page as (
    select * from matched
    order by rank desc, overlap desc,
      case coalesce(kiron_eligibility, 'check') when 'eligible' then 0 when 'check' then 1 else 2 end,
      case status when 'Open' then 0 when 'Upcoming' then 1 else 2 end,
      deadline asc nulls last
    limit least(greatest(coalesce(max_rows, 300), 1), 500)
  )
  select jsonb_build_object(
    'total', (select count(*) from matched),
    'rows', coalesce((select jsonb_agg(to_jsonb(page) - 'fts' - 'rank' - 'overlap') from page), '[]'::jsonb)
  );
$$;

grant execute on function public.prefix_tsquery(text) to anon, authenticated, service_role;
grant execute on function public.search_opportunities(text, text[], text[], text[], text[], text[], numeric, text[], integer, text[]) to anon, authenticated, service_role;

-- Prevents two refreshes of the same source from running at once.
create or replace function public.acquire_source_refresh(source_name text, min_interval_minutes integer default 0)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  update public.source_status
     set lease_until = now() + interval '15 minutes'
   where source = source_name
     and (lease_until is null or lease_until < now())
     and (refreshed_at is null or refreshed_at < now() - make_interval(mins => greatest(min_interval_minutes, 0)));
  return found;
end;
$$;

revoke all on function public.acquire_source_refresh(text, integer) from public, anon, authenticated;
grant execute on function public.acquire_source_refresh(text, integer) to service_role;
