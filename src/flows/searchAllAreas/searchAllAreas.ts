import { defineFlow } from "@rilexus/browser";
import { z } from "zod";
import {
  check,
  dismissCookieBanner,
  expand,
  fillDateRange,
  fillText,
  findForm,
  pickFromList,
  submit,
  waitForFormOrCookieBanner,
} from "./form.js";
import { readResults } from "./results.js";

const SEARCH_URL =
  "https://www.unternehmensregister.de/de/suche/alle-bereiche?formType=ALL_AREAS&searchToken=";

/** The form's names by its own codes, which differ from ISO 3166-2 for Brandenburg (`BB`). */
const STATE_NAMES = {
  BW: "Baden-Württemberg",
  BY: "Bayern",
  BE: "Berlin",
  BR: "Brandenburg",
  HB: "Bremen",
  HH: "Hamburg",
  HE: "Hessen",
  MV: "Mecklenburg-Vorpommern",
  NI: "Niedersachsen",
  NW: "Nordrhein-Westfalen",
  RP: "Rheinland-Pfalz",
  SL: "Saarland",
  SN: "Sachsen",
  ST: "Sachsen-Anhalt",
  SH: "Schleswig-Holstein",
  TH: "Thüringen",
} as const;

export const STATES = Object.keys(STATE_NAMES) as (keyof typeof STATE_NAMES)[];

const text = z.string().trim().min(1).optional();

export const searchAllAreasInput = z
  .strictObject({
    companyName: text.describe("Firmenname"),
    companyLocation: text.describe("Niederlassung / Sitz"),
    legalForm: text.describe("Rechtsform, exactly as the form lists it"),
    registerCourt: text.describe("Registergericht, exactly as the form lists it"),
    registerType: text.describe("Registerart, exactly as the form lists it"),
    registerNumber: text.describe("Registernummer"),
    euid: text.describe("EUID"),
    states: z.array(z.enum(STATES)).default([]).describe("Bundesländer"),
    includeDeleted: z
      .boolean()
      .default(false)
      .describe("Also find closed register sheets and deleted branches"),
    withoutBranches: z.boolean().default(false).describe("Hide branches"),
    language: text.describe("Sprache of the publication, exactly as the form lists it"),
    publishedFrom: z.iso.date().optional().describe("First publication date, as YYYY-MM-DD"),
    publishedTo: z.iso.date().optional().describe("Last publication date, as YYYY-MM-DD"),
  })
  .refine((input) => !input.publishedFrom === !input.publishedTo, {
    message: "Set both publishedFrom and publishedTo, or neither.",
  })
  .refine(
    ({ publishedFrom, publishedTo }) =>
      !publishedFrom || !publishedTo || publishedFrom <= publishedTo,
    { message: "publishedFrom must not be after publishedTo." },
  )
  .refine(
    ({ includeDeleted: _, withoutBranches: __, states, ...criteria }) =>
      states.length > 0 || Object.values(criteria).some((value) => value !== undefined),
    { message: "Set at least one search criterion." },
  );

export type SearchAllAreasInput = z.input<typeof searchAllAreasInput>;

/**
 * Fills in the "Alle Bereiche" search form, clicks "Suchen", and reads the first page of results.
 *
 * The results page depends on a short-lived token that the site creates for each search, so this flow
 * reads the results in the same tab right away. It leaves the tab open for you. It doesn't open
 * publications or solve the CAPTCHA in front of them.
 */
export const searchAllAreas = defineFlow({
  name: "search_all_areas",
  description:
    'Fills in the "Alle Bereiche" search form of the Unternehmensregister, clicks "Suchen", and returns the first page of results.',
  input: searchAllAreasInput,
  run: async (page, input, { step }) => {
    await step("open the search form", async () => {
      // The site fills in the form from the last search. Without this, its values would be part of
      // this search too.
      await page.send("Network.deleteCookies", { name: "SEARCH_PARAMS", url: SEARCH_URL });
      await page.navigate(SEARCH_URL);
      await waitForFormOrCookieBanner(page);
    });
    await step("dismiss the cookie dialog", async () => {
      // The page replaces the form some time after the dialog closes, which can lose values and
      // clicks. A new load has the choice from the start.
      if (await dismissCookieBanner(page)) await page.navigate(SEARCH_URL);
    });
    const form = await step("find the form", () => findForm(page));

    const texts = {
      Firmenname: input.companyName,
      "Niederlassung / Sitz": input.companyLocation,
      Registernummer: input.registerNumber,
      EUID: input.euid,
    };
    for (const [label, value] of Object.entries(texts)) {
      if (value) await step(`enter ${label}`, () => fillText(page, form, label, value));
    }

    const comboboxes = {
      Rechtsform: input.legalForm,
      Registergericht: input.registerCourt,
      Sprache: input.language,
    };
    for (const [label, option] of Object.entries(comboboxes)) {
      if (option)
        await step(`pick ${label}`, () => pickFromList(page, form, "combobox", label, option));
    }

    const { registerType, states, publishedFrom, publishedTo } = input;
    if (registerType) {
      await step("pick Registerart", () =>
        pickFromList(page, form, "button", "Registerart", registerType),
      );
    }
    if (states.length > 0) {
      await step("check the states", async () => {
        await expand(page, form, "Bundesländer");
        for (const state of states) await check(page, form, STATE_NAMES[state]);
      });
    }
    if (input.includeDeleted) {
      await step("include deleted entries", () =>
        check(
          page,
          form,
          "Auch geschlossene Registerblätter oder gelöschte Zweigniederlassungen finden",
        ),
      );
    }
    if (input.withoutBranches) {
      await step("hide branches", () => check(page, form, "Zweigniederlassungen ausblenden"));
    }
    if (publishedFrom && publishedTo) {
      await step("enter the publication dates", () =>
        fillDateRange(page, form, publishedFrom, publishedTo),
      );
    }

    await step('click "Suchen"', () => submit(page, form));
    return step("read the results", () => readResults(page));
  },
});
