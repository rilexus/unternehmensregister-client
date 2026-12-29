import { readFile } from "node:fs/promises";
import { defineFlow } from "@rilexus/browser";
import { z } from "zod";
import { moveAndClick } from "../../helpers/click.js";
import { findPortalError } from "../../helpers/portalError.js";
import { readRegister } from "../readRegister/index.js";
import { parseStructuredContent } from "./structuredContent.js";

/**
 * Downloads a company's structured register content (SI), an XML file in the XJustiz format, and reads
 * it.
 *
 * Runs `readRegister` first, and returns what it read as `register`, along with the file's `path` and
 * `content`.
 */
export const downloadStructuredContent = defineFlow({
  name: "download_structured_content",
  description:
    "Downloads a company's structured register content (SI) from the Unternehmensregister as an XML file, and returns its data, such as the address, capital, and managing directors.",
  input: z.strictObject({
    euid: z.string().trim().min(1).describe("EUID, such as DEY1206.HRB400361"),
    directory: z.string().min(1).describe("The folder to save the file in, created if needed"),
  }),
  run: async (page, { euid, directory }, { step }) => {
    const register = await readRegister(page, { euid });
    const document = register.documents.find(({ code }) => code === "SI");
    if (!document?.available) {
      throw new Error(`The register offers no structured content (SI) for ${register.name}.`);
    }
    const path = await step("download the structured content", async () => {
      const button = await page.findByRole("button", { name: document.label });
      return page.download(directory, () => moveAndClick(page, button), {
        check: async () => {
          // The address can't be read while the page changes.
          const problem = await findPortalError(page).catch(() => null);
          if (problem) throw problem;
        },
      });
    });
    const content = await step("read the XML", async () => {
      try {
        return parseStructuredContent(await readFile(path, "utf8"));
      } catch (cause) {
        throw new Error(`Couldn't read ${path}: ${(cause as Error).message}`, { cause });
      }
    });
    return { path, register, content };
  },
});
