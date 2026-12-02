// Fixed CMS page slots, in the approved navigation order. Keep in sync with
// the website/CMS catalogue and backend service-page slug constraint.
export const SERVICE_PAGES = {
  'manufacturing-industrial': 'Manufacturing & Industrial',
  'retail-d2c-brands': 'Retail & D2C Brands',
  'startups-msmes': 'Startups & MSMEs',
  '3pl-providers': '3PL Providers',
  'owners': 'Owners',
  'e-commerce': 'E-Commerce',
  'quick-commerce': 'Quick Commerce',
  'automotive': 'Automotive',
  'aviation': 'Aviation',
  'electronics-appliances': 'Electronics & Appliances',
  'construction-materials': 'Construction Materials',
  'renewable-energy': 'Renewable Energy',
  'pharmaceutical': 'Pharmaceutical',
  'fmcg': 'FMCG',
  'warehouse-search': 'Warehouse & Industrial Leasing',
  'build-to-suit': 'Built-to-Suit Advisory',
  'on-demand-warehousing': 'On-Demand Warehousing',
  'industrial-commercial-land': 'Industrial & Commercial Land',
  'find-3pl-partner': 'Find a 3PL Partner',
  'lease-negotiation': 'Lease Structuring & Negotiation',
  'buy-and-sale': 'Buy and Sale',
  'project-management': 'Project Management',
  'compliance-procurement': 'Compliance Advisory',
} as const;

export type ServiceSlug = keyof typeof SERVICE_PAGES;
export const SERVICE_SLUGS = Object.keys(SERVICE_PAGES) as ServiceSlug[];
export const SERVICE_GROUPS = [
  { key: 'who-we-serve', label: 'Who We Serve', slugs: ['manufacturing-industrial', 'retail-d2c-brands', 'startups-msmes', '3pl-providers', 'owners'] },
  { key: 'industries', label: 'Industries', slugs: ['e-commerce', 'quick-commerce', 'automotive', 'aviation', 'electronics-appliances', 'construction-materials', 'renewable-energy', 'pharmaceutical', 'fmcg'] },
  { key: 'services', label: 'Services', slugs: ['warehouse-search', 'build-to-suit', 'on-demand-warehousing', 'industrial-commercial-land', 'find-3pl-partner', 'lease-negotiation', 'buy-and-sale', 'project-management', 'compliance-procurement'] },
] as const satisfies readonly { key: string; label: string; slugs: readonly ServiceSlug[] }[];
export const servicePath = (slug: string) => `/services/${slug}`;
