// Foundations directory: private and lottery foundations that accept applications from Germany-based
// nonprofits for education, integration or social-inclusion work. Unlike the live sources these don't
// have one deadline: most take applications year-round or in regular rounds. Each entry was checked
// by hand against the funder's own pages or published guidelines (see `checked`); the app shows that
// date and asks the team to confirm details on the funder's page. Add or update entries here.
import type { Grant } from "../grants";
import { inferMissions } from "../live-grants";

export const DIRECTORY_CHECKED = "2026-11-21";

interface Entry {
  id: string;
  name: string;
  funder: string;
  url: string;
  region: "Europe" | "Global";
  /** Largest typical grant in EUR (or USD when currency is USD); 0 when not published. */
  amount: number;
  currency?: "EUR" | "USD";
  /** How and when to apply. */
  howToApply: string;
  /** Who can apply and any key conditions. */
  eligibility: string;
  description: string;
}

const ENTRIES: Entry[] = [
  {
    id: "fd-postcode-lotterie",
    name: "Deutsche Postcode Lotterie – project funding (equal opportunities & social cohesion)",
    funder: "Deutsche Postcode Lotterie",
    url: "https://www.postcode-lotterie.de/projekte/interessensbekundung",
    region: "Europe", amount: 250000,
    howToApply: "Regular funding rounds with published submission windows; grant bands up to €30,000, €30,001–100,000 and €100,001–250,000.",
    eligibility: "Tax-exempt nonprofit organisations based in Germany. At least 20% own funds or in-kind contribution required.",
    description: "Funds model projects with lasting impact in the areas of equal opportunities (Chancengleichheit), social cohesion and nature. Equal-opportunity projects for disadvantaged groups, including refugees and migrants, fit the 'Mensch' strand. Check the current round's guidelines and dates.",
  },
  {
    id: "fd-lotto-stiftung-berlin",
    name: "LOTTO-Stiftung Berlin (DKLB) – project and institutional grants",
    funder: "Stiftung Deutsche Klassenlotterie Berlin (LOTTO-Stiftung Berlin)",
    url: "https://www.lotto-stiftung-berlin.de/",
    region: "Europe", amount: 0,
    howToApply: "Applications accepted year-round in writing; apply about 9 months before the project starts. The Board of Trustees decides several times a year.",
    eligibility: "Nonprofit organisations with projects that benefit Berlin (Kiron is based in Berlin).",
    description: "Supports charitable projects in Berlin in social affairs, education, integration, culture, youth and sport. Recent awards include integration projects for refugees in Berlin.",
  },
  {
    id: "fd-avery-dennison",
    name: "Avery Dennison Foundation – Education Access grants",
    funder: "Avery Dennison Foundation",
    url: "https://www.averydennison.com/en/home/company/avery-dennison-foundation/grantmaking.html",
    region: "Global", amount: 100000, currency: "USD",
    howToApply: "Requests accepted year-round with quarterly decisions: create a profile and submit an eligibility form; a full proposal is by invitation. The portal has been paused at times, so check that it is open.",
    eligibility: "Nonprofits worldwide (most grantees are outside the U.S.). Grants typically $50,000–100,000.",
    description: "Impact area Education Access: reducing barriers to primary, secondary, post-secondary and vocational education for marginalised communities, with priority for women and girls. Trust-based grantmaking.",
  },
  {
    id: "fd-beisheim",
    name: "Beisheim Stiftung – education project funding",
    funder: "Prof. Otto Beisheim Stiftung",
    url: "https://www.beisheim-stiftung.com/",
    region: "Europe", amount: 0,
    howToApply: "Online applications can be submitted at any time.",
    eligibility: "Nonprofit organisations; projects in education, health, culture or sport with measurable impact.",
    description: "Impact-oriented, partnership-based funding for innovative projects that help people develop their potential and take an active role in society, in education, health, culture and sport.",
  },
  {
    id: "fd-software-ag-stiftung",
    name: "Software AG Stiftung – education project funding",
    funder: "Software AG Stiftung (SAGST)",
    url: "https://www.sagst.de/",
    region: "Europe", amount: 0,
    howToApply: "Send a short preliminary enquiry first; a full application follows if the project fits. Year-round.",
    eligibility: "Nonprofit associations, companies and initiatives with defined projects; mainly in Germany.",
    description: "Funds defined projects in education, child and youth welfare, help for people with disabilities, care for the elderly, and nature. Check that an adult-education project fits the current priorities.",
  },
  {
    id: "fd-deutsche-bank-stiftung",
    name: "Deutsche Bank Stiftung – education and social projects",
    funder: "Deutsche Bank Stiftung",
    url: "https://www.deutsche-bank-stiftung.de/",
    region: "Europe", amount: 0,
    howToApply: "Apply through the online application form on the foundation's website.",
    eligibility: "Nonprofit institutions in Germany (e.g. e.V., gGmbH, foundations).",
    description: "Supports projects in Germany that develop the potential of young people, open up cultural experiences and connect different social groups, in culture, education and social affairs.",
  },
  {
    id: "fd-robert-bosch-stiftung",
    name: "Robert Bosch Stiftung – project funding (migration, education, democracy)",
    funder: "Robert Bosch Stiftung",
    url: "https://www.bosch-stiftung.de/",
    region: "Europe", amount: 0,
    howToApply: "Submit a project idea first; if it fits, the foundation invites a full project application. Some programmes run their own calls.",
    eligibility: "Nonprofit organisations; check each programme's applicant rules.",
    description: "Works on migration and integration, education, health, democracy and global issues. Funds projects that fit its current strategic focus areas.",
  },
  {
    id: "fd-klaus-tschira",
    name: "Klaus Tschira Stiftung – Innovative Education (STEM)",
    funder: "Klaus Tschira Stiftung",
    url: "https://klaus-tschira-stiftung.de/?p=8619",
    region: "Europe", amount: 0,
    howToApply: "Send a short application by e-mail with proof of nonprofit status. Projects can start 8 months after applying at the earliest.",
    eligibility: "Nonprofit organisations and researchers working on STEM (MINT) education.",
    description: "Funding line for innovative projects and research in STEM education, including digital skills. Fits Kiron's digital and tech learning tracks rather than refugee support in general.",
  },
];

export function foundationGrants(fetchedAt: string): Grant[] {
  return ENTRIES.map((e) => ({
    id: e.id,
    name: e.name,
    funder: e.funder,
    programme: "Foundations directory",
    region: e.region,
    missions: inferMissions(e.name, e.description, e.description),
    type: "Foundation",
    amount: e.amount,
    amountKnown: e.amount > 0,
    currency: e.currency ?? "EUR",
    status: "Open",
    deadline: "Rolling",
    url: e.url,
    eligibility: e.eligibility,
    description: `${e.description} How to apply: ${e.howToApply} (Directory entry checked ${DIRECTORY_CHECKED}.)`,
    source: "official",
    fetchedAt,
  }));
}
