// AlgoShack's ICP and buyer personas as one editable playbook (the "Scoring" tab).
// Defaults come from AlgoShack's Target ICP deck (USA and India, including India GCCs, 25 Oct 2026).
// The team's edits are saved in the playbook_settings table and override these defaults section by section.
// Self-contained (no imports): shared by the web app, the collector and the outreach AI function.

export interface Criterion {
  key: string;
  label: string;
  points: number;
  /** How the account lookup checks it (sent to the AI). */
  hint: string;
  /** 'research': the account lookup checks it. 'buyer' / 'champion' / 'centre_head': met when a saved contact has that role. */
  check: 'research' | 'buyer' | 'champion' | 'centre_head';
  /** Not in LinkedIn or Apollo: found from public sources (job posts, app stores, news, filings). */
  exclusive?: boolean;
  active: boolean;
}
export interface Persona { key: string; name: string; titles: string; cares: string; message: string; focus: string }
/** A member of the buying committee. match: comma-separated title words that identify the role (empty = set by hand only). */
export interface BuyingRole { key: string; name: string; does: string; titles: string; match: string; cares: string; approach: string }
export interface Vertical { name: string; tier: string; what: string; include: string; exclude: string; size_usa: string; size_india: string; triggers: string; subcategories: string }
export interface PainPoint { pain: string; looks_like: string; impact: string; help: string }
export interface Line { text: string }
export interface Playbook {
  thresholds: { top: number; watch: number };
  company: Criterion[];
  gcc: Criterion[];
  personas: Persona[];
  roles: BuyingRole[];
  verticals: Vertical[];
  pains: PainPoint[];
  triggers: Line[];
  say: { say: string; avoid: string }[];
  proof: Line[];
  /** Industry numbers with their source, for the hook in outreach (the drafts use only these). */
  facts: Line[];
  /** What Email 3 offers for free (the drafts use the first one unless the account suggests another). */
  offers: Line[];
  negative: Line[];
}

const R = (key: string, label: string, points: number, hint: string, exclusive = false): Criterion => ({ key, label, points, hint, check: 'research', exclusive, active: true });

// The two criteria AlgoShack adds to the deck's 50 points: both come from public sources that LinkedIn and Apollo do not cover.
const EXTRA: Criterion[] = [
  R('qa_hiring_now', 'Hiring QA, SDET or test-automation engineers now', 5,
    'Open QA, SDET, test-automation, quality-engineering or V&V roles on the careers page, Naukri, Indeed, LinkedIn Jobs or Instahyre, posted in the last 90 days (give the count, titles and where)', true),
  R('public_quality_issues', 'Public quality problems: app-store complaints, outages or failed launches', 5,
    'Play Store / App Store reviews in the last 6 months complaining about crashes, bugs, payment or checkout failures; app or site outages during sales; failed or delayed launches; a low or falling app rating (give the rating and an example)', true),
];

