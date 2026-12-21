// What the daily collector searches for. Edit these lists to change coverage.

export const SECTORS = [
  { name: 'Jewellery', terms: ['jewellery', 'jewelry', 'jeweller'] },
  { name: 'Fashion & Apparel', terms: ['fashion retailer', 'apparel brand', 'clothing retailer', 'footwear brand'] },
  { name: 'Grocery & Supermarkets', terms: ['supermarket', 'grocery retailer', 'hypermarket'] },
  { name: 'Quick Commerce', terms: ['quick commerce', 'q-commerce', 'instant delivery app'] },
  { name: 'Beauty & Cosmetics', terms: ['beauty brand', 'cosmetics brand', 'beauty retailer', 'personal care brand'] },
  { name: 'E-commerce & D2C', terms: ['D2C brand', 'e-commerce company', 'online retailer'] },
  { name: 'Marketplaces', terms: ['online marketplace', 'e-commerce marketplace', 'social commerce'] },
  { name: 'Electronics', terms: ['electronics retailer', 'consumer electronics chain', 'mobile phone retailer'] },
  { name: 'Home & Furniture', terms: ['furniture retailer', 'home decor brand', 'home improvement retailer', 'furnishing brand'] },
  { name: 'Pharmacy & Health', terms: ['pharmacy chain', 'online pharmacy', 'eyewear retailer', 'wellness brand'] },
  { name: 'Food & Restaurants', terms: ['restaurant chain', 'QSR chain', 'food delivery', 'cafe chain'] },
  { name: 'Consumer Goods & FMCG', terms: ['FMCG company', 'consumer goods company', 'consumer durables brand'] },
  { name: 'Department Stores & Value Retail', terms: ['department store', 'value retailer', 'discount retailer', 'retail chain'] },
  { name: 'Sports, Toys & Lifestyle', terms: ['sporting goods retailer', 'toy retailer', 'lifestyle brand', 'stationery brand'] },
  { name: 'Travel & Ticketing', terms: ['travel booking app', 'online travel company', 'ticketing platform'] },
  { name: 'Logistics & Delivery', terms: ['last-mile delivery', 'e-commerce logistics', 'delivery app'] },
] as const;

// Search terms, weighted to QA / QE buying triggers from the ICP deck (new apps and platforms, replatforming,
// POS / OMS / omnichannel rollouts, tech leadership, tech centres) plus funding and expansion to find smaller brands.
export const SIGNALS = [
  { name: 'App & platform', terms: ['launches app', 'new app', 'mobile app', 'relaunches website', 'replatform', 'migrates to', 'Shopify', 'Salesforce Commerce Cloud', 'ONDC', 'super app'] },
  { name: 'Technology', terms: ['digital transformation', 'omnichannel', 'ERP', 'order management', 'POS', 'cloud migration', 'AI', 'technology partner'] },
  { name: 'Tech leadership', terms: ['appoints CTO', 'chief technology officer', 'chief digital officer', 'head of engineering', 'technology centre', 'capability centre'] },
  { name: 'Investment', terms: ['raises', 'funding', 'Series A', 'Series B', 'IPO'] },
  { name: 'Expansion', terms: ['new cities', 'expansion', 'enters market', 'quick commerce'] },
  { name: 'Acquisition', terms: ['acquires', 'acquisition', 'merger'] },
] as const;

/** How far back the news searches go: 2 days for the daily run; NEWS_WINDOW=14d for a one-off rebuild. */
const WINDOW = /^\d+[dh]$/.test(process.env.NEWS_WINDOW ?? '') ? process.env.NEWS_WINDOW! : '2d';

export const MARKETS = [
  { name: 'India', hl: 'en-IN', gl: 'IN', ceid: 'IN:en', gdeltCountry: 'IN' },
  { name: 'USA', hl: 'en-US', gl: 'US', ceid: 'US:en', gdeltCountry: 'US' },
] as const;

