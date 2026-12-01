// Can a Germany-based nonprofit (Kiron Open Higher Education, Berlin) apply?
// A rule-based check from each source's rules and the listing's own text. It catches the common
// cases — U.S.-only federal grants, calls limited to UK/other-country organisations, EU calls open
// to Member States — but it is a filter, not a legal eligibility decision.
import type { Grant } from "./grants";

export type EligibilityLevel = "eligible" | "check" | "ineligible";
export interface Eligibility { level: EligibilityLevel; reason: string }

export const APPLICANT_DESCRIPTION = "a nonprofit based in Germany (Kiron, Berlin)";

const lower = (s: string | undefined) => (s ?? "").toLowerCase();

// ---- Countries and places -------------------------------------------------------------------

/** Places that include Germany (an applicant from Germany is in scope). */
const INCLUDES_GERMANY = /\b(germany|german|deutschland|berlin|eu member states?|member states of the (eu|european union)|european union|eu countries|erasmus\+ programme countries|eu-wide|europe-wide|pan-european|across europe|european countries|worldwide|global(ly)?|international(ly)?|any country|all countries|no geographic restriction)\b/;

/** Countries and cities other than Germany, as written in titles ("… – Kenya", "(UK)", "in London"). */
const OTHER_PLACES: [RegExp, string][] = [
  [/\b(uk|u\.k\.|united kingdom|britain|british|england|english|scotland|scottish|wales|welsh|northern ireland|london|manchester|birmingham|glasgow|edinburgh|bristol|leeds|liverpool)\b/, "the UK"],
  [/\b(us|u\.s\.|usa|u\.s\.a\.|united state\w*|american|new york|california|texas|chicago)\b/, "the United States"],
  [/\b(canada|canadian|ontario|quebec|toronto|vancouver|british columbia|alberta)\b/, "Canada"],
  [/\b(australia|australian|new zealand|aotearoa)\b/, "Australia/New Zealand"],
  [/\b(ireland|irish|dublin)\b/, "Ireland"],
  [/\b(india|indian|pakistan|bangladesh|nepal|sri lanka|bhutan|maldives|afghanistan)\b/, "South Asia"],
  [/\b(philippines|indonesia|vietnam|cambodia|laos|myanmar|thailand|malaysia|timor-leste|mongolia|china|japan|korea|singapore|taiwan|papua new guinea|solomon islands|vanuatu|fiji|samoa|tonga|kiribati|tuvalu|nauru|pacific islands?|asia-pacific)\b/, "an Asia-Pacific country"],
  [/\b(nigeria|kenya|uganda|tanzania|ethiopia|ghana|rwanda|south africa|zambia|zimbabwe|malawi|mozambique|cameroon|senegal|mali|niger|burkina faso|sierra leone|liberia|somalia|sudan|south sudan|chad|benin|togo|gabon|(?<!new )guinea|côte d'ivoire|ivory coast|madagascar|namibia|botswana|lesotho|eswatini|angola|drc|democratic republic of (the )?congo|congo|burundi|eritrea|djibouti|mauritania|gambia|cabo verde)\b/, "an African country"],
  [/\b(jordan|lebanon|syria|iraq|yemen|palestine|gaza|west bank|egypt|libya|tunisia|morocco|algeria|iran|türkiye|turkey|israel)\b/, "a Middle East / North Africa country"],
  [/\b(saudi arabia|saudi|united arab emirates|uae|qatar|kuwait|bahrain|oman)\b/, "a Gulf country"],
  [/\b(mexico|guatemala|honduras|el salvador|nicaragua|costa rica|panama|colombia|venezuela|ecuador|peru|bolivia|brazil|argentina|chile|paraguay|uruguay|haiti|dominican republic|jamaica|trinidad|tobago|barbados|bahamas|guyana|suriname|belize|cuba|caribbean|latin america)\b/, "a Latin America / Caribbean country"],
  [/\b(ukraine|ukrainian|moldova|georgia|armenia|azerbaijan|belarus|kazakhstan|kyrgyzstan|tajikistan|uzbekistan|turkmenistan|serbia|bosnia|albania|kosovo|north macedonia|montenegro|western balkans)\b/, "a non-EU European / Central Asian country"],
  [/\b(france|french|italy|italian|spain|spanish|portugal|greece|greek|poland|polish|netherlands|dutch|belgium|austria|austrian|switzerland|swiss|sweden|swedish|norway|denmark|danish|finland|finnish|czech|slovakia|hungary|romania|bulgaria|croatia|slovenia|estonia|latvia|lithuania|luxembourg|malta|cyprus|iceland)\b/, "another European country"],
];

/** Wording that limits applicants to organisations from a place, rather than projects in it. */
const LOCAL_ONLY = /\b(based in|registered in|registered (charit(y|ies)|organi[sz]ations?) in|incorporated in|headquartered in|local (organi[sz]ations?|ngos?|cso|csos|civil society|groups?|partners)|locally[- ]based|community[- ]based organi[sz]ations? in|(?:uk|us|u\.s\.)-based|uk[- ]registered|registered (uk )?charit(y|ies)|charities in|residents? of|citizens? of|nationals of|domestic (organi[sz]ations?|nonprofits?)|operating in the uk|within the uk)\b/;

/** "for Egyptian SMEs", "South African civil society organisations": applicants from that country. */
const NATIONALITY_ORGS = /\b(egyptian|south african|kenyan|nigerian|ugandan|ghanaian|ethiopian|rwandan|indian|pakistani|bangladeshi|nepali|sri lankan|filipino|indonesian|vietnamese|cambodian|ukrainian|moldovan|georgian|armenian|jordanian|lebanese|iraqi|syrian|palestinian|turkish|moroccan|tunisian|african|latin american|caribbean) (smes|civil society|csos?|ngos?|organi[sz]ations?|journalists|youth|women|startups|entrepreneurs|communities|nationals)\b/;

/** Schemes that fund only organisations in the host country. */
const LOCAL_SCHEMES = /\b(canada fund for local initiatives|cfli|direct aid program|head of mission (gender equality )?fund|ambassador'?s? (special self-help|small grants?|fund)|embassy small grants|small grants? (programme|program) of the (embassy|high commission)|community foundation|lottery (community )?fund|national lottery)\b/;

function otherPlace(text: string): string | undefined {
  return OTHER_PLACES.find(([re]) => re.test(text))?.[1];
}

// ---- Per source ----------------------------------------------------------------------------

function euPortal(g: Grant): Eligibility {
  const t = lower(`${g.name} ${g.programme} ${g.eligibility} ${g.description}`);
  if (g.programme === "Technical Support Instrument") return { level: "ineligible", reason: "Technical Support Instrument calls are for EU Member State public authorities." };
  if (/only (eu )?member state (public )?authorities|applicants must be (national )?public authorities/.test(t)) return { level: "ineligible", reason: "Limited to public authorities." };
  // EU prizes (e.g. the EIC Prize for Women Innovators) are entered by individuals, not organisations.
  if (/-PRIZE-/i.test(g.id) || /\bprize\b|\b(women|rising) (leadership|innovators) category\b/.test(lower(g.name))) {
    return { level: "ineligible", reason: "An EU prize entered by individuals (e.g. women founders), not a grant for organisations." };
  }
  if (g.funder.includes("cascade")) return { level: "check", reason: "Cascade funding: an EU-funded project sets its own applicant rules. Check the open call." };
  if (g.region === "Global" || /global europe|ndici|europeaid/.test(t)) {
    return { level: "check", reason: "EU external-action call: these often require applicants or lead partners established in the partner country. Check the guidelines." };
  }
  return { level: "eligible", reason: "EU call: organisations in EU Member States, including Germany, are generally eligible. Each call sets its own applicant types." };
}

function germanFederal(_g: Grant): Eligibility {
  return { level: "eligible", reason: "German federal call: open to organisations based in Germany. Check the applicant types (many target research institutions or companies)." };
}

/** Grants.gov awards are for U.S. applicants unless the notice says non-U.S. organisations may apply. */
export function grantsGov(g: Grant): Eligibility {
  const t = lower(g.eligibility);
  const mission = /^u\.s\. mission to (.+)$/i.exec(g.funder.trim())?.[1];
  if (mission) {
    if (/germany/i.test(mission)) return { level: "check", reason: "U.S. Embassy programme in Germany: German organisations can usually apply. Check the notice." };
    if (/\babroad\b|third[- ]country|any country|worldwide/.test(t)) return { level: "check", reason: `U.S. Embassy programme (${mission}) that also accepts organisations abroad. Check the notice.` };
    return { level: "ineligible", reason: `U.S. Embassy programme for organisations in ${mission} (or the U.S.).` };
  }
  const foreignMention = /non-?domestic|foreign (entit|organi[sz]ation|institution|non-?profit|ngo|applicant|public entit|governments?)|non-u\.?s\.? (entit|organi[sz]ation|institution|non-?profit|ngo|applicant)|public international organi[sz]ation|international (non-?profit|ngos?|organi[sz]ations?)|organi[sz]ations? (located|based) (outside|abroad)|outside (of )?the (united states|u\.s\.)/;
  const foreignExcluded = /(non-?domestic|foreign|non-u\.?s\.?)[^.;]{0,120}(are not|is not|not|will not be)\s+(eligible|allowed|permitted|considered|reviewed|funded)|(not eligible|ineligible|not allowed|excluded|do not include|will not be (considered|reviewed))[^.;]{0,120}(non-?domestic|foreign|non-u\.?s\.?)|must be (a )?(u\.?s\.?|united states|domestic)[- ]based|must be (located|incorporated|organized) in the (united states|u\.s\.)|funding only to u\.?s\.? (institutions|organi[sz]ations)|no[- ]exchange[- ]of[- ]funds|may collaborate[^.;]{0,80}(may not|cannot|will not) receive/;
  // U.S. research agencies fund research institutions (and mostly U.S. ones); Kiron is a nonprofit
  // education provider, so these are not realistic even when foreign institutions are allowed.
  const RESEARCH_FUNDERS = /\b(national institutes of health|nih\b|national cancer institute|nasa|national aeronautics|dept of the army|department of the army|army|navy|air force|darpa|department of (war|defense)|dod\b|washington headquarters services|food and drug administration|national science foundation|noaa|national oceanic|department of energy|national institute of food and agriculture|centers for disease control|agency for healthcare research|office of the national coordinator|national institute of standards)\b/i;
  if (RESEARCH_FUNDERS.test(g.funder)) return { level: "ineligible", reason: "U.S. federal research funding for research institutions, not a fit for a nonprofit education provider." };
  if (US_PERSONS_ONLY.test(t) || /\b(individuals who are )?u\.?s\.? citizens, nationals, or permanent residents\b/.test(t) && !foreignMention.test(t)) return { level: "ineligible", reason: "Only for U.S. citizens, nationals or residents." };
  if (!t.trim() || t.startsWith("see official notice")) return { level: "ineligible", reason: "U.S. federal grant with no stated eligibility for non-U.S. organisations." };
  if (foreignExcluded.test(t)) return { level: "ineligible", reason: "The notice says foreign (non-U.S.) organisations are not eligible." };
  if (foreignMention.test(t)) return { level: "check", reason: "The notice mentions non-U.S. or international organisations. Read the eligibility section: some only allow them as partners." };
  return { level: "ineligible", reason: "U.S. federal grant: eligibility is limited to U.S. organisations (no foreign eligibility stated)." };
}

/** High-income countries whose national funding schemes are for organisations registered there. */
const NATIONAL_SCHEME_PLACES = new Set(["the UK", "the United States", "Canada", "Australia/New Zealand", "Ireland", "another European country"]);

/** Calls for individual people (students, researchers, artists), which an organisation can't apply to. */
const FOR_INDIVIDUALS = /\b(hackathons?|investigator grants?|scholarships?|fellowships?|personnel awards?|doctoral|postdoctoral|phd|master['’]?s|(teaching|achievement|memorial|excellence) awards?|mentorship program(me)? for|travel grants?|competition|contest|photo(graphy)?|quiz|prize|nominations?|award for (excellence|young|emerging|outstanding)|(emerging|young) (leader|achiever|innovator)s? award|mentor award|work scholarships|for (individual )?(artists|students|journalists|writers|researchers|scholars)|(film|journalism|writing|book|photo|art|music) (fund )?(awards?|grants?|prizes?))\b/;

/**
 * fundsforNGOs also publishes articles (how-tos, case studies, lists of funders, questions). These
 * aren't calls anyone can apply to. Real calls are usually titled "Call for…", "Apply now…", "… Grant".
 */
export function isArticle(name: string): boolean {
  const t = name.toLowerCase().replace(/[’‘]/g, "'").trim();
  if (/^(call for|calls for|apply now|applications? (are )?(now )?open|open call|request for|rfp|cfas?|cfps?|nominations open|accepting applications|grants? (available|for)|funding (available|for))\b/.test(t)) return false;
  return /\?\s*$/.test(t) // questions
    || /^\d+\s+\w/.test(t) // "7 Community Foundations…", "10 Questions…"
    || /^(top \d+|top grants|how to|tips for|guide to|explore\b|discover\b|open doors to funding|list of|meet the|the farmer|after the|before the|before you|a year after|what |why |who |where |which |when |your |the grant is|a donor|lessons|inside |profile:)/.test(t)
    || /\b(cheat sheet|checklist|case study|questions to ask|step[- ]by[- ]step|explained|a guide|toolkit|webinar|online event|info(rmation)? (day|session)|q&a|interview with|lessons from|what (donors|funders) want|field diary|diary|stories? of|behind the)\b/.test(t);
}

/** Calls only for U.S. citizens or residents (individuals), which Kiron can't apply to. */
const US_PERSONS_ONLY = /\b(must be (a )?(u\.?s\.?|united states) (citizen|national|resident)s?|(open|limited|restricted) (only )?to (u\.?s\.?|united states) (citizens|nationals|residents)|(u\.?s\.?|united states) citizenship (is )?required|applicants must be (u\.?s\.?|united states) (citizens|nationals|permanent residents))\b/;

/** Aggregator listings: judged from the title and excerpt. */
export function listing(g: Grant): Eligibility {
  const title = lower(g.name);
  const text = lower(`${g.name} ${g.description} ${g.eligibility}`);
  // The place a call is for is usually after the last dash or in brackets: "… – Kenya", "… (UK)".
  const placePart = /\(([^)]+)\)\s*$/.exec(title)?.[1] ?? /\s[–-]\s([^–-]+)$/.exec(title)?.[1] ?? "";
  const placeInBrackets = otherPlace(placePart);
  const named = placeInBrackets ?? otherPlace(title);
  const germany = /\b(germany|deutschland|berlin|german organi[sz]ations?)\b/.test(placePart || text);

  if (US_PERSONS_ONLY.test(text)) return { level: "ineligible", reason: "Only for U.S. citizens or residents." };
  if (FOR_INDIVIDUALS.test(title)) return { level: "ineligible", reason: "For individuals (scholarship, fellowship, award or competition), not organisations." };
  if (LOCAL_SCHEMES.test(text)) return { level: "ineligible", reason: `Funds only organisations in the host country${named ? ` (${named})` : ""}.` };
  if (isArticle(g.name)) return { level: "ineligible", reason: "An article or roundup, not a funding call Kiron can apply to." };
  const nationality = NATIONALITY_ORGS.exec(title);
  if (nationality && !germany) return { level: "ineligible", reason: `For ${g.name.slice(nationality.index, nationality.index + nationality[0].length)} only.` };
  if (germany) return { level: "eligible", reason: "The listing names Germany among eligible countries. Confirm on the funder's page." };
  // A country named as the call's place ("… (UK)", "… – Finland") decides, even if the title says "international".
  if (placeInBrackets && NATIONAL_SCHEME_PLACES.has(placeInBrackets)) return { level: "ineligible", reason: `For organisations in ${placeInBrackets === "another European country" ? placePart.trim().replace(/^\w/, (c) => c.toUpperCase()) : placeInBrackets}.` };
  if (named && !INCLUDES_GERMANY.test(text)) {
    if (LOCAL_ONLY.test(text) || NATIONAL_SCHEME_PLACES.has(named)) return { level: "ineligible", reason: `For organisations in ${named}.` };
    // Kiron has run programmes in the Middle East, so calls there are worth a look; elsewhere a
    // country-specific call is in practice for organisations based or working in that country.
    if (named === "a Middle East / North Africa country") return { level: "check", reason: `Listed for ${named}: usually limited to organisations based or working there. Check if Kiron's programmes there qualify.` };
    return { level: "ineligible", reason: `For organisations based or working in ${named}, not Germany.` };
  }
  // A country in the title decides unless the text says international organisations may apply.
  const titlePlace = otherPlace(title);
  const internationalApplicants = /\b(international (ngos?|organi[sz]ations?|applicants|non-?profits)|organi[sz]ations? from any country|foreign (ngos?|organi[sz]ations?)) (are |is )?(eligible|welcome|may apply|can apply)/.test(text);
  if (titlePlace && titlePlace !== "a Middle East / North Africa country" && !internationalApplicants) return { level: "ineligible", reason: `For ${titlePlace}; the listing doesn't say organisations from Germany can apply.` };
  if (named) return { level: "check", reason: `Focus on ${named}, but the listing mentions international applicants. Check eligible countries.` };
  if (INCLUDES_GERMANY.test(text)) return { level: "check", reason: "Listed as international or Europe-wide. Confirm eligible countries on the funder's page." };
  return { level: "check", reason: "Eligible countries aren't stated in the listing. Check the funder's page." };
}

// ---- Who the call is for --------------------------------------------------------------------

/** Kiron works only with adults (18+). Calls for children, pupils or schools are not relevant. */
const CHILDREN_TITLE = /\b(children|child|childhood|kids|pupils?|schoolchildren|school ?children|kindergartens?|pre-?school|pre-?primary|primary (education|schools?|pupils?)|elementary (education|schools?)|early (childhood|years|learning)|k-?12|secondary (schools?|students|pupils)|high[- ]schools?|school education|schools? (sector|pupils|students|teachers|leaders)|under[- ]18s?|minors|adolescents?|teenagers?|schüler\w*|schulen|grundschul\w*|kita\w*|kindergärten|kinder(?:n)?|jugendliche[nr]?|frühkindlich\w*)\b/;
/** In the summary only unambiguous wording counts ("women and children" alone does not). */
const CHILDREN_BODY = /\b(pre-?primary|primary (education|schools?)|early childhood (education|care|development)|k-?12|kindergartens?|aged (under|below) 18|under the age of 18|(children|pupils) aged \d|schulkinder|grundschul\w*|frühkindliche bildung)\b/;

export function forMinors(g: Pick<Grant, "name" | "description">): boolean {
  return CHILDREN_TITLE.test(lower(g.name)) || CHILDREN_BODY.test(lower(g.description));
}

/**
 * Calls that require a consortium of partner organisations (common in EU programmes). This is a
 * flag shown on the grant, not a reason to hide it. Returns a short reason, or null.
 */
export function needsConsortium(g: Pick<Grant, "id" | "name" | "description" | "eligibility" | "programme">): string | null {
  const t = lower(`${g.name} ${g.description} ${g.eligibility}`);
  if (/\b(consortium|consortia|partnership of at least|at least (two|three|four|2|3|4) (independent )?(legal entities|organi[sz]ations|partners|applicants|institutions)|minimum of (two|three|four|2|3|4) (partners|organi[sz]ations|countries)|from at least (two|three|four|2|3|4) (different )?(eu )?(member states|countries)|verbundvorhaben|verbundprojekt)\b/.test(t)) {
    return "The call text asks for a consortium of partner organisations.";
  }
  const id = g.id.toUpperCase();
  if (/^EU-HORIZON-.*-(RIA|IA)\b/.test(id) || /^EU-HORIZON-.*-(RIA|IA)$/.test(id)) return "Horizon Europe research and innovation actions usually need at least three partners from three countries.";
  if (/^EU-ERASMUS-.*-(PCOOP|PI-ALL|CBHE|EMJM|PI-FWD|PEX|LS-COOP)/.test(id)) return "Erasmus+ cooperation projects usually need partners from several countries.";
  if (/^EU-(INTERREG|CERV-.*-NET|AMIF-.*-TF)/.test(id)) return "Usually needs partners from several countries.";
  return null;
}

/** Foundations directory entries were checked by hand: a Germany-based nonprofit can apply. */
function foundationEntry(g: Grant): Eligibility {
  return { level: "eligible", reason: g.eligibility || "Open to nonprofits based in Germany. Confirm on the foundation's page." };
}

export function assessEligibility(g: Grant): Eligibility {
  if (g.source === "demo") return { level: "check", reason: "Fictional example." };
  if (g.source === "user") return { level: "check", reason: "Added by your team. Eligibility not checked automatically." };
  if (forMinors(g)) return { level: "ineligible", reason: "For children, pupils or schools; Kiron works with adults (18+)." };
  // Team uploads are judged from their own text, like listings; unclear ones stay "check".
  if (g.source === "team") return listing(g);
  const id = g.id;
  if (id.startsWith("fd-")) return foundationEntry(g);
  if (id.startsWith("eu-")) return euPortal(g);
  if (id.startsWith("de-")) return germanFederal(g);
  if (id.startsWith("gov-")) return grantsGov(g);
  return listing(g);
}

export const ELIGIBILITY_LABELS: Record<EligibilityLevel, string> = {
  eligible: "Kiron can apply",
  check: "Check eligibility",
  ineligible: "Not for Kiron",
};
