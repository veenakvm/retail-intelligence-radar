/** Retail divisions used to categorise pipeline accounts. */
export const RETAIL_DIVISIONS = [
  'Fashion and apparel', 'Jewellery', 'Beauty and care', 'Consumer goods', 'Electronics', 'Pharmacy',
  'Food delivery', 'Quick commerce', 'Home and furniture', 'Marketplaces', 'Logistics apps', 'Travel and tickets',
] as const;
export type RetailDivision = typeof RETAIL_DIVISIONS[number];