/** Extra Google News searches for named organisations and reports. */
export const EXTRA_GOOGLE_QUERIES = [
  // QA / QE-specific searches (India and USA).
  ...(['India', 'USA'] as const).flatMap(market => [
    { q: '(retailer OR "e-commerce" OR D2C OR "quick commerce" OR marketplace) ("test automation" OR "quality engineering" OR "software testing" OR "QA automation") when:14d', market, label: `QA · Testing in retail (${market})` },
    { q: '("app outage" OR "app crashed" OR "website crashed" OR "app down" OR "glitch") (sale OR shoppers OR "e-commerce" OR retailer OR "quick commerce") when:7d', market, label: `QA · App outages and glitches (${market})` },
    { q: '(D2C OR "direct-to-consumer" OR brand OR retailer) ("launches app" OR "launched its app" OR "new website" OR "new app" OR "app launch") when:7d', market, label: `QA · App and website launches (${market})` },
    { q: '(retailer OR "e-commerce" OR "quick commerce") ("appoints" OR "names" OR "joins as") (CTO OR "chief technology officer" OR "chief digital officer" OR "head of engineering" OR "VP engineering") when:14d', market, label: `QA · New tech leaders (${market})` },
  ]),
  { q: '("global capability centre" OR "global capability center" OR GCC OR "technology centre" OR "tech center") (retailer OR retail OR "e-commerce") India when:14d', market: 'India', label: 'QA · Retail tech centres in India' },
  { q: '(D2C OR "quick commerce" OR "e-commerce" OR "consumer brand") (raises OR funding OR "Series A" OR "Series B") (app OR technology OR platform) when:7d', market: 'India', label: 'Small brands · Funding for app or tech (India)' },
  { q: '"Retailers Association of India" when:7d', market: 'India', label: 'Retailers Association of India (RAI)' },
  { q: '"India Retail Index" OR "RAI retail business survey" when:30d', market: 'India', label: 'RAI retail reports' },
];

/**
 * Indian-language Google News searches (retail / showroom / store / investment terms).
 * Claude reads the headlines and writes summaries in English.
 */
export const LANGUAGE_QUERIES = [
  { lang: 'hi', name: 'Hindi', q: '(रिटेल OR शोरूम OR "नया स्टोर") (निवेश OR फंडिंग OR विस्तार OR अधिग्रहण)' },
  { lang: 'mr', name: 'Marathi', q: '(रिटेल OR शोरूम OR स्टोअर) (गुंतवणूक OR विस्तार OR अधिग्रहण)' },
  { lang: 'gu', name: 'Gujarati', q: '(રિટેલ OR શોરૂમ OR સ્ટોર) (રોકાણ OR વિસ્તરણ OR ફંડિંગ)' },
  { lang: 'ta', name: 'Tamil', q: '(ரீடெய்ல் OR ஷோரூம் OR கிளை) (முதலீடு OR விரிவாக்கம் OR திறப்பு)' },
  { lang: 'te', name: 'Telugu', q: '(రిటైల్ OR షోరూమ్ OR స్టోర్) (పెట్టుబడి OR విస్తరణ OR ప్రారంభం)' },
  { lang: 'kn', name: 'Kannada', q: '(ರಿಟೇಲ್ OR ಶೋರೂಂ OR ಮಳಿಗೆ) (ಹೂಡಿಕೆ OR ವಿಸ್ತರಣೆ OR ಆರಂಭ)' },
  { lang: 'bn', name: 'Bengali', q: '(রিটেল OR শোরুম OR স্টোর) (বিনিয়োগ OR সম্প্রসারণ OR অধিগ্রহণ)' },
  { lang: 'ml', name: 'Malayalam', q: '(റീട്ടെയിൽ OR ഷോറൂം OR സ്റ്റോർ) (നിക്ഷേപം OR വിപുലീകരണം OR ഏറ്റെടുക്കൽ)' },
];

