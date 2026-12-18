import { load, loadBuffer } from "cheerio";
import { review } from "./review.mjs";

const clean = s => (s || "").replace(/\s+/g, " ").trim();
const absolute = (href, base) => {
  if (!href) return "";
  try {
    const u = new URL(href, base);
    u.hash = "";
    return u.href;
  } catch { return ""; }
};

export function inspect(bytes, url, access = {}) {
  const $ = loadBuffer(bytes, { encoding: { defaultEncoding: "utf-8" } });
  const base = absolute($("base[href]").first().attr("href"), url) || url;
  const meta = name => $("head meta[name]").filter((_, el) => $(el).attr("name").toLowerCase() === name);
  const schemas = [];
  let invalidJson = 0;
  function visit(data, depth = 0) {
    if (!data || typeof data !== "object" || depth > 24) return;
    if (data["@type"]) schemas.push(data);
    for (const child of Object.values(data)) visit(child, depth + 1);
  }
  $('script[type="application/ld+json"]').each((_, el) => {
    try { visit(JSON.parse($(el).text())); } catch { invalidJson++; }
  });
  const types = [...new Set(schemas.flatMap(n => n["@type"]).filter(t => typeof t === "string"))];
  const product = schemas.find(n => [n["@type"]].flat().includes("Product"));
  const canon = $('head link[rel~="canonical"]');
  const description = meta("description");
  const tags = [...meta("robots").toArray(), ...meta("googlebot").toArray()];
  const links = [...new Set($("a[href]").map((_, el) =>
    absolute($(el).attr("href"), base)).get().filter(Boolean))];
  const content = ($("main").length ? $("main") : $("body")).clone();
  content.find("script,style,template,nav,footer,aside,[hidden]").remove();
  const body = clean(content.text());
  const intro = content.find("p").map((_, el) => clean($(el).text())).get().find(p => p.length >= 35) || "";
  const questions = [];
  content.find("h2,h3,h4").each((_, el) => {
    const q = clean($(el).text());
    if (/[?؟]$/.test(q) && !clean($(el).nextUntil("h1,h2,h3,h4").text())) questions.push(q);
  });
  const page = review({
    url, ...access, directives: [access.header, ...tags.map(el => $(el).attr("content"))].filter(Boolean).join(", "),
    title: clean($("head title").first().text()), titleCount: $("head title").length,
    description: clean(description.first().attr("content")), descriptionCount: description.length,
    canonical: absolute(canon.first().attr("href"), base), canonicals: canon.length,
    headings: content.find("h1").map((_, el) => clean($(el).text())).get().filter(Boolean),
    viewport: !!meta("viewport").length, unlabelled: $("img:not([alt])").length,
    words: body.split(/\s+/).filter(Boolean).length, intro: intro.slice(0, 400),
    hasIntro: !!intro, questions, invalidJson, types, product: !!product,
    productCopy: typeof product?.description === "string" ? clean(product.description) : "",
    hasOffer: !!product?.offers || types.includes("Offer") || types.includes("AggregateOffer"),
    hasPrice: /(?:[$€£₹]|PKR|USD|Rs\.?|EUR)\s*\d|\d\s*(?:[$€£₹]|PKR|USD|EUR)/i.test(body),
    hasDelivery: /\b(shipping|delivery|returns?|exchanges?)\b/i.test(body),
    article: !!content.find("article").length || types.some(t => /Article|BlogPosting/.test(t)),
    hasByline: !!content.find('[rel="author"],[itemprop="author"],.byline').length || /\b(?:by|written by)\s+\S+/i.test(body),
    evidence: !!content.find("cite,blockquote[cite]").length || content.find("a[href]").toArray().some(el => {
      const href = absolute($(el).attr("href"), base);
      return /^https?:/.test(href) && new URL(href).origin !== new URL(url).origin;
    }),
  });
  return { page, links };
}

// Only local UTF-8 files supplied by their owner can be edited. Use the
// parser's true head boundary and keep the rest of the source byte-for-byte.
export function draft(bytes, url) {
  const { page } = inspect(bytes, url);
  const source = bytes.toString("utf8");
  const $ = load(source, { sourceCodeLocationInfo: true });
  const at = $("head")[0]?.sourceCodeLocation?.endTag?.startOffset;
  if (!Number.isInteger(at) || source.includes("\uFFFD") || source.startsWith("\uFEFF") ||
      !/^<\/head\s*>/i.test(source.slice(at)) || /<%|\{\{|\{%/.test(source) ||
      [...source.matchAll(/<meta\b[^>]*?charset\s*=\s*["\x27]?([\w-]+)/gi)].some(m => !/^utf-?8$/i.test(m[1])))
    throw new Error("Use plain UTF-8 static HTML with an explicit closing head tag.");
  const encoded = s => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;").replaceAll('"', "&quot;");
  const lines = [];
  if (page.drafts.title) lines.push("<title>" + encoded(page.drafts.title) + "</title>");
  if (page.drafts.description) lines.push('<meta name="description" content="' + encoded(page.drafts.description) + '">');
  if (!lines.length) throw new Error("No safe automatic additions. Review the findings instead.");
  const output = Buffer.from(source.slice(0, at) + lines.join("\n") + "\n" + source.slice(at));
  const after = inspect(output, url).page;
  for (const [key, value] of Object.entries(page.drafts)) {
    if (after[key] !== value || after[key + "Count"] !== 1) throw new Error("Draft failed verification.");
  }
  return { output, after };
}
