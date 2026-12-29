/** Reading the results page that a search leads to. */

import type { Page } from "@rilexus/browser";
import { type HTMLElement, parse } from "node-html-parser";
import { byTestId, readMain, textOf } from "../../helpers/content.js";

export interface SearchResults {
  /** Number of result pages. `groups` holds only the first one. */
  pageCount: number;
  /** What the page says when it doesn't show all matches, or null. */
  limitNotice: string | null;
  groups: ResultGroup[];
}

/** A company and the publications that the page lists below it. */
export interface ResultGroup {
  /** Null for publications that the page lists without a company above them. */
  company: Company | null;
  publications: Publication[];
}

export interface Company {
  name: string;
  /** Such as `Amtsgericht München`. */
  court: string | null;
  /** With the register type, such as `HRB 6684` or `Genossenschaftsregister 360001`. */
  registerNumber: string | null;
  euid: string | null;
  /** Such as `Aktuell`. */
  status: string | null;
  /** As `YYYY-MM-DD`. */
  lastUpdated: string | null;
}

export interface Publication {
  /** The company that published it, with its seat. It can differ from the group's company. */
  company: string;
  /** Such as `Rechnungslegung / Finanzberichte`. */
  category: string;
  /** Such as `Bundesanzeiger`. */
  source: string | null;
  title: string;
  /** As `YYYY-MM-DD`. */
  date: string | null;
  language: string | null;
  /** The company named below the title, such as the parent company in a § 264 HGB notice. */
  relatedCompany: string | null;
  /** Such as `Ergänzung der Veröffentlichung vom 29.09.2014`. */
  note: string | null;
  /** Subsidiaries that this publication exempts from publishing their own (Befreite Unternehmen). */
  exemptedCompanies: string[];
  /** Opens the publication, after a CAPTCHA. The address is encrypted and might expire. */
  url: string | null;
}

/** Waits for the results that a click on "Suchen" leads to, and reads them. */
export async function readResults(page: Page): Promise<SearchResults> {
  return parseResults(await readMain(page, "searchResultTable"), await page.url());
}

/** @param baseUrl The page's address, which its links are relative to. */
export function parseResults(html: string, baseUrl: string): SearchResults {
  const root = parse(html);
  const table = byTestId(root, "searchResultTable");
  const pageCount = /^([\d.]+) Seiten?$/.exec(textOf(byTestId(root, "pages")) ?? "")?.[1];
  if (!table || !pageCount) throw new Error("The results page has an unknown format.");

  const groups: ResultGroup[] = [];
  for (const row of table.querySelectorAll("tbody tr")) {
    if (row.getAttribute("data-testid") === "companyHeader") {
      groups.push({ company: parseCompany(row), publications: [] });
      continue;
    }
    if (groups.length === 0) groups.push({ company: null, publications: [] });
    groups.at(-1)?.publications.push(parsePublication(row, baseUrl));
  }
  return {
    pageCount: Number(pageCount.replaceAll(".", "")),
    limitNotice: textOf(byTestId(root, "search-results-limit-info")),
    groups,
  };
}

function parseCompany(row: HTMLElement): Company {
  const name = textOf(byTestId(row, "company-name"));
  if (!name) throw new Error("A company in the results has no name.");
  const lines = (row.querySelector("th")?.querySelectorAll("p") ?? []).map((line) => textOf(line));
  return {
    name,
    court: lines.find((line) => line !== name && /gericht\b/i.test(line ?? "")) ?? null,
    registerNumber:
      lines.find((line) => /^(HRA|HRB|GnR|GsR|PR|VR|\p{L}+register)\s*\d/u.test(line ?? "")) ??
      null,
    euid: labeled(lines, "EUID"),
    status: labeled(lines, "Status"),
    lastUpdated: toIsoDate(labeled(lines, "Letzte Aktualisierung")),
  };
}

function parsePublication(row: HTMLElement, baseUrl: string): Publication {
  const cell = byTestId(row, "label");
  const link = cell?.querySelector("a");
  const company = textOf(byTestId(row, "company"));
  const title = textOf(link);
  const [category, source] = (byTestId(row, "information")?.querySelectorAll("span") ?? []).map(
    (line) => textOf(line),
  );
  if (!cell || !link || !company || !title || !category) {
    throw new Error(`A publication in the results has an unknown format: ${textOf(row)}`);
  }

  // The date's siblings hold the other details. The link can be nested deeper than they are.
  const dateLine = cell.querySelector('[data-cy="searchResult-date"]');
  const details = (dateLine ?? link).parentNode?.children ?? [];
  const ofType = (tag: string) => details.filter(({ tagName }) => tagName === tag).map(textOf);
  const href = link.getAttribute("href");
  return {
    company,
    category,
    source: source ?? null,
    title,
    date: toIsoDate(labeled(ofType("SPAN"), "Datum")),
    language: labeled(ofType("SPAN"), "Sprache"),
    relatedCompany: ofType("DIV")[0] ?? null,
    note: ofType("STRONG")[0] ?? null,
    exemptedCompanies: cell
      .querySelectorAll("li")
      .map(textOf)
      .filter((text) => text !== null),
    url: href ? new URL(href, baseUrl).href : null,
  };
}

/** The value of the line that starts with `label` and a colon. */
function labeled(lines: (string | null)[], label: string): string | null {
  const prefix = `${label}:`;
  return (
    lines
      .find((line) => line?.startsWith(prefix))
      ?.slice(prefix.length)
      .trim() || null
  );
}

function toIsoDate(date: string | null): string | null {
  const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(date ?? "");
  return match ? `${match[3]}-${match[2]}-${match[1]}` : null;
}
