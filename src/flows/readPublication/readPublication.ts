import { defineFlow, type Page } from "@rilexus/browser";
import { z } from "zod";
import { moveAndClick } from "../../helpers/click.js";
import {
  findPortalError,
  PortalError,
  retryPortalErrors,
} from "../../helpers/portalError.js";
import {
  type Publication,
  type SearchResults,
  searchAllAreas,
} from "../searchAllAreas/index.js";
import { type PublicationContent, parsePublicationContent } from "./content.js";

const SECURITY_CHECK = { name: "Sicherheitsabfrage" };
const SECURITY_CHECK_BOX = { name: "Ich bin ein Mensch" };

const PAGE_TIMEOUT = 30_000;
/** How long a person has to solve the security check. */
const SECURITY_CHECK_TIMEOUT = 5 * 60_000;

/**
 * Opens one of a company's publications, such as its annual financial statements, and reads it.
 *
 * The site shows a security check (CAPTCHA) before a publication. The flow doesn't solve it: it brings
 * the tab to the front, and waits until a person does. In headless Chrome, it fails instead.
 *
 * Runs `searchAllAreas` first, because a publication's address differs in each search. If the site
 * shows an error page, it starts again with a new search. It leaves the tab open on the publication.
 */
export const readPublication = defineFlow({
  name: "read_publication",
  description:
    "Reads a company's publication in the Unternehmensregister, such as its annual financial statements (Jahresabschluss), and returns its text and tables. Takes the title and date from search_all_areas. A person must solve a CAPTCHA in the Chrome window while the flow runs.",
  input: z.strictObject({
    euid: z.string().trim().min(1).describe("EUID, such as DEY1206.HRB400361"),
    title: z
      .string()
      .trim()
      .min(1)
      .describe("The publication's exact title, from search_all_areas"),
    date: z.iso.date().describe("The publication date, as YYYY-MM-DD"),
  }),
  run: (page, { euid, title, date }, { step, sleep }) =>
    retryPortalErrors(async () => {
      // With only one day of publications, the first page of results is enough.
      const results = await searchAllAreas(page, {
        euid,
        includeDeleted: true,
        publishedFrom: date,
        publishedTo: date,
      });
      const { publication, index } = findPublication(results, title);

      const isChecked = await step("open the publication", async () => {
        await openPublication(page, index);
        return waitForPublicationOrCheck(page);
      });
      if (isChecked) {
        await step(
          'wait for you to solve the "Sicherheitsabfrage" in Chrome',
          () => waitForPerson(page),
        );
      }
      const content = await step("read the publication", () =>
        readContent(page),
      );
      return { publication, content };
    }, sleep),
});

/** Finds the only publication with this title, and its position among all publications on the page. */
export function findPublication(
  { groups }: Pick<SearchResults, "groups">,
  title: string,
): { publication: Publication; index: number } {
  const publications = groups.flatMap((group) => group.publications);
  const matches = publications
    .map((publication, index) => ({ publication, index }))
    .filter(({ publication }) => publication.title === normalize(title));
  const [match] = matches;
  if (!match) {
    const titles = publications
      .map((publication) => `"${publication.title}"`)
      .join(", ");
    throw new Error(
      `No publication "${title}" on this date. The register lists: ${titles || "nothing"}.`,
    );
  }
  if (matches.length > 1) {
    throw new Error(
      `The register lists ${matches.length} publications "${title}" on this date.`,
    );
  }
  return match;
}

/** Formats a title as `parseResults` does, in case it comes straight from the page. */
function normalize(title: string): string {
  return title.replaceAll("\u00AD", "").replace(/\s+/g, " ").trim();
}

/** @param index The publication's position on the results page. */
async function openPublication(page: Page, index: number): Promise<void> {
  // The link's name can contain soft hyphens, so find the link by its position.
  const cell = (await page.findAllByTestId("label"))[index];
  const link =
    cell &&
    (await page.elementFrom(
      cell,
      "function () { return this.querySelector('a'); }",
    ));
  if (!link)
    throw new Error("The results page no longer shows the publication.");
  await moveAndClick(page, link);
}

/** Waits for the page that the link opens. Returns whether it shows the security check. */
async function waitForPublicationOrCheck(page: Page): Promise<boolean> {
  return waitUnlessPortalError(
    page,
    async () => {
      if (await showsCheck(page)) return true;
      await getContent(page);
      return false;
    },
    PAGE_TIMEOUT,
  );
}

async function waitForPerson(page: Page): Promise<void> {
  await page.bringToFront();
  await showCheckBox(page).catch(() => {});
  const box = await findCheckBox(page);
  await waitUnlessPortalError(
    page,
    async () => {
      await page.click(box);
    },
    SECURITY_CHECK_TIMEOUT,
  );
}

export async function findCheckBox(page: Page): Promise<string> {
  const box = await page.findByRole("checkbox", SECURITY_CHECK_BOX);
  const label = await page.elementFrom(
    box,
    "function () { return this.closest('label'); }",
  );
  return label ?? box;
}

/** Scrolls to the security check's box, so that the person sees it right away. Doesn't click it. */
export async function showCheckBox(page: Page): Promise<void> {
  const box = await page.findByRole("checkbox", SECURITY_CHECK_BOX);
  // The real checkbox is visually hidden. Its label is what the person sees.
  const label = await page.elementFrom(
    box,
    "function () { return this.closest('label'); }",
  );
  await page.scrollIntoView(label ?? box);
}

export async function readContent(page: Page): Promise<PublicationContent> {
  const { html, text } = await waitUnlessPortalError(
    page,
    async () => {
      const element = await getContent(page);
      const content: { html: string; text: string } = await page.evaluateOn(
        element,
        "function () { return { html: this.outerHTML, text: this.innerText }; }",
      );
      if (!content.text.trim())
        throw new Error("The page shows no content for the publication.");
      return content;
    },
    PAGE_TIMEOUT,
  );
  return parsePublicationContent(html, text);
}

/** Returns the element that contains the publication. */
async function getContent(page: Page): Promise<string> {
  // It has no role, name, or test ID, but its first child, a hidden hint, has a test ID.
  const hint = await page.getByTestId("scroll-info-content");
  const element = await page.elementFrom(
    hint,
    "function () { return this.parentElement; }",
  );
  if (!element) throw new Error("The page shows no publication.");
  return element;
}

async function showsCheck(page: Page): Promise<boolean> {
  return (await page.queryAllByRole("heading", SECURITY_CHECK)).length > 0;
}

/** Like `page.waitFor`, but stops with a `PortalError` as soon as the site shows an error page. */
async function waitUnlessPortalError<T>(
  page: Page,
  action: () => Promise<T>,
  timeout: number,
): Promise<T> {
  const result = await page.waitFor(
    async () => (await findPortalError(page)) ?? action(),
    {
      timeout,
      interval: 250,
    },
  );
  // Returned instead of thrown above, since `waitFor` tries again after an error.
  if (result instanceof PortalError) throw result;
  return result;
}
