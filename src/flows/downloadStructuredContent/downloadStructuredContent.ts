import { readFile } from "node:fs/promises";
import { defineFlow } from "@rilexus/browser";
import { z } from "zod";
import { downloadFromRegister } from "../../helpers/download.js";
import { parseStructuredContent } from "./structuredContent.js";

/**
 * Downloads a company's structured register content (SI), an XML file in the XJustiz format, and reads
 * it.
 *
 * Runs `readRegister` first, and returns what it read as `register`, along with the file's `path` and
 * `content`. If the site shows an error page, it starts again with a new search.
 */
export const downloadStructuredContent = defineFlow({
  name: "download_structured_content",
  description:
    "Downloads a company's structured register content (SI) from the Unternehmensregister as an XML file, and returns its data, such as the address, capital, and managing directors.",
  input: z.strictObject({
    euid: z.string().trim().min(1).describe("EUID, such as DEY1206.HRB400361"),
    directory: z.string().min(1).describe("The folder to save the file in, created if needed"),
  }),
  run: async (page, { euid, directory }, context) => {
    const { path, register } = await downloadFromRegister(
      page,
      { euid, code: "SI", title: "structured content", directory },
      context,
    );
    const content = await context.step("read the XML", async () => {
      try {
        return parseStructuredContent(await readFile(path, "utf8"));
      } catch (cause) {
        throw new Error(`Couldn't read ${path}: ${(cause as Error).message}`, { cause });
      }
    });
    return { path, register, content };
  },
});
