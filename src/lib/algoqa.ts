// What AlgoShack / algoQA offers retail and digital commerce, and why it matters to each retail division.
// Source: the AlgoShack Target ICP deck (USA and India, 2026) and the AlgoShack retail brochure.
// Used by the outreach drafts (copied next to the Edge Function on deploy) and the "Our product" page.
// How algoQA is represented follows the ICP deck (sections 13-15): always "the algoQA platform + AlgoShack quality engineers",
// results with "up to", no other AlgoShack numbers.

export const ALGOQA_SUMMARY =
  'AlgoShack is an AI autonomous quality engineering company. Its algoQA platform helps teams transform from manual testing and brittle scripts to AI-augmented, autonomous quality engineering. Tests are generated from requirements by algoQA and reviewed by engineers; regression runs what each change touches, not everything every time; scripts heal themselves as the application changes; and the team gets more coverage without more people. It covers web, mobile, API, desktop and embedded applications, with requirement-to-result traceability. Two ways to buy: algoQA SaaS (the platform, run by the customer\'s team) or SaSo, algoQA platform-led services (the algoQA platform + AlgoShack quality engineers working with the customer\'s team, time and material, sized after discovery). Start where you are: from manual testing (automation without building a framework), from scripted Selenium, Playwright, Cypress or Appium suites (keep them; add AI-generated tests and self-healing) or from early AI experiments (a governed system across the whole test estate). The scripts stay in the customer\'s framework, and they can move to SaaS whenever ready. Runs on our cloud, their cloud, on-premise or fully air-gapped, with role-based access, SSO and a full audit trail; customer data never trains anyone else\'s model.';

/** Results and facts AlgoShack may quote (with "up to" for results). */
export const PROOF_POINTS = [
  'Saves up to 80% of testing and test-maintenance cost (a past result: always "up to", never a guarantee)',
  '64,000+ valid test cases and scripts generated for a medical-device customer, against 1,500 in its manual test plan',
  'Test automation for 20+ digital-commerce brands',
  '200,000 test cases generated and 3,000,000 test steps automated across customers (algoshack.com)',
  'A leading online beauty retailer (web, Android and iOS): 4,352 test cases and 29,659 test steps automated, 95% test automation coverage, 30+ defects found and 6x ROI compared with traditional automation (AlgoShack retail case study; do not name the retailer)',
];

/** Why AlgoShack, from the ICP deck (section 15). */
export const WHY_ALGOSHACK = [
  'We manage end-to-end automation with algoQA, not just the tool',
  'Industry focus on digital commerce, retail, medical devices, fintech and banking',
  'Deep experience in AI-enabled test automation',
  'Flexible engagement: QA strategy consulting, managed testing services, or the platform alone',
  'Quality at organisation level or project level',
];

/** From AlgoShack's retail brochure (the two-page PDF reps attach to Email 3). */
export const RETAIL_BROCHURE = `AlgoShack retail brochure (two pages; the rep attaches it to Email 3):
- Covers end-to-end automation for e-commerce platforms (Shopify, Magento, WooCommerce, BigCommerce), marketplaces, custom retail portals and apps, payment gateways (Razorpay, Stripe, PayPal), subscription platforms, CMS (Adobe Experience Manager) and inventory systems; UI, API and load automation.
- Retail testing challenges it names: frequent UI changes that break scripts; complex multi-step journeys and edge cases; consistency across web, mobile and in-store; third-party APIs, payment gateways and logistics; test data and privacy; peak-traffic sale events; AI-driven personalisation; languages and currencies; regression in tight release cycles.
- algoQA offerings: production-grade scripts (fewer reruns, lower execution cost), self-healing maintenance, regression intelligence (runs only the tests that matter), test-gap identification before release, test management, failure analysis; AI quality checks for AI features (accuracy, grounding, fairness and safety, security probes, drift).
- Case study: a leading online beauty retailer on web, Android and iOS: 4,352 test cases, 29,659 steps, 95% automation coverage, 30+ defects found, 6x ROI.`;

/** The headline outcomes, for the product page. */
export const OUTCOMES = [
  { value: 'up to 80%', label: 'less testing and test-maintenance cost' },
  { value: '200,000', label: 'test cases generated across customers' },
  { value: '3,000,000', label: 'test steps automated' },
  { value: '20+', label: 'digital-commerce brands automated' },
];

export interface DivisionValue {
  division: string;
  pain: string;      // what goes wrong for them today
  help: string;      // what algoQA does about it
  outcome: string;   // the business result, in their terms
  opener: string;    // a first line for outreach
  question: string;  // one good discovery question
}

