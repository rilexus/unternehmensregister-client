import { homedir } from "node:os";
import { join } from "node:path";
import {
  type Browser,
  type LaunchOptions as BrowserLaunchOptions,
  openBrowser as openBrowserWith,
  openHeadlessBrowser as openHeadlessBrowserWith,
  type PageRules,
  saveFailureReports,
} from "@rilexus/browser";

const DATA_DIR = join(homedir(), ".unternehmensregister-client");
const PROFILE_DIR = join(DATA_DIR, "chrome-profile");
// Separate, because a Chrome that already runs with a profile ignores new arguments.
const HEADLESS_PROFILE_DIR = join(DATA_DIR, "chrome-profile-headless");

/** Where the site sends you when it refuses a search. */
export const REFUSED_PATHS = ["/failed-request", "/access-denied"];

const RULES: PageRules = {
  platform: "Unternehmensregister",
  origin: "https://www.unternehmensregister.de",
  loginPaths: [],
  // The site can add the language to the path.
  checkpointPaths: [...REFUSED_PATHS, "/error"].flatMap((path) => [path, `/de${path}`]),
  languages: ["de"],
};

/** The profile defaults to the client's own, in `~/.unternehmensregister-client`. */
export type LaunchOptions = Partial<BrowserLaunchOptions>;

/** Connects to the Chrome that runs with the client's profile, and starts it first if needed. */
export function openBrowser(options: LaunchOptions = {}): Promise<Browser> {
  return openBrowserWith({ profileDir: PROFILE_DIR, ...options });
}

/** Like `openBrowser()`, but without a window. End it with `browser.quit()`. */
export function openHeadlessBrowser(options: LaunchOptions = {}): Promise<Browser> {
  return openHeadlessBrowserWith({ profileDir: HEADLESS_PROFILE_DIR, ...options });
}

/** Saves a report in `~/.unternehmensregister-client/failures` when a flow can't find an element. */
export function saveReports(): void {
  saveFailureReports({
    dir: join(DATA_DIR, "failures"),
    rules: [RULES],
    profileDir: PROFILE_DIR,
  });
}