/** Google News RSS search feeds: one per market x sector x signal. */
export function googleNewsFeeds(): { url: string; query: string }[] {
  const feeds: { url: string; query: string }[] = [];
  for (const m of MARKETS) {
    for (const s of SECTORS) {
      for (const sig of SIGNALS) {
        const q = `(${s.terms.map(t => `"${t}"`).join(' OR ')}) (${sig.terms.map(t => (t.includes(' ') ? `"${t}"` : t)).join(' OR ')}) when:${WINDOW}`;
        const url = `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=${m.hl}&gl=${m.gl}&ceid=${m.ceid}`;
        feeds.push({ url, query: `${m.name} · ${s.name} · ${sig.name}` });
      }
    }
  }
  for (const l of LANGUAGE_QUERIES) {
    const q = `${l.q} when:${WINDOW}`;
    feeds.push({ url: `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=${l.lang}&gl=IN&ceid=IN:${l.lang}`, query: `Regional · ${l.name}` });
  }
  for (const x of EXTRA_GOOGLE_QUERIES) {
    const m = MARKETS.find(mk => mk.name === x.market)!;
    feeds.push({ url: `https://news.google.com/rss/search?q=${encodeURIComponent(process.env.NEWS_WINDOW ? x.q.replace(/when:\d+[dh]/, `when:${WINDOW}`) : x.q)}&hl=${m.hl}&gl=${m.gl}&ceid=${m.ceid}`, query: x.label });
  }
  return feeds;
}

/** GDELT DOC 2.0 article searches: one combined search per market (last 24h). GDELT rate-limits hard. */
export function gdeltQueries(): { url: string; query: string }[] {
  const terms = [...new Set(SIGNALS.flatMap(sig => sig.terms))].map(t => (t.includes(' ') ? `"${t}"` : t)).join(' OR ');
  return MARKETS.map(m => {
    const q = `(retail OR retailer) (${terms}) sourcecountry:${m.gdeltCountry} sourcelang:english`;
    return {
      url: `https://api.gdeltproject.org/api/v2/doc/doc?query=${encodeURIComponent(q)}&mode=artlist&format=json&maxrecords=150&timespan=1d&sort=datedesc`,
      query: m.name,
    };
  });
}

/** SEC EDGAR full-text search (US filings), last 3 days. */
export function secQueries(today: Date): { url: string; query: string }[] {
  const end = today.toISOString().slice(0, 10);
  const start = new Date(today.getTime() - 3 * 86400000).toISOString().slice(0, 10);
  const searches = [
    { q: '"retail" "acquisition"', forms: '8-K', label: 'Retail acquisitions (8-K)' },
    { q: '"retail" "new stores"', forms: '8-K,10-Q', label: 'Retail store expansion' },
    { q: '"retailer" "definitive agreement"', forms: '8-K', label: 'Retail definitive agreements' },
    { q: '"retail"', forms: 'S-1', label: 'Retail IPO filings (S-1)' },
  ];
  return searches.map(s => ({
    url: `https://efts.sec.gov/LATEST/search-index?q=${encodeURIComponent(s.q)}&forms=${encodeURIComponent(s.forms)}&dateRange=custom&startdt=${start}&enddt=${end}`,
    query: s.label,
  }));
}

/** Press-release RSS feeds (official company announcements). */
export const PRESS_FEEDS = [
  { url: 'https://www.prnewswire.com/rss/consumer-products-retail-latest-news/retail-list.rss', query: 'PR Newswire · Retail' },
  { url: 'https://www.prnewswire.com/rss/consumer-products-retail-latest-news/consumer-products-retail-latest-news-list.rss', query: 'PR Newswire · Consumer products & retail' },
];

/**
 * Trade and business news RSS feeds. `filter: true` keeps only headlines mentioning retail/consumer terms
 * (for general business feeds); retail-specific feeds keep everything.
 */
