// Account categories and the 50-point account qualification score from AlgoShack's Target ICP deck
// (USA and India, Oct 2026). Shared by the account lookup (collector) and the app.

export const VERTICALS: { name: string; subcategories: string[] }[] = [
  { name: 'Digital Commerce', subcategories: [
    'E-commerce and online marketplace', 'Quick commerce', 'Food and grocery delivery', 'E-pharmacy',
    'D2C brand with own app or website', 'Retailer with own website or app (omnichannel)', 'Social and live commerce',
    'B2B e-commerce marketplace', 'ONDC buyer or seller app', 'Online travel and ticketing', 'UPI checkout and shopping app',
  ] },
  { name: 'RetailTech', subcategories: [
    'POS and retail ERP', 'Inventory and order management', 'Omnichannel and marketplace integration',
    'Merchandising and assortment planning', 'Retail analytics and AI', 'Retail media', 'Loyalty and promotions',
    'Distributor management and retail sales-force apps', 'Returns and supply-chain SaaS',
    'Retailer with in-house engineering (store, inventory, customer apps)', 'India technology centre (GCC) of a global retailer',
  ] },
  { name: 'Not a fit', subcategories: ['Offline only or off-the-shelf software', 'Brand selling only through distributors or marketplaces', 'Reseller, agency or services firm', 'Outside retail'] },
];
export const VERTICAL_NAMES = VERTICALS.map(v => v.name);
export const ALL_SUBCATEGORIES = VERTICALS.flatMap(v => v.subcategories);

/** The seven criteria the account lookup checks (40 points); the two "reachable" criteria (10 points) come from the saved contacts. */
export const ICP_CRITERIA: { key: string; label: string; points: number }[] = [
  { key: 'focus_vertical_builds_software', label: 'In a focus vertical and builds its own software', points: 10 },
  { key: 'in_size_band', label: "Inside the vertical's size band, or a GCC with 300+ in India", points: 5 },
  { key: 'engineering_and_qa', label: 'An engineering team of 30+ and a QA function', points: 5 },
  { key: 'releases_often', label: 'Releases monthly or faster, or regulated release cycles', points: 5 },
  { key: 'manual_or_maintenance', label: 'Heavy manual testing or high script maintenance', points: 5 },
  { key: 'trigger_12_months', label: 'A buying trigger in the last 12 months', points: 5 },
  { key: 'ai_mandate', label: 'An AI or productivity mandate', points: 5 },
];
export const REACHABLE = [
  { key: 'reachable_buyer', label: 'A reachable buyer (CTO, VP Engineering or Head of Quality Engineering)', points: 5 },
  { key: 'reachable_champion', label: 'A reachable champion (QA or test-automation manager, architect, SDET lead)', points: 5 },
];

export type IcpBreakdown = Record<string, { met: boolean; evidence: string }>;

/** Score out of 50: the lookup's criteria plus buyer and champion from the contacts (whoTheyAre ranks 1-4 buyer, 5-6 champion). */
export function icpScore(breakdown: IcpBreakdown | null | undefined, contactRanks: number[]): { score: number | null; buyer: boolean; champion: boolean } {
  const buyer = contactRanks.some(r => r >= 1 && r <= 4), champion = contactRanks.some(r => r === 5 || r === 6);
  if (!breakdown) return { score: null, buyer, champion };
  const base = ICP_CRITERIA.reduce((t, c) => t + (breakdown[c.key]?.met ? c.points : 0), 0);
  return { score: base + (buyer ? 5 : 0) + (champion ? 5 : 0), buyer, champion };
}

export const TIERS = [
  { name: 'Top Target', min: 40, badge: 'bg-red-700 text-white', meaning: '40–50: immediate outreach' },
  { name: 'Tier 2', min: 30, badge: 'bg-orange-500 text-white', meaning: '30–39: strong prospect' },
  { name: 'Tier 3', min: 20, badge: 'bg-amber-200 text-amber-900', meaning: '20–29: nurture' },
  { name: 'Low', min: 0, badge: 'bg-gray-200 text-gray-700', meaning: 'Below 20: low priority' },
] as const;
export const tierFor = (score: number | null | undefined) => score == null ? null : TIERS.find(t => score >= t.min)!;
