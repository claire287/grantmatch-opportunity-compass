CREATE TABLE public.funding_cache (
 source text PRIMARY KEY,
 grants jsonb NOT NULL DEFAULT '[]'::jsonb,
 refreshed_at timestamptz,
 lease_until timestamptz,
 last_error text
);
GRANT SELECT ON public.funding_cache TO anon, authenticated;
GRANT ALL ON public.funding_cache TO service_role;
ALTER TABLE public.funding_cache ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public official funding cache" ON public.funding_cache FOR SELECT TO anon, authenticated USING (source = 'grants.gov');
CREATE FUNCTION public.acquire_funding_refresh() RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE acquired boolean;
BEGIN
 INSERT INTO public.funding_cache(source) VALUES ('grants.gov') ON CONFLICT DO NOTHING;
 UPDATE public.funding_cache SET lease_until = now() + interval '3 minutes'
 WHERE source = 'grants.gov' AND (lease_until IS NULL OR lease_until < now())
 AND (refreshed_at IS NULL OR refreshed_at < now() - interval '24 hours')
 AND (last_error IS NULL OR lease_until < now() - interval '1 hour');
 acquired := FOUND;
 RETURN acquired;
END;
$$;
REVOKE ALL ON FUNCTION public.acquire_funding_refresh() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.acquire_funding_refresh() TO service_role;