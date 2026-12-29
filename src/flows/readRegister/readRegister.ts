import { defineFlow, type Page } from "@rilexus/browser";
import { type HTMLElement, parse } from "node-html-parser";
import { z } from "zod";
import { moveAndClick } from "../../helpers/click.js";
import { byTestId, readMain, textOf } from "../../helpers/content.js";
import { explainPortalError } from "../../helpers/portalError.js";
import type { Company } from "../searchAllAreas/index.js";
import { searchAllAreas } from "../searchAllAreas/index.js";

export interface RegisterInformation extends Company {
  /** The state of the register court, such as `Thüringen`. */
  state: string | null;
  /** Where the company has its seat, such as `Eisenach`. */
  seat: string | null;
  /** The names and seats that the page lists under "Historie". */
  history: { name: string | null; seat: string | null }[];
  documents: RegisterDocument[];
}

export interface RegisterDocument {
  /**
   * `AD` is the current extract, `CD` the chronological one, and `HD` the historical one. `DK` is the
   * list of filed documents, `UT` the company's details, and `SI` the structured register content.
   */
  code: string;
  /** What the control does, such as `Aktuellen Abdruck herunterladen`. */
  label: string;
  /** False when the page shows the document but doesn't offer it for this company. */
  available: boolean;
  /** The page it opens, or null for a download. The address contains a token that expires. */
  url: string | null;
}

/**
 * Searches for a company by its EUID, and opens its page in the register.
 *
 * The page depends on the token of a search, so the flow runs its own search first. It leaves the tab
 * open on the company's page. It doesn't download any document.
 */
export const readRegister = defineFlow({
  name: "read_register",
  description:
    "Opens a company's register information in the Unternehmensregister, and returns its seat, history, and the documents that it offers.",
  input: z.strictObject({
    euid: z.string().trim().min(1).describe("EUID, such as DEY1206.HRB400361"),
  }),
  run: async (page, { euid }, { step }) => {
    const { groups } = await searchAllAreas(page, { euid, includeDeleted: true });
    const companies = groups.map(({ company }) => company).filter((company) => company !== null);
    const index = companies.findIndex((company) => company.euid === euid);
    const company = companies[index];
    if (!company) throw new Error(`The register has no company with the EUID ${euid}.`);

    await step("open the notice about the register court", () =>
      explainPortalError(page, () => openNotice(page, index)),
    );
    await step("open the register information", async () => {
      const link = await explainPortalError(page, () =>
        page.findByRole("link", { name: "Registerinformationen anzeigen" }),
      );
      await moveAndClick(page, link);
    });
    return step("read the register information", async () => ({
      ...company,
      ...parseRegister(await readMain(page, "registerDocumentDownloadComponent"), await page.url()),
    }));
  },
});

/** @param index The company's position on the results page. */
async function openNotice(page: Page, index: number): Promise<void> {
  // A row's accessible name is all of its text, so find the row by its position.
  const row = (await page.findAllByTestId("companyHeader"))[index];
  if (!row) throw new Error("The results page no longer shows the company.");
  const link = await page
    .within(row)
    .findByRole("link", { name: "Registerinformationen des Registergerichts" });
  await moveAndClick(page, link);
}

/** @param baseUrl The page's address, which its links are relative to. */
export function parseRegister(
  html: string,
  baseUrl: string,
): Pick<RegisterInformation, "state" | "seat" | "history" | "documents"> {
  const rows = parse(html).querySelectorAll('[data-testid="companyDataRow"]');
  const [row] = rows;
  // The row above holds the state and the court, and the row below holds the history.
  const table = row?.parentNode;
  const documents = row && byTestId(row, "registerDocumentDownloadComponent");
  if (!row || rows.length > 1 || !table || !documents) {
    throw new Error("The register information has an unknown format.");
  }
  const [, seat] = row.querySelectorAll("td");
  const history = byTestId(table, "historyComponent")?.querySelectorAll("tr") ?? [];
  return {
    state: textOf(row.previousElementSibling?.querySelector("span")),
    seat: textOf(seat),
    history: history
      .map((entry) => entry.querySelectorAll("td"))
      // The first row holds only the heading.
      .filter((cells) => cells.length > 1)
      .map(([name, seat]) => ({ name: withoutNumber(name), seat: withoutNumber(seat) })),
    documents: documents
      .querySelectorAll("a, button")
      .map((control) => parseDocument(control, baseUrl)),
  };
}

function parseDocument(control: HTMLElement, baseUrl: string): RegisterDocument {
  const code = textOf(control);
  const label = control.getAttribute("aria-label");
  if (!code || !label) throw new Error("A register document has an unknown format.");
  const href = control.getAttribute("href");
  return {
    code,
    label,
    available: !control.hasAttribute("disabled"),
    url: href ? new URL(href, baseUrl).href : null,
  };
}

/** The text of a history cell, such as `1.) Krauthausen`, without its number. */
function withoutNumber(cell: HTMLElement | undefined): string | null {
  return textOf(cell)?.replace(/^\d+\s*\.\)\s*/, "") || null;
}
