// Run after the store build. Read its output exactly as an HTML crawler would.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { load } from "cheerio";
import { inspect } from "./html.mjs";
import { compare } from "./review.mjs";
import { SITE_URL, GUIDE } from "../../src/seo/site.js";
import { enabledSizes, productLabel, sizeSummary } from "../../src/seo/schema.js";

const read = file => readFileSync(new URL("../../" + file, import.meta.url));
const products = JSON.parse(read("src/Data/productsSnapshot.json"));
const map = load(read("dist/sitemap.xml"), { xml: true });
const urls = map("url > loc").map((_, el) => map(el).text()).get();
const guide = load(read("dist" + GUIDE.path + ".html"));
const short = read("dist/llms.txt").toString();
const full = read("dist/llms-full.txt").toString();
const reports = urls.map(url => {
  const path = new URL(url).pathname;
  const html = read("dist" + (path === "/" ? "/index" : path) + ".html");
  const { page } = inspect(html, url);
  assert.equal(page.titleCount, 1, url);
  assert.equal(page.descriptionCount, 1, url);
  assert.equal(page.canonicals, 1, url);
  assert.equal(page.canonical, url);
  assert.equal(page.invalidJson, 0, url);
  assert.equal(page.headings.length, 1, url);
  assert.doesNotMatch(page.directives, /\bnoindex\b/i);
  return page;
});
assert(urls.includes(SITE_URL + GUIDE.path));
for (const page of compare(reports)) {
  assert(!page.issues.some(i => i.evidence.startsWith("Same ")), page.url);
}
for (const p of products) {
  const path = "/product/" + p._id;
  const page = reports.find(r => r.url === SITE_URL + path);
  assert(page?.product && page.hasOffer && page.hasPrice, path);
  assert.equal(page.headings[0], productLabel(p));
  assert.equal(page.description, page.intro);
  const $ = load(read("dist" + path + ".html"));
  const graph = $('script[type="application/ld+json"]').toArray().flatMap(el => JSON.parse($(el).text())["@graph"] || []);
  const product = graph.find(n => n["@type"] === "Product");
  assert.equal(product.name, page.headings[0]);
  assert.equal(product.offers.price, Number(p.price));
  assert.deepEqual(product.size, enabledSizes(p));
  assert.deepEqual($('[role="group"][aria-label="Size"] button').map((_, el) => $(el).text()).get(), product.size);
  assert.equal(guide('a[href="' + path + '"]').first().text(), product.name);
  const target = $('a[href^="' + GUIDE.path + '#"]').attr("href");
  assert(target && guide("#" + target.split("#")[1]).length === 1, "Missing size guide target");
  assert($('main a[href="/returns-refunds"]').length);
  for (const text of [short, full]) {
    const line = text.split("\n").find(l => l.includes("](" + page.url + ")"));
    assert(line?.includes(product.name) && line.includes(sizeSummary(p)), page.url);
  }
}
console.log("Verified " + urls.length + " sitemap pages and " + products.length + " product listings.");
