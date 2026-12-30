import { FlowError, type Page } from "@rilexus/browser";
import { describe, expect, it, vi } from "vitest";
import {
  ATTEMPTS,
  explainPortalError,
  findPortalError,
  PortalError,
  retryPortalErrors,
} from "./portalError.js";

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

describe("retryPortalErrors", () => {
  const sleep = async () => {};
  const unavailable = new PortalError("502");

  it("tries again until the action works", async () => {
    const action = vi.fn().mockRejectedValueOnce(unavailable).mockResolvedValue("file");
    expect(await retryPortalErrors(action, sleep)).toBe("file");
    expect(action).toHaveBeenCalledTimes(2);
  });

  it("recognizes an error from inside a step", async () => {
    const wrapped = new FlowError(["search"], unavailable);
    const action = vi.fn().mockRejectedValueOnce(wrapped).mockResolvedValue("file");
    expect(await retryPortalErrors(action, sleep)).toBe("file");
  });

  it.each([
    ["the last attempt", unavailable, ATTEMPTS],
    ["a refused request", new PortalError("refused", { refused: true }), 1],
    ["another error", new Error("No element."), 1],
  ])("gives up after %s", async (_, error, calls) => {
    const action = vi.fn().mockRejectedValue(error);
    await expect(retryPortalErrors(action, sleep)).rejects.toBe(error);
    expect(action).toHaveBeenCalledTimes(calls);
  });
});
