// Runs one flow and prints its result as JSON. For the commands, see the scripts in package.json.
import { openHeadlessBrowser, saveReports } from "./browser.js";
import {
  downloadChronologicalExtract,
  downloadCurrentExtract,
  downloadDocuments,
  downloadStructuredContent,
  FlowError,
  listDocuments,
  openBrowser,
  readPublication,
  readRegister,
  searchAllAreas,
} from "./index.js";

const flows = {
  search: searchAllAreas,
  register: readRegister,
  publication: readPublication,
  documents: listDocuments,
  "download-documents": downloadDocuments,
  "download-ad": downloadCurrentExtract,
  "download-cd": downloadChronologicalExtract,
  "download-si": downloadStructuredContent,
};

const [command = "", json = "{}"] = process.argv.slice(2);
if (!Object.hasOwn(flows, command)) {
  console.error(`Usage: node dist/cli.js <${Object.keys(flows).join("|")}> '<input as JSON>'`);
  process.exit(1);
}
const input = JSON.parse(json);
saveReports();
const headless = process.env.HEADLESS === "1";
const browser = await (headless ? openHeadlessBrowser() : openBrowser());
try {
  // The flow validates the input.
  const result = await flows[command as keyof typeof flows](await browser.openTab(), input);
  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  if (!(error instanceof FlowError)) throw error;
  console.error(error.message);
  process.exitCode = 1;
} finally {
  // Closes the tab, and quits Chrome unless a person has another page open in it.
  await (headless ? browser.quit() : browser.finish());
}
