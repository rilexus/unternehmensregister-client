import type { Page } from "@rilexus/browser";
import { describe, expect, it } from "vitest";
import { explainPortalError, findPortalError, PortalError } from "./portalError.js";

const SITE = "https://www.unternehmensregister.de";

/** A page at `path`, with or without the heading that says the portal is down. */
const pageAt = (path: string, isDown = false) =>
  ({
    url: async () => SITE + path,
    queryAllByRole: async () => (isDown ? ["heading"] : []),
  }) as unknown as Page;

describe("findPortalError", () => {
  it.each([
    [
      "/de/error?code=502&requestId=8c57",
      true,
      "isn't available. Try again later. (Code 502, Anfrage-ID 8c57)",
    ],
    ["/de/registerinformationen", true, "The register portal isn't available. Try again later."],
    ["/de/error?code=500&requestId=1", false, "shows an error page"],
    ["/failed-request", false, "refused the request"],
  ])("recognizes %s", async (path, isDown, message) => {
    const error = await findPortalError(pageAt(path, isDown));
    expect(error).toBeInstanceOf(PortalError);
    expect(error?.message).toContain(message);
  });

  it("accepts other pages", async () => {
    expect(await findPortalError(pageAt("/de/suche"))).toBeNull();
  });
});

describe("explainPortalError", () => {
  const fail = () => Promise.reject(new Error("No element."));

  it("replaces an error only on an error page", async () => {
    await expect(explainPortalError(pageAt("/de/error"), fail)).rejects.toThrow(PortalError);
    await expect(explainPortalError(pageAt("/de/suche"), fail)).rejects.toThrow("No element.");
  });
});
