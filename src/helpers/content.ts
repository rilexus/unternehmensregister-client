/** Reading the content of the register's pages. */
import type { Page } from "@rilexus/browser";
import type { HTMLElement } from "node-html-parser";
import { findPortalError, PortalError } from "./portalError.js";

const CONTENT_TIMEOUT = 30_000;

/**
 * Waits until the page's main part contains an element with `testId`, and returns its HTML.
 *
 * @throws {PortalError} If the site shows an error page instead.
 */
export async function readMain(page: Page, testId: string): Promise<string> {
  const content = await page.waitFor(
    async () => {
      const problem = await findPortalError(page);
      if (problem) return problem;
      const main = await page.getByRole("main");
      await page.within(main).getByTestId(testId);
      return page.evaluateOn(main, "function () { return this.outerHTML; }") as Promise<string>;
    },
    { timeout: CONTENT_TIMEOUT },
  );
  // Returned instead of thrown above, since `waitFor` tries again after an error.
  if (content instanceof PortalError) throw content;
  return content;
}

export function byTestId(root: HTMLElement, id: string): HTMLElement | null {
  return root.querySelector(`[data-testid="${id}"]`);
}

/** The text without the soft hyphens that the site adds, or null when there's none. */
export function textOf(element: HTMLElement | null | undefined): string | null {
  return element?.text.replaceAll("\u00AD", "").replace(/\s+/g, " ").trim() || null;
}
