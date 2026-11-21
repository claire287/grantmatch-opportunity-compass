import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import { getFundingSources, getOfficialFundingByIds, getRecentlyOpened, searchOfficialFunding, type FundingSearchInput } from "./live-grants.functions";

// The database is refreshed every 4 hours; the open dashboard re-checks every 15 minutes.
const RECHECK_MS = 15 * 60 * 1000;

export const officialSearchQuery = (input: FundingSearchInput) => queryOptions({
  queryKey: ["official-search", input],
  queryFn: () => searchOfficialFunding({ data: input }),
  staleTime: RECHECK_MS, refetchInterval: RECHECK_MS, retry: 1, placeholderData: keepPreviousData,
});

export const officialByIdsQuery = (ids: string[]) => queryOptions({
  queryKey: ["official-by-ids", [...ids].sort()],
  queryFn: () => getOfficialFundingByIds({ data: { ids } }),
  staleTime: RECHECK_MS, refetchInterval: RECHECK_MS, retry: 1, enabled: ids.length > 0,
});

export const fundingSourcesQuery = queryOptions({
  queryKey: ["funding-sources"], queryFn: () => getFundingSources(),
  staleTime: RECHECK_MS, refetchInterval: RECHECK_MS, retry: 1,
});

export const recentlyOpenedQuery = queryOptions({
  queryKey: ["recently-opened"], queryFn: () => getRecentlyOpened(),
  staleTime: RECHECK_MS, refetchInterval: RECHECK_MS, retry: 1,
});
