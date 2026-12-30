import type { FlowRunContext, Page } from "@rilexus/browser";
import { type RegisterInformation, readRegister } from "../flows/readRegister/index.js";
import { moveAndClick } from "./click.js";
import { findPortalError, retryPortalErrors } from "./portalError.js";

/**
 * Clicks `element`, saves the file that it downloads in `directory`, and returns the file's absolute
 * path.
 *
 * @throws {PortalError} If the site shows an error page instead.
 */
export function clickToDownload(page: Page, element: string, directory: string): Promise<string> {
  return page.download(directory, () => moveAndClick(page, element), {
    check: async () => {
      // The address can't be read while the page changes.
      const problem = await findPortalError(page).catch(() => null);
      if (problem) throw problem;
    },
  });
}

export interface RegisterDownload {
  euid: string;
  /** The document's code on the register page, such as `AD`. */
  code: string;
  /** What to call the document in steps and errors, such as `current extract`. */
  title: string;
  directory: string;
}

/**
 * Runs `readRegister`, and downloads one of the documents that the page offers as a direct download. If
 * the site shows an error page, it starts again with a new search.
 *
 * @returns The file's absolute path, and what `readRegister` read.
 */
export function downloadFromRegister(
  page: Page,
  { euid, code, title, directory }: RegisterDownload,
  { step, sleep }: Pick<FlowRunContext, "step" | "sleep">,
): Promise<{ path: string; register: RegisterInformation }> {
  return retryPortalErrors(async () => {
    const register = await readRegister(page, { euid });
    const document = register.documents.find((candidate) => candidate.code === code);
    if (!document?.available) {
      throw new Error(`The register offers no ${title} (${code}) for ${register.name}.`);
    }
    const path = await step(`download the ${title}`, async () => {
      const button = await page.findByRole("button", { name: document.label });
      return clickToDownload(page, button, directory);
    });
    return { path, register };
  }, sleep);
}
