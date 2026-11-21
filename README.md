# GrantMatch Opportunity Compass

A grant discovery and tracking workspace for Kiron's fundraising team. People can search **live, official funding opportunities**, see a fit score against Kiron's programme profiles, save and compare grants, track applications, and set opening reminders.

## Where the grants come from

| Source | What it covers | How often |
| --- | --- | --- |
| [EU Funding & Tenders Portal](https://ec.europa.eu/info/funding-tenders/opportunities/portal/screen/home) | All open and forthcoming EU calls: Erasmus+, Horizon Europe, AMIF (asylum & migration), ESF+, CERV, Digital Europe, Global Europe (NDICI) and more. Organisations in Germany and other EU Member States are eligible for most of these. | Every 4 hours |
| [Grants.gov](https://www.grants.gov) | Every posted and forecasted U.S. federal grant and cooperative agreement. Mostly limited to U.S. applicants. | Every 4 hours |
| [Förderinfo Bund](https://www.foerderinfo.bund.de) | Official feed of new German federal funding announcements (Förderbekanntmachungen), with their application windows. In German. | Every 4 hours |
| [fundsforNGOs](https://www2.fundsforngos.org) | Free listing of open calls for NGOs from foundations, UN agencies, embassies and governments worldwide (its general feed, newest ~200 listings). An aggregator, so results are labelled "via fundsforNGOs · verify". | Every 4 hours |
| Foundations directory (`src/lib/sources/foundations.ts`) | Foundations that take applications from Germany-based nonprofits year-round or in regular rounds (e.g. Deutsche Postcode Lotterie, LOTTO-Stiftung Berlin, Avery Dennison Foundation, Beisheim, Robert Bosch). Checked by hand; each shows the date it was checked. Add or edit entries in that file. | Every 4 hours (static list) |
| AI web search (optional, off by default) | German, European, international and corporate foundations, Erasmus+ national agencies, national AMIF/ESF+ calls — funders without a public database. Labelled "Found by AI search · verify". | Once a day |

The first five sources are free. The AI web search uses the Claude API (paid, roughly $8–12/month at once a day; see below) and only runs when an `ANTHROPIC_API_KEY` secret is set. Every AI result must link to a page on a website the search actually returned, and closed calls are dropped. Fictional demo grants are clearly labelled and hidden by default.

How it works:

1. A scheduled GitHub Action (`.github/workflows/refresh-funding.yml`) runs `bun run refresh` every 4 hours.
2. That script (`scripts/refresh-funding.ts` → `src/lib/refresh.server.ts`) pulls every source into the `opportunities` table in Supabase.
3. The website searches that table in real time (full-text search across titles, funders, programmes and official summaries), with filters and profile-based ranking done in the database.

Each grant is also checked for whether **a Germany-based nonprofit (Kiron) can apply** (`src/lib/eligibility.ts`): EU calls and German federal calls are open to German organisations; U.S. federal grants only when the notice says foreign organisations may apply; listings limited to another country (e.g. UK- or U.S.-only; calls in the Middle East stay visible to check), to public authorities, to individuals, or to children and schools (Kiron works with adults 18+) are marked "Not for Kiron" and hidden by default. Calls that need a consortium of partners are labelled "Partners needed" and can be hidden with a filter. It is a rule-based filter, so the app always says to confirm on the official page.

The fit score (out of 100) measures fit only. By default: mission fit 60, funding size 20, "funder Kiron already knows" 10 and similarity to Kiron's documents 10. The last two only count once the team adds a donor list and Kiron's documents; until then mission and funding are scaled up to 75 and 25. Eligibility and whether a call is open are **not** part of the score (ineligible calls are hidden; status is shown separately). The rules are in `src/lib/grants.ts`, and the app's breakdown and explanation are generated from them. "Best match" also mixes funder types (foundations, EU, government) so results aren't all one kind; switch this off under Filters.

**New & opening** lists calls whose official opening date was in the last 14 days, or that a source listed for the first time in that period, so Kiron can apply early (many funders review on a rolling basis), plus the grants you're watching.

Each refresh also prints a relevance report (top matches per profile and which words triggered each mission tag) in the GitHub Actions log.

---

## Setup (one time, about 20 minutes)

You need free accounts on **Supabase** (database) and **Vercel** (hosting). Your GitHub account runs the 4-hourly refresh.

### 1. Create the database

1. Go to [supabase.com](https://supabase.com) → **New project**. Pick a region in the EU (e.g. Frankfurt) and save the database password somewhere safe.
2. When it's ready, open **SQL Editor → New query**, paste the whole contents of [`supabase/schema.sql`](supabase/schema.sql), and click **Run**.
3. Open **Project Settings → API Keys** (or **API**) and copy three values:
   - **Project URL** (looks like `https://abcd1234.supabase.co`)
   - **Publishable key** (`sb_publishable_…`, or the older `anon` key)
   - **Secret key** (`sb_secret_…`, or the older `service_role` key). Keep this private.

### 2. Let GitHub run the refresh

1. In this GitHub repo: **Settings → Secrets and variables → Actions → New repository secret**. Add:
   - `SUPABASE_URL` = your Project URL
   - `SUPABASE_SERVICE_ROLE_KEY` = your Secret key
2. Merge the pull request into `main` (scheduled workflows only run from the default branch).
3. Go to **Actions → Refresh live funding → Run workflow** to fill the database now instead of waiting.
   - The first run loads all EU calls and all Grants.gov listings. Full Grants.gov details (summary, award ceiling, eligibility) are filled in 400 per run, so they're complete after the first day of scheduled runs. Run the workflow a few more times if you want them sooner.
   - Each run's log shows how many listings each source returned.

### 3. Put the website online

1. Go to [vercel.com](https://vercel.com) → **Add New → Project** → import `grantmatch-opportunity-compass`. Leave the build settings as detected.
2. Under **Environment Variables**, add (values from step 1):

   | Name | Value |
   | --- | --- |
   | `SUPABASE_URL` | Project URL |
   | `SUPABASE_PUBLISHABLE_KEY` | Publishable key |
   | `VITE_SUPABASE_URL` | Project URL |
   | `VITE_SUPABASE_PUBLISHABLE_KEY` | Publishable key |
   | `SUPABASE_SERVICE_ROLE_KEY` | Secret key |
   | `CRON_SECRET` | Any long random string (only needed for the manual refresh endpoint) |

3. Click **Deploy**. Vercel gives you a link like `grantmatch.vercel.app`, and you can add your own domain under **Settings → Domains**.

### Optional: turn on the daily AI web search

1. Create an account at [platform.claude.com](https://platform.claude.com) (the developer console, separate from claude.ai).
2. **Billing**: add prepaid credit (e.g. $10–20). Under **Limits**, set a monthly spend limit so it can never cost more than you choose.
3. **API Keys → Create key**, and copy it.
4. In GitHub: **Settings → Secrets and variables → Actions → New repository secret**, name `ANTHROPIC_API_KEY`, paste the key.

The next scheduled refresh picks it up. It runs ~8 themed searches once a day (about 24 web searches). Web search costs $10 per 1,000 searches plus a small amount for reading results with Claude Haiku. To stop it, delete the secret.

### 4. Leave Lovable

In Lovable, open the project's GitHub settings and **disconnect** the repository so Lovable stops syncing. You can unpublish the old `lovable.app` site once the new one is live.

### 5. Set up the team workspace (accounts, uploads, profiles, writing helper)

1. In Supabase → **SQL Editor**, paste the whole of `supabase/schema.sql` again and click **Run**. It is safe to run more than once and keeps existing data.
2. Supabase → **Authentication → Sign In / Providers**: turn **off** "Allow new users to sign up", so only people you add can sign in.
3. Supabase → **Authentication → Users → Add user → Create new user**: enter the person's email and a password, tick **Auto Confirm User**. Send them the password yourself. Remove a user there to take away access.

Signed-in team members get four extra pages, shared across the whole team:

- **Applications** – the application helper. Pick a grant, choose a document type (letter of interest, concept note, answers to questions, etc.), paste the funder's instructions and optionally Kiron's own draft. It finds word/character/page limits and questions, builds a checklist and a ready prompt to paste into Claude.ai (free; no API key), then checks the result against the limits and questions. Drafts are saved for the team.
- **Documents** – upload a funding call (PDF/Word/text: fields are suggested for review, then it becomes a "team" grant scored like the others), Kiron's own materials (their key terms feed the similarity part of the fit score and the helper's background passages), or a spreadsheet of grants (.xlsx/.csv). Scanned PDFs and old .doc/.xls files can't be read.
- **Profiles** – create matching profiles from missions plus your own keywords.
- **Score settings** – change the weights of the fit score (always rescaled to 100) with a live preview; get a suggested set of weights for what the team needs right now, or copy a prompt to ask Claude.ai and paste its answer back; and keep Kiron's list of past and current donors (grants from them get a "Kiron funder" label and the donor points).

### Making the writing helper and weight suggestions automatic (optional, paid)

Today the writing helper and the weight advice build a prompt that someone pastes into Claude.ai, which keeps the tool free. To have the website write drafts itself, a developer would: (1) create an API key at console.anthropic.com and add billing (pay per use; a letter of interest costs a few cents); (2) add it to Vercel as an `ANTHROPIC_API_KEY` environment variable (never in the code); (3) add a server function next to `src/lib/live-grants.functions.ts` that sends the prompt from `buildPrompt` (`src/lib/application-helper.ts`) to the Claude API and returns the text, restricted to signed-in team members; and (4) add a "Write draft" button in `ApplicationHelper.tsx` that calls it and fills the draft box. The same key would also turn on the optional AI web search above.

---

## Local development

Requires [Bun](https://bun.sh).

```sh
bun install
cp .env.example .env   # then fill in your Supabase values
bun run dev            # http://localhost:8080
bun run test           # unit tests
bun run refresh        # pull fresh data into Supabase now (needs SUPABASE_SERVICE_ROLE_KEY)
```

## Manual refresh endpoint

`POST /api/public/refresh-funding` with header `Authorization: Bearer <CRON_SECRET>` runs a refresh from the website server. It skips any source refreshed in the last hour and reads fewer Grants.gov details per call, to stay within serverless time limits. The GitHub Action is the main scheduler.

## Project layout

- `src/lib/sources/` – one file per official source (fetching and mapping into the app's grant format)
- `src/lib/refresh.server.ts` – refresh orchestration, change detection and clean-up of closed listings
- `src/lib/live-grants.server.ts` – search and lookups used by the website
- `src/lib/grants.ts` – fit scoring (weights, caps, profiles), demo data, CSV import
- `src/lib/team.ts` – team sign-in and shared team data (settings, profiles, documents, team grants, drafts)
- `src/lib/document-import.ts`, `src/lib/kiron-terms.ts`, `src/lib/application-helper.ts` – reading uploads, key terms, and the writing helper (runs in the browser)
- `src/components/grantmatch/` – the dashboard UI
- `supabase/schema.sql` – database tables, search function and permissions
