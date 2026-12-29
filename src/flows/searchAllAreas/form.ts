/**
 * Filling in the controls of the register's search form.
 *
 * Finds elements by role and accessible name, as a screen reader would. The names are those of the
 * German page.
 */
import type { Page } from "@rilexus/browser";
import { moveAndClick } from "../../helpers/click.js";

const NECESSARY_COOKIES = {
  name: "Nur technisch notwendige Cookies akzeptieren",
};

/** Waits until React handles the form. Values entered earlier can be lost. */
export async function findForm(page: Page): Promise<string> {
  return page.waitFor(() => getReadyForm(page), { timeout: 30_000 });
}

/** Waits for the form, or for the cookie dialog, which hides the form from role queries. */
export async function waitForFormOrCookieBanner(page: Page): Promise<void> {
  await page.waitFor(
    async () => {
      if (await page.queryByRole("button", NECESSARY_COOKIES)) return;
      await getReadyForm(page);
    },
    { timeout: 30_000 },
  );
}

async function getReadyForm(page: Page): Promise<string> {
  const form = await page.getByRole("search");
  const isReady = await page.evaluateOn(
    form,
    `function () { return Object.keys(this).some((key) => key.startsWith("__reactProps$")); }`,
  );
  if (!isReady) throw new Error("The search form isn't ready.");
  return form;
}

/**
 * Accepts only the necessary cookies when the cookie dialog shows, since the dialog blocks the form.
 * The site remembers the choice in the Chrome profile, so the dialog usually shows only once.
 * Returns whether the dialog showed.
 */
export async function dismissCookieBanner(page: Page): Promise<boolean> {
  // The dialog can appear after the form does.
  const button = await page
    .findByRole("button", { ...NECESSARY_COOKIES, timeout: 2_000 })
    .catch(() => null);
  if (!button) return false;
  await moveAndClick(page, button);
  await page.waitFor(async () => {
    if (await page.queryByRole("button", NECESSARY_COOKIES)) {
      throw new Error("The cookie dialog is still open.");
    }
  });
  return true;
}

/** Replaces a text field's value and checks that the page kept it. */
async function fill(page: Page, field: string, value: string): Promise<void> {
  await page.type(field, value, { replace: true });
  await page.waitFor(
    async () => {
      const actual = await readValue(page, field);
      if (actual !== value) throw new Error(`The field contains "${actual}", not "${value}".`);
    },
    { timeout: 2_000 },
  );
}

function readValue(page: Page, field: string): Promise<string> {
  return page.evaluateOn(field, "function () { return this.value; }");
}

export async function fillText(
  page: Page,
  form: string,
  label: string,
  value: string,
): Promise<void> {
  await fill(page, await page.within(form).findByRole("textbox", { name: label }), value);
}

/**
 * Picks an option in a list, such as Rechtsform.
 *
 * @param role `combobox` for a field that filters its list as you type, or `button`.
 */
export async function pickFromList(
  page: Page,
  form: string,
  role: "combobox" | "button",
  label: string,
  option: string,
): Promise<void> {
  await page.waitFor(
    async () => {
      if (await isListOpen(page)) return;
      // The page rebuilds these controls whenever a list opens or closes, so look it up each time.
      await moveAndClick(page, await page.within(form).getByRole(role, { name: label }));
      throw new Error(`The list "${label}" didn't open.`);
    },
    // Long enough for the list to open, so that a second click doesn't close it.
    { interval: 500 },
  );
  await expectReplaced(page, form, label, await pickOption(page, option));
}

async function isListOpen(page: Page): Promise<boolean> {
  return (await page.queryAllByRole("option")).length > 0;
}

/** Waits until the button that showed the list's label shows the picked option instead. */
async function expectReplaced(
  page: Page,
  form: string,
  label: string,
  option: string,
): Promise<void> {
  const buttons = page.within(form);
  await page.waitFor(
    async () => {
      const unchanged = await buttons.queryAllByRole("button", { name: label });
      const picked = await buttons.queryAllByRole("button", { name: option });
      if (unchanged.length > 0 || picked.length === 0) {
        throw new Error(`${label} doesn't show "${option}".`);
      }
    },
    { timeout: 2_000 },
  );
}

