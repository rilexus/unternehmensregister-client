import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rename, rm } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import { defineFlow, type Page } from "@rilexus/browser";
import { z } from "zod";
import { moveAndClick } from "../../helpers/click.js";
import {
  ATTEMPTS,
  explainPortalError,
  findPortalError,
  PortalError,
  retryPortalErrors,
} from "../../helpers/portalError.js";
import { type FiledDocument, listDocuments } from "../listDocuments/index.js";
import { openDocumentView, openFolders } from "../listDocuments/listDocuments.js";

/**
 * The formats that the flow downloads, the preferred one first. The site also offers `zip`, and calls
 * a TIFF file `tif` or `tiff`, depending on the document.
 */
const FORMATS = ["pdf", "tif", "tiff"] as const;

export type DocumentFormat = (typeof FORMATS)[number];

export interface DownloadedDocument {
  document: FiledDocument;
  /** The file's absolute path. */
  path: string;
  format: DocumentFormat;
}

export interface FailedDocument {
  document: FiledDocument;
  /** Why the flow couldn't download the document. */
  reason: string;
}

/**
 * Downloads documents that are filed for a company, each as a PDF, or as a TIFF if there's no PDF.
 *
 * Runs `listDocuments` once, for all of them. If the site shows an error page, runs a new search and
 * tries the document again.
 * If that doesn't help, the document goes into `failed`, and the flow continues with the next one.
 * Reports each `DownloadedDocument` as soon as its file is complete.
 */
export const downloadDocuments = defineFlow({
  name: "download_documents",
  description:
    "Downloads documents filed for a company in the Unternehmensregister, such as its articles of association, as PDF or TIFF files. Takes the documents' IDs from list_documents.",
  input: z.strictObject({
    euid: z.string().trim().min(1).describe("EUID, such as DEY1206.HRB400361"),
    ids: z
      .array(z.string().trim().min(1))
      .min(1)
      .describe("The IDs of the documents, from list_documents"),
    directory: z.string().min(1).describe("The folder to save the files in, created if needed"),
  }),
  run: async (page, { euid, ids, directory }, { step, sleep, report, signal }) => {
    const { register, documents } = await listDocuments(page, { euid });
    const selected = [...new Set(ids)].map((id) => {
      const document = documents.find((candidate) => candidate.id === id);
      if (!document) throw new Error(`The register lists no document with the ID ${id}.`);
      return document;
    });
    const view = await page.url();
    const folder = resolve(directory);

    const downloaded: DownloadedDocument[] = [];
    const failed: FailedDocument[] = [];
    for (const [index, document] of selected.entries()) {
      const label = `download ${index + 1} of ${selected.length}: ${document.title}`;
      const result = await step(label, async () => {
        try {
          return await retryPortalErrors(async () => {
            // After an error, the tab shows the error page. The download then works only with the
            // token of a new search, so opening the same address again doesn't help.
            if (!(await page.isAt(view))) await openDocumentView(page, euid, step);
            return await downloadDocument(page, { euid, document, folder, signal });
          }, sleep);
        } catch (error) {
          if (error instanceof PortalError && !error.refused) {
            return { reason: `Failed ${ATTEMPTS} times. ${error.message}` };
          }
          if (error instanceof FormatError) return { reason: error.message };
          throw error;
        }
      });
      if ("reason" in result) {
        failed.push({ document, ...result });
      } else {
        const file = { document, ...result };
        downloaded.push(file);
        report(file);
      }
    }
    return { downloaded, failed, register };
  },
});

/** The register offers a document only in formats that the flow doesn't download. */
class FormatError extends Error {
  override name = "FormatError";
}

interface DownloadOptions {
  euid: string;
  document: FiledDocument;
  /** The absolute path of the folder to save the file in. */
  folder: string;
  signal: AbortSignal | undefined;
}

/** Downloads one document from the document view. */
async function downloadDocument(
  page: Page,
  { euid, document, folder, signal }: DownloadOptions,
): Promise<Pick<DownloadedDocument, "path" | "format">> {
  const { format, button } = await explainPortalError(page, async () => {
    await openFolders(page, { until: document.id, signal });
    const form = await selectDocument(page, document.id);
    const format = await chooseFormat(page, form);
    const button = await page.within(form).findByRole("button", { name: "Download" });
    return { format, button };
  });
  // The site gives all documents of a company the same file name, so keep the file apart from others
  // until it has its own name.
  await mkdir(folder, { recursive: true });
  const temporary = await mkdtemp(join(folder, ".document-"));
  try {
    const file = await page.download(temporary, () => moveAndClick(page, button), {
      check: async () => {
        // The address can't be read while the page changes.
        const problem = await findPortalError(page).catch(() => null);
        if (problem) throw problem;
      },
    });
    const path = join(folder, fileName(euid, document, extname(file)));
    await rename(file, path);
    return { path, format };
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}

/** Clicks the document, and returns the download form that the page shows for it. */
async function selectDocument(page: Page, id: string): Promise<string> {
  // A document can be in several folders, and its button has the same test ID as its tree item.
  const [item] = await page.findAllByTestId(id);
  if (!item) throw new Error("The document view no longer shows the document.");
  await moveAndClick(page, item);
  return page.waitFor(async () => {
    const field = await page.getByTestId("encryptedDocId");
    // Until the page updates, the form can still belong to another document.
    const selected = await page.evaluateOn(field, "function () { return this.value; }");
    const form = await page.elementFrom(field, "function () { return this.form; }");
    if (selected !== id || !form) throw new Error("The page didn't show the document's download.");
    return form;
  });
}

async function chooseFormat(page: Page, form: string): Promise<DocumentFormat> {
  await page.within(form).findAllByRole("radio");
  for (const format of FORMATS) {
    const radio = await page.within(form).queryByRole("radio", { name: format });
    if (!radio) continue;
    // The label covers the radio button.
    const label = await page.elementFrom(radio, "function () { return this.closest('label'); }");
    await moveAndClick(page, label ?? radio);
    await page.waitFor(async () => {
      const checked = await page.evaluateOn(radio, "function () { return this.checked; }");
      if (!checked) throw new Error(`The page didn't select the format ${format}.`);
    });
    return format;
  }
  throw new FormatError(`The register doesn't offer the document as ${FORMATS.join(", ")}.`);
}

/**
 * Such as `DER1101.HRA27542_Anmeldung_vom_29.08.2024_1a2b3c4d.pdf`. The end comes from the document's
 * ID, because several documents can have the same title.
 */
export function fileName(
  euid: string,
  { id, title }: Pick<FiledDocument, "id" | "title">,
  extension: string,
): string {
  const readable = `${euid}_${title}`
    .replace(/[^\p{L}\p{N}.]+/gu, "_")
    .slice(0, 120)
    .replace(/^[_.]+|[_.]+$/g, "");
  const hash = createHash("sha256").update(id).digest("hex").slice(0, 8);
  return `${readable}_${hash}${extension}`;
}