export const DEFAULT_PLAYBOOK: Playbook = {
  thresholds: { top: 80, watch: 50 },
  company: [
    R('focus_vertical_builds_software', 'In a focus vertical and builds its own software', 10, 'In one of the focus verticals AND builds its own software, apps or platforms (not only off-the-shelf software)'),
    R('in_size_band', "Inside the vertical's size band", 5, 'Staff or revenue inside the size band for its vertical and country (see the verticals)'),
    R('engineering_and_qa', 'An engineering team of 30+ and a QA function', 5, 'An engineering team of 30+ and a QA or testing function, in-house, contracted or with an IT services vendor (job posts, careers pages, tech blogs)'),
    R('releases_often', 'Releases monthly or faster, or regulated release cycles', 5, 'App-store update history, changelogs or release notes show releases monthly or faster; or regulated release cycles (FDA, IEC 62304, RBI)'),
    R('manual_or_maintenance', 'Heavy manual testing or high script maintenance', 5, 'Manual-QA job posts, a large manual team, Selenium/Appium maintenance in job descriptions, flaky tests, or testing run by an IT services vendor'),
    R('trigger_12_months', 'A buying trigger in the last 12 months', 5, 'One of the buying triggers (see the triggers list), with month and year'),
    R('ai_mandate', 'An AI or productivity mandate', 5, 'A public AI, GenAI or engineering-productivity initiative from leadership, annual report or press'),
    ...EXTRA,
    { key: 'reachable_buyer', label: 'A reachable buyer (CTO, VP Engineering or Head of Quality Engineering)', points: 5, hint: 'From the contacts saved on the account', check: 'buyer', active: true },
    { key: 'reachable_champion', label: 'A reachable champion (QA or test-automation manager, architect, SDET lead)', points: 5, hint: 'From the contacts saved on the account', check: 'champion', active: true },
  ],
  gcc: [
    R('gcc_parent_focus_vertical', 'Parent in a focus vertical', 10, 'The parent company is in one of the focus verticals (global retailer, e-commerce, fintech, regional bank or consumer lender, medical devices, imaging software)'),
    R('gcc_size', '300+ in India, with 100+ in engineering or R&D', 5, 'India headcount 300+ with 100+ in engineering or R&D'),
    R('gcc_owns_product', 'Owns at least one product, platform or device line', 5, 'The India centre owns or builds at least one product, platform or device line, not only support work'),
    R('gcc_qa_coe', 'A QA or Testing CoE in India', 5, 'A QA, testing or V&V centre of excellence in the India centre'),
    R('manual_or_maintenance', 'Heavy manual regression or high script maintenance', 5, 'Manual regression, vendor-run testing or script maintenance across product teams'),
    R('trigger_12_months', 'A trigger in the last 12 months', 5, 'New centre or expansion, product ownership moving to India, testing brought in-house, parent AI mandate, flat headcount with bigger scope, new centre head or QE head, many open SDET roles'),
    R('ai_mandate', 'An AI or productivity mandate from the parent', 5, 'A parent mandate for AI-first engineering or productivity targets'),
    ...EXTRA,
    { key: 'reachable_centre_head', label: 'A reachable centre head or QE head', points: 5, hint: 'From the contacts saved on the account', check: 'centre_head', active: true },
    R('gcc_global_sponsor', 'A reachable global sponsor at the parent', 5, 'A named global VP of Engineering or Quality at the parent who sponsors the India centre'),
  ],
  personas: [
    { key: 'economic', name: 'Economic buyer', titles: 'CTO, Chief Engineering Officer, Chief Product and Technology Officer; CIO and Chief Digital Officer in retail and digital commerce; VP R&D in medical devices; in India also Co-founder & CTO and President – Technology',
      cares: 'Cost of quality, AI adoption, release speed, risk, engineering productivity',
      message: 'Move from manual testing and brittle scripts to AI-augmented, autonomous quality engineering – the algoQA platform plus our quality engineers, with your team in charge.', focus: 'Transformation path + AI + productivity + control' },
    { key: 'engineering', name: 'Primary buyer (engineering)', titles: 'SVP / VP / Head / Director of Engineering, Software Engineering, Platform Engineering; Head of Digital Banking Engineering; Head of R&D',
      cares: 'Release velocity, developer productivity, automation, engineering efficiency',
      message: "Your teams shouldn't wait on long regression cycles. algoQA generates and maintains the tests, our engineers guide it, and your scripts stay in your framework.", focus: 'Release velocity + engineering productivity' },
    { key: 'qa', name: 'QA buyer', titles: 'VP / Head / Director of Quality Engineering, QA, Testing or Test Automation; Head of Testing CoE',
      cares: 'Test coverage, regression effort, script maintenance, defect leakage, QA productivity',
      message: 'Start where your team is – manual, scripted or early AI – and reach autonomous quality engineering without rebuilding your framework.', focus: 'Coverage + maintenance + team productivity' },
    { key: 'champion', name: 'Technical champion', titles: 'QA Manager, Test Automation Manager, Quality Engineering Manager, QA / Automation / Test Architect, SDET Lead, Engineering Productivity leader; AVP – QA in Indian banks and NBFCs',
      cares: 'Ease of adoption, framework fit, CI/CD integration, reporting',
      message: 'Keep your Selenium, Playwright or Cypress suite; add AI-generated tests and self-healing.', focus: 'Framework fit + CI/CD + less maintenance. Often the best first contact: feels the pain daily and can bring in the buyer.' },
    { key: 'gcc_head', name: 'GCC centre head', titles: 'GCC Head, Managing Director or Site Leader of the India centre; Head of R&D India',
      cares: 'More scope with the same team, capability staying in-house, showing the parent productivity',
      message: 'Take on more of the product with the team you have. algoQA does the bulk of the testing work, our engineers work alongside yours, and the capability stays in your centre.', focus: 'More scope with the same team + capability in-house' },
    { key: 'global_sponsor', name: 'Global sponsor (GCC parent)', titles: 'Global VP / SVP Engineering or Quality at the parent who holds the budget for the India centre',
      cares: 'Productivity of the India centre, AI-driven results, risk and vendor consolidation',
      message: 'Show measurable AI-driven productivity from your India centre: algoQA plus our quality engineers working with your team, starting with one product line.', focus: 'Measurable AI results + a scoped pilot. Engage together with the India centre head.' },
    { key: 'regulated', name: 'Regulated buyer (devices, banking)', titles: 'V&V Director, Head of Verification and Validation; Head of QA at banks and NBFCs; Director of Quality Engineering in medical devices',
      cares: 'Traceability, audit evidence, regulated release timelines (FDA, IEC 62304, RBI)',
      message: 'Requirement-to-result traceability and a full audit trail, with tests generated and maintained by algoQA.', focus: 'Traceability + audit evidence' },
    { key: 'gatekeeper', name: 'Gatekeeper', titles: 'Procurement, information security, compliance and regulatory',
      cares: 'Data security, deployment options, audit trail, vendor empanelment',
      message: "Runs on our cloud, your cloud, on-premise or fully air-gapped; role-based access, SSO and a full audit trail; your data never trains anyone else's model.", focus: 'Security and deployment choice early. Not a first contact.' },
  ],
  roles: [
    { key: 'budget_holder', name: 'Budget Holder', does: 'Owns the technology budget and signs the cheque',
      titles: 'CTO, CIO, Chief Digital Officer, Chief Product and Technology Officer, Founder or Co-founder, CEO of a D2C brand, GCC centre head or Managing Director',
      match: 'cto, cio, cdo, cpo, cpto, ceo, cfo, chief, founder, co-founder, president, managing director, country manager, centre head, center head, gcc head, site leader, owner',
      cares: 'Cost of quality, risk to revenue from failed releases, AI adoption, return on spend',
      approach: 'Lead with business impact: revenue at risk from app or checkout failures, cost of manual regression, faster releases. Ask for a sponsor, not a demo.' },
    { key: 'decision_maker', name: 'Decision-Maker', does: 'Chooses the solution and recommends it to the Budget Holder',
      titles: 'VP / Head / Director of Engineering, Quality Engineering, QA or Testing; Head of Digital or E-commerce Technology',
      match: 'vp, svp, evp, avp, head, director, general manager',
      cares: 'Release velocity, test coverage, defect leakage, team productivity, fit with the current stack',
      approach: 'Show how algoQA fits their framework and CI/CD, and propose a scoped pilot on one app or journey with clear success measures.' },
    { key: 'influencer', name: 'Influencer', does: 'Shapes the decision without owning it',
      titles: 'QA Manager, Test Automation Manager, Quality Engineering Manager, QA / Test / Automation Architect (often the best first contact); Engineering Managers, Solution Architects, Product Managers and Owners, Delivery Managers, Principal Engineers',
      match: 'qa manager, quality manager, quality engineering manager, qe manager, test manager, testing manager, automation manager, sdet manager, engineering productivity, engineering manager, architect, product manager, product owner, product head, program manager, programme manager, delivery manager, principal engineer, staff engineer, manager',
      cares: 'Less script maintenance, fewer release delays, product quality, their own team’s workload',
      approach: 'QA managers and architects feel the pain daily: offer a working session on their own flaky tests and give them material to take to their VP. Others: a short proof point and a question on what slows releases.' },
    { key: 'operational_user', name: 'Operational User', does: 'Runs the tool day to day and owns the test suites',
      titles: 'QA Lead, Test Lead, Automation Lead, SDET Lead, Release Manager, DevOps or CI/CD lead',
      match: 'qa lead, test lead, testing lead, automation lead, sdet lead, quality lead, qe lead, release manager, release engineer, devops, ci/cd, build and release, team lead, lead',
      cares: 'Setup effort, CI/CD integration, reporting, keeping their Selenium, Playwright or Appium work',
      approach: 'Get them hands-on early: a sandbox, integration with their pipeline, and proof that existing scripts keep working.' },
    { key: 'end_user', name: 'End-User', does: 'Uses the output: writes, runs and fixes tests',
      titles: 'QA Engineers, Test Engineers, SDETs, Automation Engineers, Testers, Quality Analysts, Developers',
      match: 'engineer, sdet, tester, testing, analyst, developer, qa, test, associate',
      cares: 'Less repetitive work, fewer flaky tests, learning AI skills',
      approach: 'Not a buyer. Useful for discovery (what breaks, how long regression takes) and as supporters in the pilot.' },
    { key: 'gatekeeper', name: 'Gatekeeper', does: 'Controls access and the buying process',
      titles: 'Procurement and vendor management, information security and CISO, compliance and legal, executive assistants and chiefs of staff',
      match: 'procurement, purchase, purchasing, sourcing, vendor management, vendor manager, executive assistant, chief of staff, ciso, information security, infosec, security, compliance, legal, governance',
      cares: 'Data security, deployment options, vendor empanelment, contract terms',
      approach: 'Not a first contact. Send security and deployment details early (cloud, on-premise, air-gapped; SSO; audit trail) so they do not stall the deal.' },
    { key: 'blocker', name: 'Blocker', does: 'Opposes the change or protects the current way of working',
      titles: 'Often the owner of an in-house framework, the incumbent IT-services vendor’s team, or a leader with a competing priority. Not visible from the title: mark them by hand.',
      match: '',
      cares: 'Keeping control, their existing investment, avoiding risk and extra work',
      approach: 'Do not go around them. Show that their framework stays and their team gets the credit; involve them in pilot success measures.' },
  ],
  verticals: [
    { name: 'Digital Commerce', tier: 'Tier 1', what: 'Customers buy through a website or app the company builds and runs, in any category.',
      include: 'E-commerce and online marketplaces; quick commerce; food and grocery delivery; e-pharmacy; D2C brands with their own app or website; social and live commerce; B2B e-commerce; ONDC apps; online travel and ticketing; UPI checkout and shopping apps',
      exclude: 'Merchandising, factories and manufacturers, POS and physical storefronts, consumer brands selling only through distributors or marketplaces, offline-only retailers, marketplace sellers, courier and 3PL without their own platform, agencies',
      size_usa: '200–1,000 staff; $10M–$1B', size_india: '200–2,000 staff; ₹100–10,000 crore',
      triggers: 'Festive and peak-sale events; a new app or storefront; quick-commerce expansion to new cities; new payment options; replatforming',
      subcategories: 'E-commerce and online marketplace; Quick commerce; Food and grocery delivery; E-pharmacy; D2C brand with own app or website; Retailer with own website or app (omnichannel); Social and live commerce; B2B e-commerce marketplace; ONDC buyer or seller app; Online travel and ticketing; UPI checkout and shopping app' },
    { name: 'RetailTech', tier: 'Tier 1', what: 'Companies that build software for running retail – in store, in the warehouse and in the back office.',
      include: 'POS and retail ERP; inventory and order management; omnichannel and marketplace integration; merchandising and assortment planning; retail analytics and AI; retail media; loyalty and promotions; distributor-management and sales-force apps; returns and supply-chain SaaS; retailers with in-house engineering; India technology centres of global retailers',
      exclude: 'POS hardware makers and resellers, billing-software resellers and implementation partners, in-store merchandising and retail services, store fixtures, manufacturers, retail consulting and agencies, IT services firms, retailers that only run off-the-shelf software',
      size_usa: '200–1,000 staff; $10M–$1B', size_india: '200–2,000 staff; ₹50–5,000 crore',
      triggers: 'POS, order-management or store-app rollouts; omnichannel launches; loyalty relaunches; peak-season readiness',
      subcategories: 'POS and retail ERP; Inventory and order management; Omnichannel and marketplace integration; Merchandising and assortment planning; Retail analytics and AI; Retail media; Loyalty and promotions; Distributor management and retail sales-force apps; Returns and supply-chain SaaS; Retailer with in-house engineering (store, inventory, customer apps); India technology centre (GCC) of a global retailer' },
    { name: 'Medical Devices', tier: 'Tier 1', what: 'Device makers whose products run embedded, connected or companion software that must be tested and validated.',
      include: 'Device makers with embedded or connected software; surgical robotics; diagnostic and IVD instruments; patient monitoring; imaging equipment; infusion, respiratory and cardiac devices; companion and mobile apps; medtech software and engineering firms; India R&D centres of global medtech',
      exclude: 'Hospitals, health systems, clinics; payers; clinical labs; CROs; pharma; consumables and implants with no software; distributors and contract manufacturers; staffing and agencies',
      size_usa: '10,000+ staff; $1B–$10B', size_india: 'Indian makers 200–5,000 staff, ₹200 crore+; global companies with 200+ in India R&D',
      triggers: 'New device programmes and NPI cycles; FDA submissions; IEC 62304 audit findings; shared software platforms across device families; device cybersecurity requirements',
      subcategories: 'Embedded or connected device software; Surgical robotics; Diagnostic and IVD instruments; Patient monitoring; Imaging equipment; Companion and mobile apps for devices; Medtech software and engineering; India R&D centre of a global medtech' },
    { name: 'FinTech', tier: 'Tier 1', what: 'Technology companies whose product is financial software, a financial app or a payments platform.',
      include: 'UPI and payment apps, gateways and aggregators; merchant-payment and POS-payment platforms; wallets and prepaid cards; digital lending platforms and BNPL; neobanks and banking-as-a-service; core-banking and loan-management software; wealth-tech, stockbroking and trading apps; insurtech platforms; KYC, onboarding and regtech; account aggregators; fraud and risk software; B2B payments and spend management',
      exclude: 'Mutual funds and AMCs, PE / VC funds, financial advisers, stockbrokers and insurance brokers without their own platform, insurers without their own software, DSAs and loan agents, financial consulting, BPO / KPO, QA and testing service providers, IT services firms, agencies',
      size_usa: '100–1,000 staff; above $50M', size_india: '100–2,000 staff; above ₹250 crore, or Series B and later',
      triggers: 'New product lines; scaling after a funding round; compliance audits such as PCI DSS and SOC 2; changes to payment rails',
      subcategories: 'Payments and gateways; Digital lending and BNPL; Neobank and banking-as-a-service; Core-banking and loan software; Wealth-tech and trading; Insurtech; KYC, onboarding and regtech; Fraud and risk; B2B payments and spend management' },
    { name: 'Banking – NBFCs and regional banks', tier: 'Tier 2', what: 'NBFCs and regional banks that build and run their own digital lending, banking or payment apps.',
      include: 'NBFCs – consumer, gold, vehicle, MSME, microfinance, housing finance, digital-lending, BNPL and co-lending; small finance banks; regional and mid-size private banks; payments banks; large urban co-operative banks with their own digital team; US regional, community and digital banks',
      exclude: 'Large public-sector, national private and foreign banks; investment banks; stockbrokers, mutual funds, AMCs; insurers; DSAs and loan agents; collection agencies; chit funds; Regional Rural Banks on a sponsor bank’s systems; banks and NBFCs that only run vendor software with no in-house tech team',
      size_usa: '200–5,000 staff; $50M–$2B', size_india: '500–25,000 staff (tech team 50+); ₹500–20,000 crore, or NBFC assets ₹1,000 crore+',
      triggers: 'New digital lending or account-opening journeys; co-lending and partner integrations; core-banking or loan-system upgrades; regulatory changes that touch customer journeys',
      subcategories: 'Digital-lending NBFC; Consumer, gold or vehicle finance NBFC; MSME and microfinance; Housing finance; Small finance bank; Regional or mid-size private bank; Payments bank; US regional or community bank' },
    { name: 'Radiology Informatics', tier: 'Tier 2', what: 'Software companies that build the systems radiologists and imaging departments use to store, read and report images.',
      include: 'PACS, RIS and VNA vendors; enterprise-imaging and DICOM-viewer software; imaging AI; radiology workflow and reporting software; teleradiology software platforms; imaging-software groups of equipment makers',
      exclude: 'Radiology practices, imaging centres and teleradiology service providers that buy software; hospitals; imaging-equipment dealers and service firms; staffing and agencies',
      size_usa: '100–2,000 staff; $20M–$500M', size_india: '50–2,000 staff; ₹20–2,000 crore, or Series A and later',
      triggers: 'New PACS, RIS or VNA releases; cloud migration; imaging-AI launches and clearances; DICOM, HL7 and FHIR integrations',
      subcategories: 'PACS, RIS and VNA; Enterprise imaging and viewers; Imaging AI; Radiology workflow and reporting; Teleradiology software' },
    { name: 'Not a fit', tier: '–', what: 'In the negative ICP (see the list). Do not spend sales effort.', include: '', exclude: '', size_usa: '', size_india: '', triggers: '',
      subcategories: 'Offline only or off-the-shelf software; Brand selling only through distributors or marketplaces; Reseller, agency or services firm; Outside the focus verticals' },
  ],
  pains: [
    { pain: 'High cost of QA', looks_like: 'Large manual teams or outsourced testing contracts', impact: 'Labour cost grows with every release; pressure to cut technology spend', help: 'algoQA does the bulk of test design, scripting and execution' },
    { pain: 'Slow testing', looks_like: 'Releases wait days or weeks for regression', impact: 'Delayed releases, longer cycles, missed launch windows', help: 'Tests generated in minutes; runs cover what each change touches' },
    { pain: 'Application complexity', looks_like: 'Web, mobile, APIs, microservices, integrations, embedded software', impact: 'Coverage gaps across channels, browsers and devices', help: 'One platform across UI, API, mobile, desktop and embedded testing' },
    { pain: 'What to test, and test gaps', looks_like: 'Guesswork for each change; requirements without tests', impact: 'Defects escape to production; customer complaints', help: 'Tests generated from requirements, with requirement-to-result traceability' },
    { pain: 'Test maintenance', looks_like: 'Brittle scripts and flaky tests', impact: 'The automation budget goes on repairs, not coverage', help: 'Self-healing scripts; existing suites brought onto algoQA, not thrown away' },
    { pain: 'Shortage of skilled QA', looks_like: 'Automation engineers are hard to hire, or headcount is frozen', impact: 'Automation stalls; QA becomes the bottleneck', help: 'SaSo adds quality engineers, onshore and offshore, without new hires' },
    { pain: 'Pressure to adopt AI', looks_like: 'Leadership wants practical AI with measurable results', impact: 'AI pilots that never scale', help: 'AI-augmented quality engineering is a visible, measurable AI use case' },
    { pain: 'Regulated validation', looks_like: 'V&V and audit evidence for devices and banking', impact: 'Evidence takes as long as the testing', help: 'Traceability and an audit trail of who, or which agent, changed what' },
  ],
  triggers: [
    'Major digital transformation or application modernisation', 'Rapid growth in software development or release frequency',
    'A large manual QA team, or a manual-testing or QA outsourcing contract up for renewal', 'Scripted automation with high maintenance or flaky tests',
    'Difficulty hiring automation engineers, or a hiring freeze', 'Poor test coverage, frequent production defects or customer complaints about quality',
    'A new CTO, VP Engineering or Head of Quality Engineering', 'An AI transformation initiative, or AI-in-testing experiments that need to scale',
    'A DevOps / CI/CD rollout or a cloud migration', 'An acquisition or merger', 'Launch of a new web or mobile app, product or platform',
    'Regulatory or compliance-driven testing (FDA / IEC 62304 for devices; audit and traceability in banking)',
  ].map(text => ({ text })),
  say: [
    { say: '“The algoQA platform + AlgoShack quality engineers”, always together', avoid: 'Calling SaSo outsourcing or manual-testing services' },
    { say: 'Past results with “up to”, e.g. “saves up to 80% of testing and test-maintenance cost”', avoid: 'Guaranteed savings, guaranteed outcomes or pay-per-result pricing' },
    { say: 'Time and material, sized after discovery and estimation', avoid: 'Fixed outcome commitments' },
    { say: 'An onshore and offshore team', avoid: 'Naming countries for the delivery team' },
    { say: 'Your scripts, in your framework; move to SaaS whenever you’re ready', avoid: 'Anything that sounds like lock-in' },
  ],
  proof: [
    '64,000+ valid test cases and scripts generated for a medical-device customer, against 1,500 in its manual test plan',
    'Test automation for 20+ digital-commerce brands',
    '200,000 test cases generated and 3,000,000 test steps automated across customers (algoshack.com)',
  ].map(text => ({ text })),
  facts: [
    '17% of US online shoppers who abandoned a checkout did so because the website had errors or crashed (Baymard Institute, checkout usability survey, 2025)',
    '53% of mobile site visits are abandoned if a page takes longer than 3 seconds to load (Google, The Need for Mobile Speed, 2016)',
    'Poor software quality cost US organisations an estimated $2.41 trillion in 2022 (CISQ, The Cost of Poor Software Quality in the US, 2022)',
    '68% of organisations are using or planning generative AI in quality engineering; 72% of them report faster test automation from it (Capgemini, OpenText and Sogeti, World Quality Report 2024-25)',
  ].map(text => ({ text })),
  offers: [
    'A free Checkout Risk Scan: we run algoQA on one public journey of their website or app (search, product, cart, payment) on Android, iOS and web, and send a one-page report of failures, slow steps and coverage gaps within 5 working days. No access to their systems needed.',
    'A free 30-minute regression health check with their QA lead: how much of their regression is automated, where scripts break most, and what self-healing would save, written up as a one-page summary.',
    'A pilot on one journey: algoQA generates and runs the tests for one user journey of their choice in 2 weeks, so they see the coverage and maintenance savings on their own app.',
  ].map(text => ({ text })),
  negative: [
    'Hospitals, health systems, clinics or physician groups, or diagnostic-lab and imaging-centre chains', 'Payers, insurers, TPAs or insurance brokers',
    'Manufacturers, or consumer brands without their own commerce platform', 'Only run off-the-shelf or packaged software',
    'Large national or global banks, asset managers, wealth advisers, or brokers without their own platform',
    'IT services firms, QA and testing service providers, agencies, BPO / KPO firms or shared-services GCCs',
    'Fewer than about 10 developers, no meaningful QA function or very rare releases', 'Only want the cheapest manual testers, or guaranteed outcomes and pay-per-result pricing',
    'No budget for automation, or unwilling to evaluate AI', 'No identifiable engineering or QA decision maker', 'A very long procurement process with a small opportunity',
  ].map(text => ({ text })),
};

