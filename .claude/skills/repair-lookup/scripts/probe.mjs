// Runs lookups on a live page in the project's Chrome and prints what they match. It never clicks
// or types. For the options, see ../SKILL.md. Run it from the project's root folder.
import { access, readFile } from "node:fs/promises";
import { createRequire, register } from "node:module";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

register("./resolve.mjs", import.meta.url);

// The project's own copy of the package, wherever this skill is installed.
const { resolve: resolvePackage } = createRequire(join(process.cwd(), "package.json"));
const { accessibilityTree, collectMisses, describeQuery, diagnoseFailure, locateAll, openBrowser } =
  await import(pathToFileURL(resolvePackage("@rilexus/browser")).href);

/** The queries that a locator's candidate can use. */
const CANDIDATE_QUERIES = ["role", "labelText", "testId", "id", "selector"];

const { values: options } = parseArgs({
  options: {
    report: { type: "string" },
    module: { type: "string" },
    locator: { type: "string", multiple: true, default: [] },
    args: { type: "string", default: "[]" },
    query: { type: "string", multiple: true, default: [] },
    url: { type: "string" },
    profile: { type: "string" },
    lang: { type: "string" },
    tree: { type: "boolean", default: false },
    "tree-within": { type: "string" },
    wait: { type: "string", default: "5000" },
    "keep-open": { type: "boolean", default: false },
  },
});

/** Imports the locator that `--module` exports as `name`. */
async function exportedLocator(name) {
  if (!options.module) throw new Error(`Give --module with the file that exports ${name}.`);
  const value = (await import(pathToFileURL(resolve(options.module)).href))[name];
  if (value === undefined) throw new Error(`${options.module} doesn't export ${name}.`);
  return typeof value === "function" ? value(...JSON.parse(options.args)) : value;
}

/** A locator for one query. */
function locatorFor(query) {
  if (!CANDIDATE_QUERIES.includes(query.by)) {
    throw new Error(`Can't run a query by ${query.by}. Use ${CANDIDATE_QUERIES.join(", ")}.`);
  }
  return { intent: `the element ${describeQuery(query)}`, candidates: [{ query }] };
}

/** The locators in a report's query: those that found nothing, or the click and its result. */
function reportLocators(query) {
  if (query.by === "verify") return [query.clicked, query.locator];
  if (query.by === "helper") return (query.misses ?? []).map((miss) => miss.locator);
  return CANDIDATE_QUERIES.includes(query.by) ? [locatorFor(query)] : [];
}

/** Describes an element in one line: its tag, main attributes, text, and size. */
function describeElement(page, element) {
  return page.evaluateOn(
    element,
    `function () {
      const { width, height } = this.getBoundingClientRect();
      const attributes = [...this.attributes]
        .filter((a) => /^(id|name|role|aria-|data-|href|type|placeholder|title|contenteditable)/.test(a.name))
        .map((a) => " " + a.name + "=" + JSON.stringify(a.value.slice(0, 60)))
        .join("");
      const text = (this.innerText ?? "").replace(/\\s+/g, " ").trim().slice(0, 60);
      return "<" + this.tagName.toLowerCase() + attributes + "> " +
        (text ? JSON.stringify(text) + " " : "") + Math.round(width) + "x" + Math.round(height);
    }`,
  );
}

/** Waits up to `--wait` for `locator` to find something, and returns its matches and misses. */
async function waitForMatches(page, locator) {
  const deadline = Date.now() + Number(options.wait);
  while (true) {
    const { value: matches, misses } = await collectMisses(() => locateAll(page, locator));
    if (matches.length > 0 || Date.now() >= deadline) return { matches, misses };
    await new Promise((done) => setTimeout(done, 250));
  }
}

/** Opens `url` in the tab, and waits up to 15 seconds until it has loaded. */
async function open(page, url) {
  if (options.lang) {
    // An empty user agent keeps Chrome's own.
    await page.send("Emulation.setUserAgentOverride", {
      userAgent: "",
      acceptLanguage: options.lang,
    });
    await page.send("Emulation.setLocaleOverride", { locale: options.lang });
  }
  await page.navigate(url);
  const deadline = Date.now() + 15_000;
  // The tab shows about:blank until the address starts to load.
  const isLoaded = "location.href !== 'about:blank' && document.readyState === 'complete'";
  while (!(await page.evaluate(isLoaded).catch(() => false)) && Date.now() < deadline) {
    await new Promise((done) => setTimeout(done, 200));
  }
}

