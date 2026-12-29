// Releases a new version to GitHub: pnpm release <patch|minor|major>
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

/** Runs a command and shows its output. */
const run = (/** @type {string} */ command, /** @type {string[]} */ ...args) =>
  execFileSync(command, args, { stdio: "inherit", shell: process.platform === "win32" });

/** Runs a git command and returns its output. */
const git = (/** @type {string[]} */ ...args) =>
  execFileSync("git", args, { encoding: "utf8" }).trim();

/** @param {string} message */
function fail(message) {
  console.error(message);
  process.exit(1);
}

const [bump = "", ...others] = process.argv.slice(2);
if (!["patch", "minor", "major"].includes(bump) || others.length > 0) {
  fail("Usage: pnpm release <patch|minor|major>");
}
if (git("branch", "--show-current") !== "main") fail("Switch to the main branch first.");
if (git("status", "--porcelain")) fail("Commit or stash your changes first.");
git("fetch", "--quiet", "--tags", "origin", "main");
if (git("rev-list", "HEAD..origin/main")) fail("Pull the new commits from origin/main first.");

// The version in the install instructions. Other versions in the README are only examples.
const installVersion =
  /(?<=^Then install a release by its tag, such as `|unternehmensregister-client#)v\d+\.\d+\.\d+/gm;
const readme = readFileSync("README.md", "utf8");
if (readme.match(installVersion)?.length !== 2) {
  fail("Expected two versions in the README's install instructions. Update scripts/release.js.");
}

try {
  run("pnpm", "check");
} catch {
  fail("The checks failed, so nothing was released.");
}

run("npm", "version", bump, "--no-git-tag-version");
const tag = `v${JSON.parse(readFileSync("package.json", "utf8")).version}`;
writeFileSync("README.md", readme.replace(installVersion, tag));
run("git", "commit", "--quiet", "--message", tag, "package.json", "README.md");
run("git", "tag", "--annotate", tag, "--message", tag);
try {
  // Atomic, so the remote never gets the commit without the tag.
  run("git", "push", "--atomic", "origin", "main", tag);
} catch {
  fail(`Couldn't push ${tag}. To try again, run: git push --atomic origin main ${tag}`);
}
console.log(
  `Released ${tag}. Install it with: npm install github:rilexus/unternehmensregister-client#${tag}`,
);