/** The saved playbook over the defaults, section by section (a section the team has not saved uses the default). */
export function mergePlaybook(saved: Partial<Playbook> | null | undefined): Playbook {
  const p = { ...DEFAULT_PLAYBOOK } as Playbook;
  if (!saved || typeof saved !== 'object') return p;
  for (const k of Object.keys(DEFAULT_PLAYBOOK) as (keyof Playbook)[]) {
    const v = saved[k];
    if (k === 'thresholds') { if (v && typeof v === 'object') p.thresholds = { ...DEFAULT_PLAYBOOK.thresholds, ...(v as Playbook['thresholds']) }; }
    // Champion was briefly a buying role; its people are Influencers now.
    else if (k === 'roles' && Array.isArray(v)) { const r = (v as BuyingRole[]).filter(x => x.key !== 'champion'); if (r.length) p.roles = r; }
    else if (Array.isArray(v) && v.length) (p as unknown as Record<string, unknown>)[k] = v;
  }
  return p;
}

/** Buying role from a job title, using each role's match words in order (first match wins). '' when none matches. */
export function buyingRoleForTitle(title: string | null | undefined, pb: Playbook): string {
  const t = ` ${(title ?? '').toLowerCase()} `.replace(/assistant vice president/g, 'avp').replace(/senior vice president/g, 'svp')
    .replace(/executive vice president/g, 'evp').replace(/vice[- ]president/g, 'vp').replace(/\s+/g, ' ');
  if (!t.trim()) return '';
  // Gatekeepers and budget holders first, so 'Head of Procurement' or 'Chief of Staff' is not read as a decision maker.
  const order = ['gatekeeper', 'budget_holder', 'decision_maker', 'operational_user', 'influencer', 'end_user'];
  const rank = (k: string) => { const i = order.indexOf(k); return i < 0 ? order.length : i; };
  for (const r of [...pb.roles].sort((a, b) => rank(a.key) - rank(b.key))) {
    const words = r.match.split(',').map(w => w.trim().toLowerCase()).filter(Boolean);
    if (words.some(w => new RegExp(`(^|[^a-z0-9])${w.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}([^a-z0-9]|$)`).test(t))) return r.key;
  }
  return '';
}
/** A contact's buying role: set by hand, else from the job title. */
export const buyingRoleOf = (c: { buying_role?: string | null; role?: string | null }, pb: Playbook) =>
  (c.buying_role === 'champion' ? 'influencer' : c.buying_role) || buyingRoleForTitle(c.role, pb);
