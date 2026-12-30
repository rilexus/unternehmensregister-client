import { defineFlow } from "@rilexus/browser";
import { z } from "zod";
import { downloadFromRegister } from "../../helpers/download.js";

/**
 * Downloads a company's current register extract (AD) as a PDF.
 *
 * Runs `readRegister` first, and returns what it read as `register`, along with the file's `path`. If
 * the site shows an error page, it starts again with a new search.
 */
export const downloadCurrentExtract = defineFlow({
  name: "download_current_extract",
  description:
    "Downloads a company's current register extract (AD, Aktueller Abdruck) from the Unternehmensregister as a PDF file.",
  input: z.strictObject({
    euid: z.string().trim().min(1).describe("EUID, such as DEY1206.HRB400361"),
    directory: z.string().min(1).describe("The folder to save the file in, created if needed"),
  }),
  run: (page, input, context) =>
    downloadFromRegister(page, { ...input, code: "AD", title: "current extract" }, context),
});
