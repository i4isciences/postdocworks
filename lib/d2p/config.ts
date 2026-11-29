// Service names and fixed choices. The newest decks (Oct 21-22, 2026) call the services
// Peerhello, Say hello and Landra. "Peerhello" is still waiting for counsel's name clearance,
// so every screen reads the names from here.
export const SERVICES = {
  matching: { name: "Peerhello", href: "/dashboard/peerhello" },
  travel: { name: "Landra", href: "/dashboard/landra" },
  eyewee: { name: "eyewee", href: "/dashboard/eyewee" },
} as const;
export const SAY_HELLO = "Say hello";
export const MEMBER_PRICE = "$5 a month";
/** eyewee asks in any 24 hours that fill the eye tint. This is eyewee's own allowance for each account. */
export const EYEWEE_USAGE_LIMIT = 20;

export const STAGES = [
  { code: "doc1", label: "Doc 1" },
  { code: "doc2", label: "Doc 2" },
  { code: "postdoc", label: "Postdoc" },
  { code: "faculty", label: "Faculty" },
];
export const stageLabel = (code: string) => STAGES.find((stage) => stage.code === code)?.label ?? "Member";

export const REACH = ["campus", "department", "city", "state", "country", "continent", "world"] as const;
export const CONTINENTS = ["Africa", "Antarctica", "Asia", "Europe", "North America", "Oceania", "South America"];
export const US_REGIONS = ["Northeast", "Midwest", "South", "West"];

export const POINT_RULES = [
  { kind: "profile_complete", label: "Profile complete", points: "20" },
  { kind: "session", label: "Say hello session (once per partner, both confirm)", points: "20 each" },
  { kind: "referral", label: "Referral (new member verified and active)", points: "25" },
  { kind: "endorsement", label: "Endorsement", points: "10" },
  { kind: "eyewee", label: "eyewee sessions (capped)", points: "5, up to 10" },
  { kind: "trip", label: "Completed trip (one counts)", points: "20" },
];

export const WHO = [["myself", "Myself"], ["family", "Family"], ["family_children", "Family with children"], ["parents", "Parents only"]];
export const WHEN = [["fixed", "Fixed dates"], ["range", "Dates range in mind"], ["last_minute", "Last minute"], ["planning", "Just planning"]];
export const WHERE = [["fixed", "Fixed location"], ["flexible", "Flexible location"], ["layover", "Layover preference"], ["airline", "Airline preference"]];
export const labelFor = (options: string[][], value: string) => options.find(([key]) => key === value)?.[1] ?? value;

// Airports, meeting points, walkthroughs and the safety video are the team's data in the database
// (supabase/migrations/202611290009_landra.sql). These names are for the Today card only.
export const AIRPORT_NAMES: Record<string, string> = { ORD: "Chicago O'Hare", STL: "St. Louis", DEL: "Delhi" };

// A licensed reviewer must re-verify every help line before launch.
export const HELP_LINES = "US 988 · Canada 988 · India Tele-MANAS 14416 · 911 or 112";