export const DIVISION_VALUE: DivisionValue[] = [
  { division: 'Fashion and apparel',
    pain: 'New collections, sales and promotions change the app and website every week; a broken size filter, price or checkout during a sale costs revenue in hours.',
    help: 'algoQA regenerates and runs the affected journeys (search, size and fit, cart, offers, checkout, returns) on every release across web and app, and heals tests when pages change.',
    outcome: 'Sale launches go live on time with checkout and offers verified, and the QA team stops rewriting scripts every season.',
    opener: 'Every new drop and sale changes the storefront, and that is usually when checkout or offers break.',
    question: 'How long does a full regression of the app and website take before a big sale today?' },
  { division: 'Jewellery',
    pain: 'Store expansion, try-at-home, gold-rate pricing and omnichannel orders all depend on POS, inventory and app working together; one mismatch shows the wrong price or stock.',
    help: 'algoQA tests store POS, inventory, pricing and the app together, end to end, and reruns only what a release touches as stores are added.',
    outcome: 'New stores and festive campaigns launch with prices, stock and orders verified across store and online.',
    opener: 'Opening stores while selling online means every POS or pricing update has to work in every store and the app at once.',
    question: 'How do you check a POS or pricing change before it reaches all stores?' },
  { division: 'Beauty and care',
    pain: 'Personalised recommendations, offers, subscriptions and frequent app releases make regression long, and AI features can give wrong or unsafe answers.',
    help: 'algoQA automates regression of shopping journeys and adds AI checks (hallucination, grounding, drift) for recommendation and chat features.',
    outcome: 'Faster app releases with offers and recommendations checked, including the AI features.',
    opener: 'Personalisation and AI features add a new kind of testing: checking the answers, not just the screens.',
    question: 'How do you check that recommendations or AI answers are still right after a model update?' },
  { division: 'Consumer goods',
    pain: 'D2C sites, distributor and retailer portals and ERP integrations change often, and manual regression across them slows every release.',
    help: 'algoQA covers web, API and integration journeys in one platform and keeps tests working as systems change.',
    outcome: 'Releases across D2C and partner channels with less manual testing and fewer integration defects.',
    opener: 'Selling direct and through partners means every release touches several systems at once.',
    question: 'Which integration breaks most often after a release today?' },
  { division: 'Electronics',
    pain: 'Large catalogues, price changes, financing and exchange offers, and store plus online orders create many combinations to test.',
    help: 'algoQA generates tests for catalogue, pricing, offers and order journeys across store, web and app, and runs the ones each change affects.',
    outcome: 'Fewer pricing and checkout defects during launches and sale events, with regression in a fraction of the time.',
    opener: 'With thousands of SKUs and offers changing daily, it is hard to test every combination before a sale.',
    question: 'How much of your regression is automated today, and how much is still manual?' },
  { division: 'Pharmacy',
    pain: 'Prescriptions, substitutions, delivery slots and compliance rules make errors costly, and releases need evidence of what was tested.',
    help: 'algoQA traces every test to a requirement, keeps an audit trail of what ran, and automates app, web and API journeys.',
    outcome: 'Safer, faster releases with traceable test evidence for audits.',
    opener: 'In an online pharmacy a release has to be fast and provably correct.',
    question: 'How do you show what was tested in a release when someone asks?' },
  { division: 'Food delivery',
    pain: 'Several apps (customer, restaurant, rider), real-time tracking and payments, released many times a week; a regression in ordering or payment hits orders immediately.',
    help: 'algoQA runs the affected journeys across all three apps and APIs on every build, and heals tests as screens change.',
    outcome: 'Frequent releases without breaking ordering, payments or tracking.',
    opener: 'Shipping several apps many times a week leaves little room for full regression.',
    question: 'How do you decide which tests to run on each build today?' },
  { division: 'Quick commerce',
    pain: 'Ten-minute delivery depends on inventory, slots, pricing and dark-store systems staying in sync while the app changes constantly.',
    help: 'algoQA tests app, inventory and API journeys together and runs only what each change affects, inside the CI/CD pipeline.',
    outcome: 'Faster releases with stock, pricing and slots verified, even while expanding to new cities.',
    opener: 'Expanding to new cities means new stores, slots and stock rules in every release.',
    question: 'What breaks most often when you add a new city or dark store?' },
  { division: 'Home and furniture',
    pain: 'Configurable products, delivery and assembly booking, financing and store-plus-online journeys are complex to test end to end.',
    help: 'algoQA builds and maintains tests for configuration, pricing, delivery and order journeys across store, web and app.',
    outcome: 'Fewer order and delivery errors, and regression that keeps up with releases.',
    opener: 'Configurable products and delivery booking make each release harder to test end to end.',
    question: 'Where do customers report the most problems after a release?' },
  { division: 'Marketplaces',
    pain: 'Buyer and seller apps, catalogue, search, payments and payouts change constantly; test suites grow and break faster than teams can maintain them.',
    help: 'algoQA removes redundant tests, heals broken ones and runs regression intelligently, across UI, API and load.',
    outcome: 'Less time fixing tests, faster releases, and confidence at peak traffic.',
    opener: 'Large marketplaces tend to end up with test suites that cost more to maintain than they catch.',
    question: 'How much of your QA time goes into fixing tests rather than finding defects?' },
  { division: 'Logistics apps',
    pain: 'Tracking, routing, partner integrations and driver apps must stay reliable through frequent releases and peak volumes.',
    help: 'algoQA automates mobile, API and integration testing, with load testing for peaks, and keeps tests working as partners change.',
    outcome: 'Reliable releases of tracking and partner integrations, ready for peak volume.',
    opener: 'Every new delivery partner or route change is another integration to test.',
    question: 'How do you test partner integrations before they go live?' },
  { division: 'Travel and tickets',
    pain: 'Search, pricing, booking, payments and refunds across web and app, with spikes during sales and holidays; one fare or payment bug is very visible.',
    help: 'algoQA covers booking and payment journeys across web, app and API, with load testing and regression that runs only what changed.',
    outcome: 'Faster releases with booking, pricing and payments verified before peak demand.',
    opener: 'Sales and holiday peaks are exactly when a fare or payment defect does most damage.',
    question: 'How do you make sure booking and payments are tested before a big sale?' },
];

