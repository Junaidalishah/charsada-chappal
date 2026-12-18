// Review loaded facts independently of the transport and HTML parser.
export function review(page) {
  const issues = [];
  const drafts = {};
  const note = (area, priority, evidence, action) =>
    issues.push({ area, priority, evidence, action });
  const seo = (priority, evidence, action) => note("SEO", priority, evidence, action);
  const excluded = /\b(noindex|none)\b/i.test(page.directives);
  if (excluded) seo(1, page.directives, "Check whether this URL should be indexed. Keep deliberate exclusions.");
  if (page.google === false) seo(1, "Googlebot is disallowed", "Review this path against the intended crawl policy.");
  if (page.oai === false) note("GEO", 2, "OAI-SearchBot is disallowed", "Confirm whether ChatGPT search should access this URL.");
  if (/\bnosnippet\b|max-snippet:\s*0\b/i.test(page.directives)) {
    note("AEO", 2, page.directives, "Check whether the snippet restriction is intentional.");
  }
  if (page.words < 10) seo(2, "Very little initial HTML text", "Inspect the rendered page before drawing conclusions about content.");
  if (!page.title || page.titleCount > 1)
    seo(2, page.titleCount + " title elements, first value “" + page.title + "”", "Use a single title that distinguishes this page.");
  if (!page.description || page.descriptionCount > 1)
    seo(3, page.descriptionCount + " descriptions, first value “" + page.description + "”", "Provide one accurate page summary.");
  if (page.headings.length !== 1)
    seo(2, page.headings.length + " nonempty H1s", "Check that the primary topic is clear in the heading structure.");
  if (!page.canonical || page.canonicals !== 1)
    seo(3, page.canonicals + " canonical links, first target “" + (page.canonical || "") + "”", "Confirm the preferred URL before editing canonical tags.");
  else if (page.canonical !== page.url) seo(3, "Canonical points to " + page.canonical, "Verify the alternate URL is intentional.");
  if (!page.viewport) seo(3, "No viewport tag", "Test on mobile and set an appropriate viewport.");
  if (page.unlabelled) seo(3, page.unlabelled + " images without alt attributes", "Describe informative images. Use empty alt text for decoration.");
  if (page.invalidJson) seo(2, page.invalidJson + " unreadable JSON-LD blocks", "Repair the JSON syntax and validate the rendered data.");
  if (page.product) {
    if (!page.hasOffer) seo(2, "Product without an offer in its JSON-LD", "Check for linked offers and validate actual retail price, currency and availability.");
    if (!page.hasPrice) note("GEO", 2, "No visible price pattern found", "Check displayed prices against offers and the catalogue.");
    if (!page.hasDelivery) note("AEO", 3, "No delivery or return terms found in main text", "Link to the applicable shipping and return terms near the buying decision.");
  } else if (page.article && !page.hasByline) {
    note("GEO", 3, "No clear byline detected", "Credit the actual author or team and make supporting sources easy to inspect.");
  }
  if (page.questions.length) {
    for (const q of page.questions.slice(0, 5)) note("AEO", 3, q, "Check that a direct answer follows this question.");
  }
  if (!page.hasIntro && !page.product)
    note("AEO", 3, "No introductory paragraph detected", "Where useful, answer the visitor’s main question in the first paragraph.");
  if (page.article && !page.evidence)
    note("GEO", 3, "No citation or external reference detected", "Review factual claims for original evidence or links to primary sources.");
  const primary = page.headings[0];
  const allowDraft = !excluded && page.google !== false &&
    (page.canonicals === 0 || (page.canonicals === 1 && page.canonical === page.url));
  if (allowDraft && !page.titleCount && page.headings.length === 1 && primary.length <= 100)
    drafts.title = primary;
  if (allowDraft && !page.descriptionCount && page.intro.length >= 45 && page.intro.length <= 180)
    drafts.description = page.intro;
  return { ...page, issues, drafts };
}

export function compare(pages) {
  for (const key of ["title", "description", "productCopy"]) {
    const groups = new Map();
    for (const page of pages) {
      const value = page[key]?.toLowerCase().trim();
      if (!value) continue;
      if (!groups.has(value)) groups.set(value, []);
      groups.get(value).push(page);
    }
    for (const group of groups.values()) {
      if (group.length < 2) continue;
      for (const page of group) page.issues.push({
        area: "SEO", priority: key === "description" ? 3 : 2,
        evidence: "Same " + key + " on " + group.filter(p => p !== page).map(p => p.url).join(", "),
        action: "Check whether the pages represent distinct choices. Use verified differences such as colour or model. Preserve existing URLs until you confirm any duplicates."
      });
    }
  }
  for (const page of pages) page.issues.sort((a, b) => a.priority - b.priority);
  return pages;
}
