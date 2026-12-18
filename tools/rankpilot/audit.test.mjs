import test from "node:test";
import assert from "node:assert/strict";
import { inspect, draft } from "./html.mjs";
import { compare } from "./review.mjs";

const url = "https://example.org/";
const sample = (head = "", body = "") => Buffer.from(
  '<!doctype html><html><head><meta charset="utf-8">' + head + '</head>' +
  '<body><main><h1>Fit &amp; care</h1><p>Measure both feet and check the longer foot against the manufacturer’s chart before ordering.</p>' +
  body + '</main></body></html>'
);
test("the draft escapes titles, keeps content intact and cannot be applied twice", () => {
  const before = sample();
  const { output, after } = draft(before, url);
  assert.equal(after.title, "Fit & care");
  assert.equal(after.description, after.intro);
  assert.equal(output.toString().split("</head>")[1], before.toString().split("</head>")[1]);
  assert.throws(() => draft(output, url));
});
test("intentional indexing and canonical choices prevent drafts", () => {
  for (const head of ['<meta name="robots" content="noindex">', '<link rel="canonical" href="/elsewhere">']) {
    assert.throws(() => draft(sample(head), url));
  }
  assert.deepEqual(inspect(sample(), url, { header: "noindex" }).page.drafts, {});
});
test("duplicates and crawler controls are reported separately", () => {
  const bytes = sample("<title>Size guide</title>");
  const a = inspect(bytes, url, { google: true, oai: false }).page;
  const b = inspect(bytes, url + "fit").page;
  compare([a, b]);
  assert(a.issues.some(i => i.area === "GEO" && i.evidence.includes("OAI-SearchBot")));
  assert(b.issues.some(i => i.evidence.includes("Same title")));
});
test("malformed JSON-LD and unanswered headings need review", () => {
  const { page } = inspect(sample('<script type="application/ld+json">{</script>', "<h2>Delivery?</h2>"), url);
  assert.equal(page.invalidJson, 1);
  assert.deepEqual(page.questions, ["Delivery?"]);
});
test("product offers, alternative text and internal links", () => {
  const body = '<script type="application/ld+json">{"@graph":[{"@type":"Product","offers":{"@type":"Offer"}}]}</script>' +
    '<img src="/pair.jpg"><img alt="" src="/rule.png"><a href="/returns#how">Returns</a>';
  const { page, links } = inspect(sample("", body), url);
  assert(page.product && page.hasOffer);
  assert.equal(page.unlabelled, 1);
  assert.deepEqual(links, [url + "returns"]);
});
