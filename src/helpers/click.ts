import type { Page } from "@rilexus/browser";

/** Moves the mouse to an element the way a person would, and clicks it. */
export async function moveAndClick(page: Page, element: string): Promise<void> {
  await page.moveMouseLikeAPerson(element);
  await page.click(element);
}