// Tested from GitHub Actions on 11 Nov 2026. Not usable (block automated readers or have no feed):
// Business Standard, FashionNetwork, Chain Store Age, Retail TouchPoints, Entrackr, Indian Retailer,
// Financial Express, The Statesman, The Tribune, Deccan Herald, Free Press Journal.
export const NEWS_FEEDS: { url: string; query: string; filter?: boolean }[] = [
  // India: Economic Times
  { url: 'https://retail.economictimes.indiatimes.com/rss/topstories', query: 'ET Retail · Top stories' },
  { url: 'https://retail.economictimes.indiatimes.com/rss/recentstories', query: 'ET Retail · Latest' },
  { url: 'https://economictimes.indiatimes.com/industry/cons-products/rssfeeds/13358759.cms', query: 'Economic Times · Consumer products', filter: true },
  { url: 'https://economictimes.indiatimes.com/tech/funding/rssfeeds/78570530.cms', query: 'ET Tech · Funding', filter: true },
  // India: business and startup media
  { url: 'https://www.livemint.com/rss/companies', query: 'Mint · Companies', filter: true },
  { url: 'https://www.moneycontrol.com/rss/business.xml', query: 'Moneycontrol · Business', filter: true },
  { url: 'https://inc42.com/feed/', query: 'Inc42', filter: true },
  { url: 'https://yourstory.com/feed', query: 'YourStory', filter: true },
  // India: regional English dailies (business sections; retail headlines only)
  { url: 'https://www.thehindubusinessline.com/companies/feeder/default.rss', query: 'Hindu BusinessLine · Companies', filter: true },
  { url: 'https://www.thehindubusinessline.com/economy/agri-business/feeder/default.rss', query: 'Hindu BusinessLine · Agri-business', filter: true },
  { url: 'https://www.thehindu.com/business/feeder/default.rss', query: 'The Hindu · Business', filter: true },
  { url: 'https://timesofindia.indiatimes.com/rssfeeds/1898055.cms', query: 'Times of India · Business', filter: true },
  { url: 'https://www.hindustantimes.com/feeds/rss/business/rssfeed.xml', query: 'Hindustan Times · Business', filter: true },
  { url: 'https://www.newindianexpress.com/business/rssfeed/', query: 'New Indian Express · Business', filter: true },
  { url: 'https://telanganatoday.com/business/feed', query: 'Telangana Today · Business', filter: true },
  // USA: retail trade media
  { url: 'https://www.retaildive.com/feeds/news/', query: 'Retail Dive' },
  { url: 'https://www.grocerydive.com/feeds/news/', query: 'Grocery Dive' },
  { url: 'https://www.modernretail.co/feed/', query: 'Modern Retail' },
  { url: 'https://www.glossy.co/feed/', query: 'Glossy (beauty & fashion)' },
];

/** Headline keywords that keep an article from a general business feed. */
export const RETAIL_KEYWORDS = [
  // Deliberately excludes 'gold' and plain 'consumer': they mostly match daily price and inflation stories.
  'retail', 'retailer', 'store', 'stores', 'showroom', 'outlet', 'mall', 'brand', 'd2c', 'dtc', 'e-commerce', 'ecommerce',
  'quick commerce', 'q-commerce', 'grocery', 'supermarket', 'hypermarket', 'jewel', 'apparel', 'fashion', 'clothing', 'footwear',
  'beauty', 'cosmetic', 'skincare', 'personal care', 'electronics', 'consumer brand', 'consumer durables', 'fmcg', 'omnichannel',
  'marketplace', 'shopping', 'furniture', 'home decor', 'pharmacy', 'eyewear', 'restaurant', 'qsr', 'cafe', 'food delivery',
  'department store', 'toy', 'sporting goods', 'travel', 'ticketing', 'delivery', 'logistics', 'consumer goods', 'wellness',
];

/**
 * Competitor watch: news about these companies in retail / e-commerce, last 7 days.
 * A starter list of specialist QA and test-tool companies; edit to the competitors you actually meet.
 */
export const COMPETITORS = [
  'Cigniti Technologies',
  'Qualitest',
  'TestingXperts',
  'Indium Software',
  'QA Mentor',
  'Tricentis',
  'BrowserStack',
  'LambdaTest',
];

export function competitorFeeds(): { url: string; query: string }[] {
  return COMPETITORS.map(name => {
    const q = `"${name}" (retail OR retailer OR ecommerce OR "e-commerce" OR testing) when:7d`;
    return { url: `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=en-IN&gl=IN&ceid=IN:en`, query: name };
  });
}

/** Most articles classified per run (cost control). Override with MAX_CLASSIFY. */
export const MAX_CLASSIFY = Number(process.env.MAX_CLASSIFY || 300);
