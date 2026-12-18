# RankPilot

Review public HTML for technical SEO, direct answers (AEO) and information that AI search engines can verify (GEO). The command prints JSON. It never publishes content or makes changes to the scanned website.

## Run from the repository root

Use Node.js 22.12+ and npm. The scanner is isolated from the store's production dependencies.

```sh
npm --prefix tools/rankpilot ci --ignore-scripts
npm --prefix tools/rankpilot test
node scripts/rankpilot-store.test.mjs
node tools/rankpilot/audit.mjs https://www.charsaddachappal.store/ --limit 12
```

Replace the URL with another site's final HTTPS address. Use --limit 1 for a single page or up to 50 for a sample. Run from a trusted local machine. Keep the report private if it contains business data. Exit code 2 indicates that no pages could be inspected. Exit code 1 indicates a command or network error.

## Make a local draft

```sh
node tools/rankpilot/audit.mjs https://www.example.com/ --html index.html --draft review.html
```

Use plain, trusted UTF-8 HTML with an explicit closing head tag. The tool fills only absent title and description tags from an unambiguous heading or a complete short paragraph. It checks the new file in memory before writing and refuses to overwrite an existing path. Check the proposed wording, indexing policy and deployed output. For CMS or React sites, edit the data and components responsible for generating the page instead of replacing a rendered file.

## Review the results

- Priority 1 covers possible crawl and index exclusions. Confirm intent before changing any directive.
- Priority 2 covers potential search, product data and rendering issues. Priority 3 is editorial or technical review.
- Compare duplicate pages against the catalogue. Use distinguishing facts in titles, headings, text and markup, preserving URLs unless a migration has been agreed.
- Test common questions against displayed facts, policies and availability. Do not invent missing facts, reviews or citations.
- Compare a second report on the same URLs after a release. Review actual impressions, clicks and conversions in authorised analytics. These checks cannot establish rankings, index coverage, actual AI citations or causality.

## Scope

The public scanner reads initial HTML, same-origin links without query strings and up to three plain XML sitemap responses. It uses its own crawler identity, honours robots rules and crawl delay, caps body size at 3 MB and stops on rate limits or service unavailable. It skips private IPs, nonstandard ports and common account or checkout routes. Use the final canonical host. It does not render JavaScript or follow cross-host redirects. Local mode skips HTTP and robots checks. English text heuristics and limited currency patterns require human review. JSON-LD checks are partial. Validate eligible products in Google's Rich Results Test.

## Store changes

After building the store, run `node tools/rankpilot/verify-store.mjs` to compare the generated pages, size selectors, product markup, sitemap and text exports with the build snapshot.

The Charsadda Chappal patch uses the catalogue's actual colour options and enabled sizes across product cards, headings, metadata, structured data, guide links and text exports. The build snapshot can go stale. Rebuild when stock or prices change. The existing build can refresh tracked catalogue and image files, so review those separately. Recheck all four product URLs, their size selectors, variant images, structured data, and both text exports. Confirm whether both brown Gol T options represent different products. Return-window wording needs a decision by the store owner.
