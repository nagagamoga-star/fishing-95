/** Queensland east coast recreational rules, simplified. Checked 31 Dec 2026 against the two pages below. */
export const RULES_CHECKED = '31 Dec 2026';
export const RULE_LINKS = [
  ['Size and possession limits (tidal)', 'https://www.qld.gov.au/recreation/activities/boating-fishing/rec-fishing/rules/limits-tidal'],
  ['Closed seasons (tidal)', 'https://www.dpi.qld.gov.au/business-priorities/fisheries/closures/tidal/seasons'],
  ['Freshwater limits (not modelled here)', 'https://www.qld.gov.au/recreation/activities/boating-fishing/rec-fishing/rules/limits-fresh'],
] as const;
interface Rule { min?: number; max?: number; bag?: string; closed?: (d: Date) => boolean }
const md = (d: Date): number => (d.getMonth() + 1) * 100 + d.getDate();
const between = (d: Date, year: number, a: number, b: number): boolean => d.getFullYear() === year && md(d) >= a && md(d) <= b;
const reefClosure = (d: Date): boolean => between(d, 2026, 1008, 1012) || between(d, 2026, 1106, 1110) || between(d, 2027, 1026, 1030) || between(d, 2027, 1125, 1129);
const mackerelClosure = (d: Date): boolean => between(d, 2026, 1008, 1029) || between(d, 2026, 1106, 1127) || between(d, 2027, 1026, 1116) || between(d, 2027, 1125, 1216);
export const RULES: Record<string, Rule> = {
  Barramundi: { min: 58, max: 120, bag: '5 per person', closed: (d) => md(d) >= 1101 || md(d) <= 131 },
  'Mangrove Jack': { min: 35, bag: '5' }, 'Coral Trout': { min: 38, bag: '7 (all trout species)', closed: reefClosure },
  'Spanish Mackerel': { min: 75, bag: '1 per person', closed: mackerelClosure }, 'Golden Snapper': { min: 35, bag: '5' },
  'Giant Trevally': { bag: '20 (all trevally)' }, Bream: { min: 25, bag: '30 (combined breams)' }, 'Sand Whiting': { min: 23, bag: '30 (combined whitings)' },
  Flathead: { min: 40, max: 75, bag: '5 (dusky flathead figures)' }, 'Giant Queenfish': { min: 50, bag: '5' }, 'Red Emperor': { min: 55, bag: '5', closed: reefClosure },
};
export interface Verdict { keep: boolean; why: string }
export function mayKeep(name: string, cm: number, date: Date, fictional = false): Verdict {
  if (fictional) return { keep: false, why: 'Legends always go back.' };
  const r = RULES[name];
  if (!r) return { keep: true, why: 'No rule modelled for this fish. Check before keeping one for real.' };
  if (r.closed?.(date)) return { keep: false, why: `${name} is in a closed season: release it.` };
  if (r.min && cm < r.min) return { keep: false, why: `Under the ${r.min} cm minimum: release it.` };
  if (r.max && cm > r.max) return { keep: false, why: `Over the ${r.max} cm maximum: release it.` };
  return { keep: true, why: `Legal size. Limit: ${r.bag}.` };
}
