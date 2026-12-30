import { FlowError, type Page } from "@rilexus/browser";
import { REFUSED_PATHS } from "../browser.js";

/** The text in the error page's heading while the courts' register portal is down. */
const UNAVAILABLE = "Das Registerportal ist zur Zeit nicht erreichbar";

/** The site showed an error page, or refused a request. Wait before you try again. */
export class PortalError extends Error {
  override name = "PortalError";
  /** Whether the site refused the request. Trying again soon can make that worse. */
  readonly refused: boolean;

  constructor(message: string, { refused = false }: { refused?: boolean } = {}) {
    super(message);
    this.refused = refused;
  }
}

/** Returns an error if the tab shows one of the site's error pages, and null otherwise. */
export async function findPortalError(page: Page): Promise<PortalError | null> {
  const { pathname, searchParams } = new URL(await page.url());
  if (REFUSED_PATHS.some((path) => pathname.endsWith(path))) {
    return new PortalError("The register refused the request. Wait before you try again.", {
      refused: true,
    });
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

/** How often `retryPortalErrors` tries an action. */
export const ATTEMPTS = 3;
const RETRY_DELAY = 2_000;

/**
 * Runs `action` up to `ATTEMPTS` times, while it fails with a `PortalError`. The site sometimes answers
 * with a 502 error a few times in a row. Doesn't try again if the site refused the request, or after
 * any other error.
 *
 * @param action Must start with a new search if the tab shows an error page. The site then needs a new
 *   token, so opening the same address again doesn't help.
 * @param sleep Waits between the attempts, such as the `sleep` that a flow receives.
 */
export async function retryPortalErrors<T>(
  action: () => Promise<T>,
  sleep: (ms: number) => Promise<void>,
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await action();
    } catch (error) {
      // A step or a flow inside `action` wraps the error.
      const cause = error instanceof FlowError ? error.cause : error;
      if (!(cause instanceof PortalError)) throw error;
      if (cause.refused || attempt >= ATTEMPTS) throw cause;
    }
    await sleep(RETRY_DELAY);
  }
}
