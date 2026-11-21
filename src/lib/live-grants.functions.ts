import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const list = z.array(z.string().max(80)).max(20).optional();
const searchInput = z.object({
  q: z.string().max(200).optional(),
  regions: list, missions: list, types: list, statuses: list,
  sources: z.array(z.enum(["grants.gov", "eu-portal", "de-bund", "fundsforngos", "foundations", "ai-search"])).max(6).optional(),
  minEur: z.number().min(0).max(1e10).optional(),
  preferMissions: list,
  limit: z.number().int().min(1).max(500).optional(),
  eligibility: z.array(z.enum(["eligible", "check", "ineligible"])).max(3).optional(),
});
export type FundingSearchInput = z.infer<typeof searchInput>;

export const searchOfficialFunding = createServerFn({ method: "GET" })
  .inputValidator((input: FundingSearchInput) => searchInput.parse(input))
  .handler(async ({ data }) => {
    const { searchFunding } = await import("./live-grants.server");
    return searchFunding(data);
  });

export const getOfficialFundingByIds = createServerFn({ method: "GET" })
  .inputValidator((input: { ids: string[] }) => z.object({ ids: z.array(z.string().max(200)).max(500) }).parse(input))
  .handler(async ({ data }) => {
    const { fundingByIds } = await import("./live-grants.server");
    return fundingByIds(data.ids);
  });

export const getFundingSources = createServerFn({ method: "GET" }).handler(async () => {
  const { sourceStatuses } = await import("./live-grants.server");
  return sourceStatuses();
});

export const getRecentlyOpened = createServerFn({ method: "GET" }).handler(async () => {
  const { recentlyOpened } = await import("./live-grants.server");
  return recentlyOpened();
});