export const ROLE_BADGE: Record<string, string> = {
  budget_holder: 'bg-indigo-100 text-indigo-800', decision_maker: 'bg-blue-100 text-blue-800', influencer: 'bg-sky-100 text-sky-800', operational_user: 'bg-teal-100 text-teal-800', end_user: 'bg-gray-100 text-gray-700',
  gatekeeper: 'bg-amber-100 text-amber-800', blocker: 'bg-red-100 text-red-800',
};

export const PRIORITIES = [
  { name: 'Top priority', badge: 'bg-red-700 text-white', icon: '🔴', meaning: (t: Playbook['thresholds']) => `Score ${t.top}+ out of 100: start outreach now.` },
  { name: 'Must watch', badge: 'bg-amber-500 text-white', icon: '🟠', meaning: (t: Playbook['thresholds']) => `Score ${t.watch}–${t.top - 1}: strong fit; watch for a trigger and warm up the champion.` },
  { name: 'Nurture', badge: 'bg-gray-200 text-gray-700', icon: '⚪', meaning: (t: Playbook['thresholds']) => `Score below ${t.watch}: keep in marketing nurture; do not spend sales time yet.` },
] as const;
export type PriorityName = (typeof PRIORITIES)[number]['name'];
export const priorityFor = (score: number | null | undefined, pb: Playbook) =>
  score == null ? null : PRIORITIES[score >= pb.thresholds.top ? 0 : score >= pb.thresholds.watch ? 1 : 2];

