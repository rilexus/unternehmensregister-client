import { defineFlow, type FlowRunContext, type Page } from "@rilexus/browser";
import { type HTMLElement, parse } from "node-html-parser";
import { z } from "zod";
import { moveAndClick } from "../../helpers/click.js";
import { readMain, textOf } from "../../helpers/content.js";
import { retryPortalErrors } from "../../helpers/portalError.js";
import { type RegisterInformation, readRegister } from "../readRegister/index.js";

export interface FiledDocument {
  /**
   * The page's ID for the document. A document that's in several folders has the same ID in each. It
   * stays the same in a later search, but the site doesn't document that.
   */
  id: string;
  /** Such as `Anmeldung vom 05.08.2026`. */
  title: string;
  /** The folders that lead to the document, from the outermost to the innermost. */
  folders: string[];
}

/** The test ID of the outermost folder. */
const ROOT_FOLDER = "Dokumente zum Rechtsträger";

// The queries can't filter by state, so find the closed folders by their attribute.
const CLOSED_FOLDER = `document.querySelector('[role="tree"] [role="treeitem"][aria-expanded="false"]')`;

/**
 * Lists the documents that are filed for a company, such as its articles of association and its lists
 * of shareholders.
 *
 * Runs `readRegister` first, and returns what it read as `register`. Then it opens the document view
 * (DK) and all of its folders, and leaves the tab open there. It doesn't download any document. If the
 * site shows an error page, it starts again with a new search.
 */
export const listDocuments = defineFlow({
  name: "list_documents",
  description:
    "Lists the documents filed for a company in the Unternehmensregister, such as articles of association, shareholder lists, and applications, with the folders they're in. Doesn't download them.",
  input: z.strictObject({
    euid: z.string().trim().min(1).describe("EUID, such as DEY1206.HRB400361"),
  }),
  run: async (page, { euid }, { step, sleep, signal }) =>
    retryPortalErrors(async () => {
      const register = await openDocumentView(page, euid, step);
      await step("open all folders", () => openFolders(page, { signal }));
      const documents = await step("read the documents", async () =>
        parseDocuments(await readMain(page, ROOT_FOLDER)),
      );
      return { register, documents };
    }, sleep),
});

/** Runs `readRegister`, which starts with a new search, and opens the company's document view (DK). */
export async function openDocumentView(
  page: Page,
  euid: string,
  step: FlowRunContext["step"],
): Promise<RegisterInformation> {
  const register = await readRegister(page, { euid });
  const view = register.documents.find(({ code }) => code === "DK");
  if (!view?.available) {
    throw new Error(`The register offers no document view (DK) for ${register.name}.`);
  }
  await step("open the document view", async () => {
    await moveAndClick(page, await page.findByRole("link", { name: view.label }));
    await readMain(page, ROOT_FOLDER);
  });
  return register;
}

/**
 * Opens folders until none is closed, or until the page shows the document with the ID `until`. A
 * folder's content is on the page only while it's open.
 */
export async function openFolders(
  page: Page,
  { until, signal }: { until?: string; signal?: AbortSignal | undefined } = {},
): Promise<void> {
  for (;;) {
    signal?.throwIfAborted();
    if (until && (await page.queryAllByTestId(until)).length > 0) return;
    const folder = await page.evaluateElement(CLOSED_FOLDER);
    if (!folder) return;
    // A closed folder contains only its own button.
    await page.click(await page.within(folder).getByRole("button"));
    await page.waitFor(async () => {
      const state = await page.evaluateOn(
        folder,
        "function () { return this.getAttribute('aria-expanded'); }",
      );
      if (state !== "true") throw new Error("A folder in the document view didn't open.");
    });
  }
}

/** Reads the documents from the document view. Its folders must be open. */
export function parseDocuments(html: string): FiledDocument[] {
  const tree = parse(html).querySelector('[role="tree"]');
  if (!tree) throw new Error("The document view has an unknown format.");
  return (
    tree
      .querySelectorAll('[role="treeitem"]')
      // Only folders can expand.
      .filter((item) => !item.hasAttribute("aria-expanded"))
      .map((item) => {
        const id = item.getAttribute("data-testid");
        const title = textOf(item);
        if (!id || !title) throw new Error("A filed document has an unknown format.");
        return { id, title, folders: foldersOf(item) };
      })
  );
}

function foldersOf(item: HTMLElement): string[] {
  const folders: string[] = [];
  for (let node = item.parentNode; node; node = node.parentNode) {
    if (node.getAttribute("role") !== "treeitem") continue;
    // The button also contains a hidden triangle. The folder's own button comes first.
    const name = textOf(node.querySelector("button span:not([aria-hidden])"));
    if (!name) throw new Error("A folder in the document view has an unknown format.");
    folders.unshift(name);
  }
  return folders;
}
