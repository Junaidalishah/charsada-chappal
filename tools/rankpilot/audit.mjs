import https from "node:https";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { readFile, writeFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";
import robotsParser from "robots-parser";
import ipaddr from "ipaddr.js";
import { load } from "cheerio";
import { inspect, draft } from "./html.mjs";
import { compare } from "./review.mjs";

const bot = "RankPilot";
const cap = 3_000_000;
const delay = { ms: 900, last: 0 };
const skip = /(?:^|\/)(?:admin|wp-admin|cart|checkout|account|login|logout|signout|orders?|profile|signup|reset-password|delete|unsubscribe)(?:[./;]|$)|\.(?:jpe?g|avif|png|gif|webp|pdf|zip|mp4|svg|woff2?|ico|js|css)$/i;
function accepted(u, origin) {
  if (u.protocol !== "https:" || u.port || u.username || u.password ||
      u.search || u.origin !== origin || u.hostname.startsWith("[") ||
      isIP(u.hostname) || !u.hostname.includes(".") || u.href.length > 2048) return false;
  try { return !skip.test(decodeURIComponent(u.pathname)); }
  catch { return false; }
}
async function request(url) {
  const u = new URL(url);
  const addresses = await lookup(u.hostname, { all: true });
  if (!addresses.length || addresses.some(a => ipaddr.process(a.address).range() !== "unicast"))
    throw new Error("Public IP addresses required");
  // Pin this request to the checked address. Leave the hostname for TLS.
  const chosen = addresses.find(a => a.family === 4) || addresses[0];
  await sleep(Math.max(0, delay.ms + delay.last - Date.now()));
  delay.last = Date.now();
  return new Promise((resolve, reject) => {
    const req = https.get(u, {
      agent: false, family: chosen.family, autoSelectFamily: false,
      lookup: (_host, _opts, done) => done(null, chosen.address, chosen.family),
      signal: AbortSignal.timeout(15000),
      headers: { "User-Agent": "RankPilot/1.0", "Accept-Encoding": "identity" },
    }, res => {
      const chunks = [];
      let size = 0;
      res.on("error", reject);
      res.on("data", chunk => {
        size += chunk.length;
        if (size > cap) res.destroy(new Error("Body exceeds 3 MB"));
        else chunks.push(chunk);
      });
      res.on("end", () => {
        if (res.headers["content-encoding"] && res.headers["content-encoding"] !== "identity")
          return reject(new Error("Unsupported transfer encoding"));
        resolve({ status: res.statusCode, headers: res.headers, bytes: Buffer.concat(chunks) });
      });
    });
    req.on("error", reject);
  });
}

async function scan(start, limit) {
  const { origin } = start;
  const robotsURL = origin + "/robots.txt";
  const robot = await request(robotsURL);
  if (![200, 404, 410].includes(robot.status) ||
      (robot.status === 200 && /<html[\s>]/i.test(robot.bytes.toString("utf8"))))
    throw new Error("Cannot establish crawl policy. Check robots.txt (" + robot.status + ") and the final host.");
  const policy = robotsParser(robotsURL, robot.status === 200 ? robot.bytes.toString("utf8") : "");
  const seconds = Number(policy.getCrawlDelay(bot) || 0);
  if (!Number.isFinite(seconds) || seconds > 60) throw new Error("Long crawl delay. Use local HTML instead.");
  delay.ms = Math.max(delay.ms, 1000 * seconds);
  const pages = [], skipped = [], redirects = [], seen = new Set(), queue = [], maps = [];
  function enqueue(href, first = false) {
    try {
      const u = new URL(href, origin);
      u.hash = "";
      if (seen.size >= 2000 || seen.has(u.href) || !accepted(u, origin)) return;
      seen.add(u.href);
      if (first) queue.unshift(u.href);
      else queue.push(u.href);
    } catch { /* Ignore malformed links. */ }
  }
  enqueue(start.href);
  const sitemaps = policy.getSitemaps();
  if (!sitemaps.length) sitemaps.push(origin + "/sitemap.xml");
  let limited = false;
  let attempts = 0;
  while (pages.length < limit && attempts < 2 * limit + 4 && !limited) {
    const map = (attempts === 1 || !queue.length) && maps.length < 3 && sitemaps.length;
    if (!queue.length && !map) break;
    let url = map ? sitemaps.shift() : queue.shift();
    attempts++;
    try {
      const u = new URL(url);
      if (!accepted(u, origin)) {
        skipped.push({ url, reason: "Outside allowed site scope" }); continue;
      }
      if (map) maps.push(url);
      if (policy.isAllowed(url, bot) !== true) {
        skipped.push({ url, reason: "Crawl policy" }); continue;
      }
      const { status, headers, bytes } = await request(url);
      if ([301, 302, 303, 307, 308].includes(status) && headers.location) {
        const to = new URL(headers.location, url);
        if (!accepted(to, origin)) {
          skipped.push({ url, reason: "Redirect outside scope. Start again with the final public HTTPS address." });
        } else {
          redirects.push({ url, to: to.href, status });
          if (!map) enqueue(to.href, true);
          else sitemaps.unshift(to.href);
        }
        continue;
      }
      if (status !== 200) {
        skipped.push({ url, reason: "HTTP " + status });
        if ([429, 503].includes(status)) limited = true;
        continue;
      }
      if (map) {
        const xml = load(bytes.toString("utf8"), { xml: true });
        const items = xml("urlset > url > loc, sitemapindex > sitemap > loc").slice(0, 1000);
        if (!items.length) skipped.push({ url, reason: "No readable XML sitemap entries" });
        items.each((_, el) => {
          const href = xml(el).text().trim();
          if (xml(el).parent().is("sitemap")) sitemaps.push(href);
          else enqueue(href);
        });
        continue;
      }
      if (!/^(text\/html|application\/xhtml\+xml)\b/i.test(headers["content-type"] || "")) {
        skipped.push({ url, reason: "Non-HTML response" }); continue;
      }
      const { page, links } = inspect(bytes, url, {
        status, header: headers["x-robots-tag"] || "",
        google: policy.isAllowed(url, "Googlebot"), oai: policy.isAllowed(url, "OAI-SearchBot"),
      });
      pages.push(page);
      for (const link of links) enqueue(link);
    } catch (e) { skipped.push({ url, reason: e.message }); }
  }
  return { robotsStatus: robot.status, sitemapAttempts: maps, redirects, skipped, limited, pages: compare(pages) };
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true, options: {
      limit: { type: "string" }, html: { type: "string" }, draft: { type: "string" }
    }
  });
  const limit = Number(values.limit ?? 12);
  if (positionals.length !== 1 || !Number.isInteger(limit) || limit < 1 || limit > 50 ||
      (values.draft && !values.html)) {
    throw new Error("node audit.mjs https://www.example.com/ [--limit 12] [--html source.html --draft review.html]");
  }
  const start = new URL(positionals[0]);
  start.hash = "";
  if (!accepted(start, start.origin)) throw new Error("Use a public HTTPS page on the final host without query parameters.");
  let report;
  if (values.html) {
    const bytes = await readFile(values.html);
    if (bytes.length > cap) throw new Error("File exceeds 3 MB");
    report = { mode: "local", pages: [inspect(bytes, start.href).page] };
    if (values.draft) {
      const { output, after } = draft(bytes, start.href);
      await writeFile(values.draft, output, { flag: "wx" });
      report.draft = { file: values.draft, after };
    }
  } else {
    report = { mode: "public", ...await scan(start, limit) };
  }
  console.log(JSON.stringify({ checkedAt: new Date().toISOString(), ...report }, null, 2));
  if (!report.pages.length) process.exitCode = 2;
}
main().catch(e => { console.error(e.message); process.exitCode = 1; });