export type Breakdown = Record<string, { met: boolean; evidence: string }>;

/** India GCCs use the GCC scorecard. */
export const isGcc = (o: { segment?: string | null; gcc_status?: string | null }) => o.segment === 'India GCC' || (!o.segment && o.gcc_status === 'GCC');

/** "Not met" written only because nothing was found (older lookups did this): treated as not checked, not as a no. */
const noEvidence = (e?: string) => !e?.trim() || (!/\b(larger|above|exceeds|smaller|below|outside|only|offline|no in-house|does not build)\b/i.test(e)
  && /\bno( \w+){0,3} (evidence|information|data|details?|mention|sources?) (was )?found|\b(no|without) (public |clear |specific |direct )?(evidence|information|data|details?)\b|not (found|disclosed|published|available|confirmed|verified|specified|stated|checked|looked up)|could not (find|verify|confirm)|\bunclear\b|\bunknown\b/i.test(e));

/**
 * Score out of 100: points met ÷ points checked. A research criterion the lookup has not checked yet
 * (missing from the breakdown, e.g. added after the account was researched) is left out instead of counted as not met.
 * contactRanks are whoTheyAre ranks (1 decision maker, 2 engineering buyer, 3-4 QA buyer, 5-6 champion).
 */
export function scoreAccount(o: { icp_breakdown?: Breakdown | null; segment?: string | null; gcc_status?: string | null; hiring_qa?: string | null },
  contactRanks: number[], pb: Playbook) {
  const card = (isGcc(o) ? pb.gcc : pb.company).filter(c => c.active && c.points > 0);
  const b: Breakdown = { ...(o.icp_breakdown ?? {}) };
  if (!b.qa_hiring_now && (o.hiring_qa === 'Yes' || o.hiring_qa === 'No')) b.qa_hiring_now = { met: o.hiring_qa === 'Yes', evidence: o.hiring_qa === 'Yes' ? 'Open QA roles found' : 'No open QA roles found' };
  const buyer = contactRanks.some(r => r >= 1 && r <= 4), champion = contactRanks.some(r => r === 5 || r === 6), centreHead = contactRanks.some(r => r === 1 || r === 3 || r === 4);
  if (!o.icp_breakdown) return { score: null as number | null, points: 0, max: 0, items: [] as { c: Criterion; met: boolean | null; evidence: string }[], buyer, champion };
  let points = 0, max = 0;
  const items = card.map(c => {
    let met: boolean | null, evidence = '';
    if (c.check === 'buyer') met = buyer; else if (c.check === 'champion') met = champion; else if (c.check === 'centre_head') met = centreHead;
    else { const x = b[c.key]; met = x ? (x.met ? true : noEvidence(x.evidence) ? null : false) : null; evidence = x?.evidence ?? ''; }
    if (met !== null) { max += c.points; if (met) points += c.points; }
    return { c, met, evidence };
  });
  return { score: max ? Math.round((points / max) * 100) : null, points, max, items, buyer, champion };
}