/**
 * Clicks the option with this text in the open list, and waits until the list closes.
 *
 * @returns The option's text on the page, which can contain soft hyphens.
 */
async function pickOption(page: Page, option: string): Promise<string> {
  let available: string[] = [];
  let text: string;
  try {
    text = await page.waitFor(
      async () => {
        const options = await page.getAllByRole("option");
        available = await Promise.all(
          options.map((element) =>
            page.evaluateOn(element, "function () { return this.innerText.trim(); }"),
          ),
        );
        const matches = available.filter((name) => withoutHyphens(name) === withoutHyphens(option));
        const [match] = matches;
        if (!match || matches.length > 1) throw new Error("No single match.");
        return match;
      },
      { timeout: 5_000 },
    );
  } catch (cause) {
    const names = available.map(withoutHyphens).join(", ") || "nothing";
    throw new Error(`No single option "${option}". The list shows: ${names}.`, { cause });
  }
  await moveAndClick(page, await page.getByRole("option", { name: text }));
  await page.waitFor(async () => {
    if (await isListOpen(page)) throw new Error("The list is still open.");
  });
  return text;
}

/** Removes the soft hyphens that the site adds to long words. */
function withoutHyphens(value: string): string {
  return value.replaceAll("\u00AD", "");
}

/** Checks a checkbox by clicking its label, since the page draws its own box over the real one. */
export async function check(page: Page, form: string, name: string): Promise<void> {
  const checkbox = await page.within(form).findByRole("checkbox", { name });
  const isChecked = () => page.evaluateOn(checkbox, "function () { return this.checked; }");
  if (await isChecked()) return;
  const label = await page.elementFrom(checkbox, "function () { return this.labels[0]; }");
  if (!label) throw new Error(`The checkbox "${name}" has no label.`);
  await moveAndClick(page, label);
  await page.waitFor(
    async () => {
      if (!(await isChecked())) throw new Error(`The checkbox "${name}" didn't change.`);
    },
    { timeout: 2_000 },
  );
}

/** Opens a collapsed section, such as Bundesländer. */
export async function expand(page: Page, form: string, name: string): Promise<void> {
  const button = await page.within(form).findByRole("button", { name });
  const isExpanded = () =>
    page.evaluateOn(button, `function () { return this.ariaExpanded === "true"; }`);
  if (!(await isExpanded())) await moveAndClick(page, button);
  await page.waitFor(async () => {
    // While the section slides open, its panel covers what's inside.
    const isSettled = await page.evaluateOn(
      button,
      `function () {
        const panel = document.getElementById(this.getAttribute("aria-controls"));
        return panel?.getAnimations({ subtree: true }).length === 0;
      }`,
    );
    if (!(await isExpanded()) || !isSettled) throw new Error(`"${name}" didn't open.`);
  });
}

/** Enters `YYYY-MM-DD` dates in the two groups of day, month, and year fields. */
export async function fillDateRange(
  page: Page,
  form: string,
  from: string,
  to: string,
): Promise<void> {
  const fields = page.within(form);
  // Both groups use the same names, so tell them apart by their order.
  for (const [index, date] of [from, to].entries()) {
    const [year = "", month = "", day = ""] = date.split("-");
    for (const [name, value] of Object.entries({ Tag: day, Monat: month, Jahr: year })) {
      const field = (await fields.getAllByRole("textbox", { name }))[index];
      if (!field) throw new Error(`The form has no "${name}" field for ${date}.`);
      // The end date stays disabled until the start date is complete.
      await page.waitFor(() => fill(page, field, value), { timeout: 5_000 });
    }
    await page.waitFor(
      async () => {
        // The form submits this field. It's hidden, so it has no role or name.
        const submitted = (await fields.getAllByTestId("hidden_input"))[index];
        if (!submitted || !(await readValue(page, submitted))) {
          throw new Error(`The form didn't accept the date ${date}.`);
        }
      },
      { timeout: 2_000 },
    );
  }
}

export async function submit(page: Page, form: string): Promise<void> {
  await moveAndClick(page, await page.within(form).findByRole("button", { name: "Suchen" }));
}