export const valueFor = (division?: string | null) => DIVISION_VALUE.find(d => d.division === division) ?? null;

/** The email campaign: a first email and up to four follow-ups, each with its own job. */
export interface SequenceStep { step: number; day: number; name: string; goal: string; guidance: string; words: string }
export const EMAIL_SEQUENCE: SequenceStep[] = [
  { step: 1, day: 0, name: 'First email', words: '130-180 words',
    goal: 'Earn a reply: introduce AlgoShack, say why them, give a striking stat, show what algoQA offers with numbers, ask an easy question.',
    guidance: 'Follow the EMAIL 1 parts in the system instructions exactly: greeting; a one-sentence introduction with an AlgoShack credential; why I am reaching out (the dated fact about them); one industry stat tied to this persona\'s KPI; two or three concrete things algoQA does for that problem with two AlgoShack numbers (a proof point and the retail case study); a one-word-answer ask; sign-off and opt-out line.' },
  { step: 2, day: 3, name: 'Follow-up 1 · new angle', words: '40-60 words',
    goal: 'A short nudge that adds something new, not "just checking in".',
    guidance: 'Reply in the same thread (subject "Re: ..."). Open with a different, specific pain for their division (from the division value) and one different proof point. End with a yes/no question.' },
  { step: 3, day: 7, name: 'Follow-up 2 · free offer and brochure', words: '60-90 words',
    goal: 'Give them something worth replying for: the free Email 3 offer, with the retail brochure attached.',
    guidance: 'Name the free offer from the playbook (e.g. the Checkout Risk Scan) and say in one line what they get and how fast. Tie it to one retail challenge from the brochure that fits them, quote the beauty-retailer case study (6x ROI, 95% automation coverage), and say the two-page retail brochure is attached. End with a yes/no question to start it.' },
  { step: 4, day: 14, name: 'Follow-up 3 · proof and a small start', words: '50-80 words',
    goal: 'Build trust and lower the risk of saying yes.',
    guidance: 'Use credibility from the ICP deck (200,000 test cases generated and 3,000,000 test steps automated across customers; 64,000+ test cases against a 1,500-case manual plan for a medical-device customer; runs on their cloud, on-premise or air-gapped; their scripts stay in their framework; the algoQA platform + AlgoShack quality engineers, time and material after discovery). Propose a small start: a pilot on one app or journey. Ask who the right person is if it is not them.' },
  { step: 5, day: 21, name: 'Follow-up 4 · polite close', words: '30-50 words',
    goal: 'Close the loop respectfully; break-up emails often get the most replies.',
    guidance: 'Say this is the last note, restate the one-line value, and leave the door open ("If testing speed becomes a priority before your next big release, I am happy to help"). No guilt, no pressure.' },
];

/** How the team runs the campaign. Shown on the Email campaign page. */
export const EMAIL_PLAYBOOK = [
  { title: 'Who to include', text: 'Accounts with a fit score of 51+ (High priority). Per account, 1–3 people: the decision maker, the engineering or QA buyer and the champion. Only people with a verified work email who are not marked "do not contact".' },
  { title: 'Make the first email irresistible', text: 'Open with their situation, not AlgoShack. Turn each capability into a plain benefit with a result (“Scripts that heal themselves: up to 80% less testing and test-maintenance cost”). Add proof, one easy ask with a fallback (“or introduce me to the right person”), and a P.S. with a free offer. The drafts follow this; check every fact about the prospect before sending.' },
  { title: 'Timing', text: 'Send Tuesday to Thursday, 9–11 am in their time zone. Follow-ups on day 3, 7, 14 and 21, in the same email thread. Stop the moment someone replies.' },
  { title: 'Stagger within an account', text: 'Start with the champion or engineering buyer; email the decision maker 2–3 days later with a different angle. Never send the same email to several people at one company.' },
  { title: 'Protect deliverability', text: 'Send from a real person’s mailbox, at most 30–50 new emails a day per mailbox, plain text, no attachments and no links in the first email. Warm up any new sending domain for 2–3 weeks first.' },
  { title: 'Stay compliant', text: 'Business contacts only, an opt-out line in every email, and honour opt-outs immediately (mark "do not contact"). India’s DPDP Act and the US CAN-SPAM Act apply.' },
  { title: 'Measure weekly', text: 'Track replies, positive responses and meetings booked in the Weekly Report. Aim for a 5–10% reply rate on well-targeted lists; if lower, change the first line and the question, not the volume.' },
];
