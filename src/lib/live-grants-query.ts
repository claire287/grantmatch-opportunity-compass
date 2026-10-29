import { queryOptions } from "@tanstack/react-query";
import { getOfficialFunding } from "./live-grants.functions";

export const officialFundingQuery = queryOptions({
  queryKey: ["official-funding"], queryFn: () => getOfficialFunding(),
  staleTime: 15 * 60 * 1000, refetchInterval: 15 * 60 * 1000, retry: false,
});