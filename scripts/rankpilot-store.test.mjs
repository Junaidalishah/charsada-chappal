import { readFileSync } from "node:fs";
import { productTitle, productLabel, productIntro, enabledSizes, sizeSummary, productSchema } from "../src/seo/schema.js";
import { GUIDE, PAGES } from "../src/seo/site.js";

const catalog = JSON.parse(readFileSync(new URL("../src/Data/productsSnapshot.json", import.meta.url), "utf8"));

function check(ok, message) {
  if (!ok) throw new Error(message);
}

const testProduct = {
  _id: "sample", name: "Gol T", price: 4000, stock: 3,
  sizes: ["PAK 13 / EU 46", "PAK 9 / EU 42", "PAK 6 / EU 39", "PAK 7 / EU 40"],
  disabledSizes: ["PAK 7 / EU 40"], colors: [{ name: "Brown" }],
};
const other = { ...testProduct, colors: [{ name: "Black" }, { name: "Brown" }] };
check(productTitle(testProduct) !== productTitle(other), "Duplicate variant title");
check(productIntro(other).includes("Black or Brown"), "Lost a colour option");
check(sizeSummary(testProduct) === "PAK 6, 9, 13", "Sparse or disabled sizes");
check(sizeSummary({ ...other, stock: 0 }) === "Out of stock", "No stock");
check(enabledSizes(null).length === 0, "Empty initial product");
check(!productSchema(testProduct).size.includes("PAK 7 / EU 40"), "Disabled size in markup");
check(!JSON.stringify(GUIDE.sections).includes("PAK 6–13"), "Fixed size range in buying guide");
check(!PAGES["/shop"].description.includes("all sizes"), "Storewide availability promise");
check(catalog.length > 0, "Empty product snapshot");
const titles = new Set();
const summaries = new Set();
for (const item of catalog) {
  const node = productSchema(item);
  check(node.name === productLabel(item), "Product name drift");
  check(node.description.startsWith(productIntro(item)), "Product summary drift");
  check(node.offers.price === Number(item.price), "Offer price drift");
  check(node.url.endsWith("/product/" + item._id), "Changed product URL");
  check(JSON.stringify(node.size) === JSON.stringify(enabledSizes(item)), "Size drift");
  check(!titles.has(productTitle(item)), "Duplicate title for " + item._id);
  check(!summaries.has(productIntro(item)), "Duplicate summary for " + item._id);
  titles.add(productTitle(item));
  summaries.add(productIntro(item));
}
console.log("Product checks passed for " + catalog.length + " listings.");