/** Persona for a contact, from its whoTheyAre rank and title. */
export function personaKeyFor(rank: number, title: string | null | undefined): string {
  const t = (title ?? '').toLowerCase();
  if (/\b(v ?& ?v|verification|validation)\b/.test(t)) return 'regulated';
  if (/procurement|security|compliance|regulatory|vendor management/.test(t)) return 'gatekeeper';
  if (rank === 1) return /centre head|center head|site leader|managing director|india (head|centre|center)|gcc/.test(t) ? 'gcc_head' : 'economic';
  if (rank === 2) return 'engineering';
  if (rank === 3 || rank === 4) return 'qa';
  if (rank === 5 || rank === 6) return 'champion';
  return 'economic';
}

/** Persona from a job title alone (used by the outreach AI when the app does not send one). */
export function personaKeyForTitle(title: string | null | undefined): string {
  const t = ` ${(title ?? '').toLowerCase()} `;
  if (/\b(v ?& ?v|verification|validation)\b/.test(t)) return 'regulated';
  if (/procurement|information security|infosec|compliance|regulatory/.test(t)) return 'gatekeeper';
  if (/centre head|center head|site leader|gcc|managing director/.test(t)) return 'gcc_head';
  const qa = /\b(qa|quality|testing|test|sdet)\b/.test(t);
  if (qa && /\b(vp|vice president|head|director|chief)\b/.test(t)) return 'qa';
  if (qa || /architect|productivity/.test(t)) return 'champion';
  if (/\b(cto|cio|cdo|chief|founder|president)\b/.test(t)) return 'economic';
  if (/engineering|software|platform|technology|r ?& ?d|digital/.test(t)) return 'engineering';
  return 'economic';
}
