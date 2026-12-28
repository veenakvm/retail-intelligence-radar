export const SECTORS = ['Jewellery', 'Fashion & Apparel', 'Grocery & Supermarkets', 'Quick Commerce', 'Beauty & Cosmetics', 'E-commerce & D2C', 'Marketplaces', 'Electronics', 'Home & Furniture', 'Pharmacy & Health', 'Food & Restaurants', 'Consumer Goods & FMCG', 'Department Stores & Value Retail', 'Sports, Toys & Lifestyle', 'Travel & Ticketing', 'Logistics & Delivery', 'Other'] as const;
export const SIGNAL_TYPES = ['Investment', 'Expansion', 'Technology', 'Acquisition'] as const;
export const STAGES = ['Research', 'To validate', 'Engaged', 'Qualified', 'Closed'] as const;
export const PRIORITIES = ['High', 'Medium', 'Low'] as const;

export interface Signal {
  id: string;
  url: string;
  title: string;
  publisher: string;
  source_type: 'google_news' | 'gdelt' | 'sec_edgar' | 'press_release' | 'news_feed';
  source_query: string;
  snippet: string;
  published_at: string | null;
  fetched_at: string;
  classified_at: string | null;
  relevant: boolean | null;
  company: string | null;
  country: string | null;
  sector: string | null;
  signal_type: string | null;
  summary: string | null;
  business_implication: string | null;
  qa_angle?: string | null;
  fit_area: string | null;
  fit_score: number | null;
  score_reason?: string | null;
  score_improvement?: string | null;
  people?: { name: string; title: string; linkedin?: string; linkedin_checked?: boolean }[] | null;
  investor: string | null;
  amount: number | null;
  currency: string | null;
  deal_status: string | null;
  confidence: string | null;
}

export interface Opportunity {
  id: string;
  company: string;
  signal_id: string | null;
  trigger: string;
  fit: string;
  priority: (typeof PRIORITIES)[number];
  stage: (typeof STAGES)[number];
  owner_id: string | null;
  next_action: string;
  notes: string;
  primary_contact_id: string | null;
  auto_created?: boolean;
  source?: string;
  must_close?: boolean;
  must_add?: boolean;
  focus?: string;
  next_followup_date?: string | null;
  expected_close_date?: string | null;
  last_contacted_date?: string | null;
  company_domain?: string;
  account_type?: string;
  company_website?: string;
  retail_division?: string;
  annual_revenue?: string;
  employee_size?: string;
  headquarters?: string;
  locations?: string;
  gcc_status?: string;
  hiring_qa?: string;
  fit_score?: number | null;
  score_reason?: string;
  score_improvement?: string;
  profile_sources?: string;
  enriched_at?: string | null;
  account_brief?: Record<string, unknown> | null;
  brief_updated_at?: string | null;
  proposal_draft?: string | null;
  proposal_updated_at?: string | null;
  closed_outcome?: '' | 'won' | 'lost';
  close_reason?: string;
  close_category?: string;
  close_lesson?: string;
  closed_at?: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  vertical?: string;
  subcategory?: string;
  icp_score?: number | null;
  icp_breakdown?: Record<string, { met: boolean; evidence: string }> | null;
  segment?: string | null;
  intel?: { qa_hiring?: string; app_quality?: string; test_setup?: string } | null;
  qa_reason?: string;
  tech_landscape?: string;
  qe_launches?: string;
  release_cadence?: string;
  funding?: string;
  sales_rating?: number | null;
  sales_rating_note?: string;
  qa_checked_at?: string | null;
  signal?: (Pick<Signal, 'url' | 'title'> & { fit_score?: number | null; qa_angle?: string | null }) | null;
  poc?: { full_name: string; role: string; phone: string; email: string } | null;
}

export interface TeamMember {
  user_id: string;
  email: string;
  full_name: string;
  role: 'admin' | 'member';
}

export interface CollectorRun {
  id: string;
  started_at: string;
  finished_at: string | null;
  status: 'running' | 'success' | 'partial' | 'failed';
  source_stats: Record<string, { requests: number; articles: number; failures: number; new?: number }>;
  new_articles: number;
  classified: number;
  errors: string[];
}

export const SOURCE_LABELS: Record<Signal['source_type'], string> = {
  google_news: 'Google News',
  gdelt: 'GDELT',
  sec_edgar: 'SEC EDGAR',
  press_release: 'Press release',
  news_feed: 'Trade & business news',
};

export interface Contact {
  id: string;
  company: string;
  opportunity_id: string | null;
  full_name: string;
  role: string;
  email: string;
  phone: string;
  linkedin_url: string;
  location?: string;
  notes: string;
  source: string;
  apollo_id?: string | null;
  do_not_contact?: boolean;
  /** Buying committee role set by hand ('' = from the job title). */
  buying_role?: string;
  phone_status?: string;
  agency_sent_at?: string | null;
  stage?: string;
  campaign_status?: string;
  campaign_step?: number | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface OpportunityActivity {
  id: number;
  opportunity_id: string;
  actor_id: string | null;
  change: Record<string, { from: unknown; to: unknown } | boolean>;
  created_at: string;
}
