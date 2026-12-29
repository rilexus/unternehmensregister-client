import type { Page } from "@rilexus/browser";
import { REFUSED_PATHS } from "../browser.js";

/** The text in the error page's heading while the courts' register portal is down. */
const UNAVAILABLE = "Das Registerportal ist zur Zeit nicht erreichbar";

/** The site showed an error page, or refused a request. Wait before you try again. */
export class PortalError extends Error {
  override name = "PortalError";
}

/** Returns an error if the tab shows one of the site's error pages, and null otherwise. */
export async function findPortalError(page: Page): Promise<PortalError | null> {
  const { pathname, searchParams } = new URL(await page.url());
  if (REFUSED_PATHS.some((path) => pathname.endsWith(path))) {
    return new PortalError("The register refused the request. Wait before you try again.");
  }
  const headings = await page.queryAllByRole("heading", { name: UNAVAILABLE, exact: false });
  if (headings.length > 0) {
    return new PortalError(`The register portal isn't available. Try again later.${details()}`);
  }
  if (pathname.endsWith("/error")) {
    return new PortalError(`The register shows an error page. Try again later.${details()}`);
  }
  return null;

  function details(): string {
    const code = searchParams.get("code");
    const request = searchParams.get("requestId");
    return code && request ? ` (Code ${code}, Anfrage-ID ${request})` : "";
  }
}

/** Runs `action`. If it fails because the site shows an error page, throws a `PortalError`. */
export async function explainPortalError<T>(page: Page, action: () => Promise<T>): Promise<T> {
  try {
    return await action();
  } catch (error) {
    throw (await findPortalError(page).catch(() => null)) ?? error;
  }
}