/** Prints what `locator` and each of its candidates find. */
async function probe(page, locator, label) {
  console.log(`\n## ${label}: ${locator.intent}`);
  const { matches, misses } = await waitForMatches(page, locator);
  const index = locator.index ?? 0;
  if (matches.length === 0) {
    console.log(`Finds nothing. Not found: ${misses.at(-1)?.notFound ?? locator.intent}`);
  } else {
    const missing = matches[index] ? "" : ", which is missing";
    console.log(`Finds ${matches.length}. locate() returns match ${index}${missing}.`);
    for (const [at, element] of matches.slice(0, 10).entries()) {
      console.log(`  ${at === index ? "→" : " "} ${at}: ${await describeElement(page, element)}`);
    }
  }
  for (const [at, candidate] of locator.candidates.entries()) {
    const { query, where } = candidate;
    const all = await locateAll(page, { ...locator, candidates: [{ query }] });
    const kept = where ? await locateAll(page, { ...locator, candidates: [candidate] }) : all;
    const passed = where ? `, ${kept.length} pass its where` : "";
    console.log(`  candidate ${at}: ${JSON.stringify(query)} matches ${all.length}${passed}`);
  }
  if (locator.verify) {
    const [[kind, expected]] = Object.entries(locator.verify);
    console.log(`  verify: after a click, ${expected.intent} ${kind} (not clicked)`);
  }
}

const report = options.report ? JSON.parse(await readFile(options.report, "utf8")) : undefined;
const url = options.url ?? report?.url;
if (!url) throw new Error("Give --url, or --report with a report that has an address.");
const profileDir = options.profile ?? report?.profileDir;
if (!profileDir) throw new Error("Give --profile with the Chrome profile that the flows use.");
await access(profileDir).catch(() => {
  throw new Error(`There's no Chrome profile in ${profileDir}.`);
});

// Load the project's code first, so that a mistake shows before a tab opens.
const locators = [
  ...options.query.map((query) => [locatorFor(JSON.parse(query)), "query"]),
  ...(await Promise.all(options.locator.map(async (name) => [await exportedLocator(name), name]))),
];
const treeWithin = options["tree-within"] && (await exportedLocator(options["tree-within"]));

const browser = await openBrowser({ profileDir });
try {
  const page = await browser.newTab();
  try {
    await open(page, url);
    const now = await page.evaluate(
      "({ url: location.href, language: document.documentElement.lang, readyState: document.readyState })",
    );
    const address = now.url.length > 120 ? `${now.url.slice(0, 120)}…` : now.url;
    console.log(`# ${address} (lang ${JSON.stringify(now.language)}, ${now.readyState})`);
    const primary = (language) => language.toLowerCase().split(/[-_]/)[0];
    if (options.lang && primary(now.language) !== primary(options.lang)) {
      console.log(`The page isn't in "${options.lang}". The site might use an account setting.`);
    }
    if (report) {
      const { kind, reason } = diagnoseFailure(now, report.rules);
      console.log(`Page now: ${kind}. ${reason}`);
      console.log(`Diagnosis then: ${report.diagnosis.kind}. ${report.diagnosis.reason}`);
      console.log(`Report: ${report.flow} at ${report.at}, version ${report.version}`);
      console.log(report.message);
      const reported = reportLocators(report.query);
      if (reported.length === 0) {
        console.log("\nThe probe can't run the report's lookup. Find it from `path` and `query`.");
      }
      for (const [at, locator] of reported.entries()) {
        await probe(page, locator, `report lookup ${at}`);
      }
    }
    for (const [locator, label] of locators) await probe(page, locator, label);
    if (treeWithin) {
      const { matches } = await waitForMatches(page, treeWithin);
      const element = matches[treeWithin.index ?? 0];
      console.log(`\n## Tree within ${options["tree-within"]}`);
      console.log(element ? await accessibilityTree(page, element) : "It finds nothing.");
    }
    if (options.tree) {
      console.log("\n## Tree");
      console.log(await accessibilityTree(page, undefined));
    }
  } finally {
    if (!options["keep-open"]) await page.close().catch(() => {});
  }
} finally {
  await browser.close();
}
