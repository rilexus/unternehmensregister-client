# unternehmensregister-client

Fills in the ["Alle Bereiche" search form](https://www.unternehmensregister.de/de/suche/alle-bereiche) of the Unternehmensregister, the German company register, in a Chrome window, clicks **Suchen**, and returns the first page of results.

It uses [`@rilexus/browser`](https://github.com/rilexus/browser) to control Chrome.

## Install

The package installs from GitHub and builds itself during the installation. It needs Node.js 22.12 or later, and Google Chrome.

With pnpm, first allow the package and `@rilexus/browser` to run their builds in your project's `package.json`:

```json
{
  "pnpm": {
    "onlyBuiltDependencies": ["@rilexus/browser", "unternehmensregister-client"]
  }
}
```

Then install a release by its tag, such as `v0.3.1`:

```sh
pnpm add github:rilexus/unternehmensregister-client#v0.3.1
```

With npm, run `npm install` with the same address.

## Usage

```ts
import { openBrowser, searchAllAreas } from "unternehmensregister-client";

const browser = await openBrowser();
const page = await browser.newTab();

const results = await searchAllAreas(page, {
  companyName: "Siemens",
  registerCourt: "München",
  registerType: "HRB",
  registerNumber: "6684",
});

for (const { company, publications } of results.groups) {
  console.log(company?.name, company?.euid);
  for (const { date, title } of publications) console.log(date, title);
}

await browser.close(); // Disconnects. Chrome and the tab stay open.
```

From the command line, pass the same input as JSON. The results go to stdout as JSON, and the progress goes to stderr:

```sh
pnpm install
pnpm search:all-areas '{"companyName":"Siemens","states":["BY"]}'
```

## Run without a window

To run a command in headless Chrome, set `HEADLESS=1`:

```sh
HEADLESS=1 pnpm search:all-areas '{"companyName":"Siemens","states":["BY"]}'
```

The command uses a separate profile, `~/.unternehmensregister-client/chrome-profile-headless`, and quits Chrome at the end. Run one headless command at a time, because the first one to finish quits Chrome for the others.

In code, pass the argument and a separate profile to `openBrowser()`, and quit Chrome at the end:

```ts
const browser = await openBrowser({ profileDir: "/path/to/profile", args: ["--headless=new"] });
// Run your flows.
await browser.quit();
```

`browser.close()` only disconnects, so this Chrome keeps running in the background. To quit it, call `browser.quit()` instead.

## Input

Set at least one field other than `includeDeleted` and `withoutBranches`.

| Field                          | Form field                                                                   |
| ------------------------------ | ---------------------------------------------------------------------------- |
| `companyName`                  | Firmenname                                                                   |
| `companyLocation`              | Niederlassung / Sitz                                                         |
| `legalForm`                    | Rechtsform, such as `Aktiengesellschaft`                                     |
| `registerCourt`                | Registergericht, such as `München`                                           |
| `registerType`                 | Registerart, such as `HRB`                                                   |
| `registerNumber`               | Registernummer                                                               |
| `euid`                         | EUID                                                                         |
| `states`                       | Bundesländer, as the form's codes. Brandenburg is `BR`.                      |
| `includeDeleted`               | Auch geschlossene Registerblätter oder gelöschte Zweigniederlassungen finden |
| `withoutBranches`              | Zweigniederlassungen ausblenden                                              |
| `language`                     | Sprache, such as `Deutsch`                                                   |
| `publishedFrom`, `publishedTo` | Veröffentlichungszeitraum, as `YYYY-MM-DD`. Set both or neither.             |

For `legalForm`, `registerCourt`, `registerType`, and `language`, use the exact text from the form. If there's no match, the error lists the options that the form shows.

## Results

| Field         | Value                                                                      |
| ------------- | -------------------------------------------------------------------------- |
| `pageCount`   | Number of result pages. 0 if nothing matches.                              |
| `limitNotice` | The notice that the page shows about a limit on the results, or null.      |
| `groups`      | Each `company` on the first page, with the `publications` listed below it. |

A publication's `company` can differ from the group's company, for example when a parent company publishes for its subsidiary. For all fields, see [`results.ts`](src/flows/searchAllAreas/results.ts). Dates are `YYYY-MM-DD`.

## Read a company's register information

To open the register information of one company, pass its EUID, which each company in the results has:

```ts
import { readRegister } from "unternehmensregister-client";

const register = await readRegister(page, { euid: "DEY1206.HRB400361" });

console.log(register.name, register.seat);
for (const { code, label, available } of register.documents) console.log(code, label, available);
```

From the command line:

```sh
pnpm --silent read:register '{"euid":"DEY1206.HRB400361"}'
```

The flow runs a new search for the EUID, because the page depends on the token of a search. Then it follows **Registerinformationen des Registergerichts** and **Registerinformationen anzeigen**, and leaves the tab open on that page. It returns all fields of the company from the search results, and the following:

| Field       | Value                                                                                                                               |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `state`     | The state of the register court, such as `Thüringen`.                                                                               |
| `seat`      | The company's seat, such as `Eisenach`.                                                                                             |
| `history`   | The names and seats that the page lists under "Historie".                                                                           |
| `documents` | The documents AD, CD, HD, DK, UT, and SI, each with whether it's `available`, and a `url` if it opens a page instead of a download. |

For all fields, see [`readRegister.ts`](src/flows/readRegister/readRegister.ts).

## Read a publication

To read a publication, such as a company's annual financial statements ("Jahresabschluss"), pass the company's EUID, and the publication's `title` and `date` from `searchAllAreas`:

```ts
import { readPublication } from "unternehmensregister-client";

const { publication, content } = await readPublication(page, {
  euid: "DEX1112R.HRA5877FL",
  title: "Jahresabschluss zum Geschäftsjahr vom 01.01.2023 bis zum 31.12.2023",
  date: "2024-08-13",
});

console.log(publication.company);
for (const { section, header, rows } of content.tables) console.log(section, header, rows);
```

From the command line:

```sh
pnpm --silent read:publication '{"euid":"DEX1112R.HRA5877FL","title":"Jahresabschluss zum Geschäftsjahr vom 01.01.2023 bis zum 31.12.2023","date":"2024-08-13"}'
```

`publication` is the entry from the search results, and `content` has the following fields:

| Field    | Value                                                                                             |
| -------- | ------------------------------------------------------------------------------------------------- |
| `text`   | The whole publication as text.                                                                    |
| `tables` | Each table, such as the two sides of the balance sheet, with its `section`, `header`, and `rows`. |
| `html`   | The publication's HTML. It comes from the site, so sanitize it before you show it.                |

- **You solve the security check.** The site shows a CAPTCHA, "Sicherheitsabfrage", before a publication. The flow brings the tab to the front and waits up to five minutes until you solve it. In headless Chrome, the flow fails when the check appears.
- **The title must match exactly.** If no publication on that date has the title, the error lists the titles that the register shows. If several have it, the flow fails.
- **The values are text.** Amounts stay as the page shows them, such as `386.695,00`, because companies format their tables differently.
- **The flow tries again.** If the site shows an error page, the flow starts again with a new search, up to three times in total. You might need to solve the check again.

## Download a register extract

To download a register extract as a PDF, pass the company's EUID and a folder. There's a flow for each kind of extract:

| Flow                           | Command            | Extract                                                                                                   |
| ------------------------------ | ------------------ | --------------------------------------------------------------------------------------------------------- |
| `downloadCurrentExtract`       | `pnpm download:ad` | The current extract (AD, "Aktueller Abdruck").                                                            |
| `downloadChronologicalExtract` | `pnpm download:cd` | The chronological extract (CD, "Chronologischer Abdruck"), with the current entries and the earlier ones. |

```ts
import { downloadCurrentExtract } from "unternehmensregister-client";

const { path, register } = await downloadCurrentExtract(page, {
  euid: "DER1101.HRA27542",
  directory: "downloads",
});

console.log(register.name, path);
```

From the command line:

```sh
pnpm --silent download:ad '{"euid":"DER1101.HRA27542","directory":"downloads"}'
```

`path` is the file's absolute path, and `register` is the result of `readRegister`. The file keeps the site's name, and replaces a file with the same name in the folder. If the site shows an error page, the flow starts again with a new search, up to three times in total.

The extracts can contain personal data, such as names, birth dates, and home towns, so follow data protection law when you store or share them.

## List a company's filed documents

To list the documents that are filed for a company, such as its articles of association and its lists of shareholders, pass its EUID:

```ts
import { listDocuments } from "unternehmensregister-client";

const { register, documents } = await listDocuments(page, { euid: "DER1101.HRB58414" });

console.log(register.name);
for (const { title, folders } of documents) console.log(folders.join(" > "), title);
```

From the command line:

```sh
pnpm --silent list:documents '{"euid":"DER1101.HRB58414"}'
```

The flow opens the document view (DK) and all of its folders. It doesn't download any document. If the site shows an error page, the flow starts again with a new search, up to three times in total. `register` is the result of `readRegister`, and each entry in `documents` has the following fields:

| Field     | Value                                                                                                    |
| --------- | -------------------------------------------------------------------------------------------------------- |
| `title`   | The document's title, such as `Anmeldung vom 05.08.2026`.                                                |
| `folders` | The names of the folders that lead to the document, from the outermost to the innermost.                 |
| `id`      | The page's ID for the document. It stays the same in a later search, but the site doesn't document that. |

The register shows some documents in several folders. The list then has an entry for each folder, all with the same `id`.

## Download filed documents

To download filed documents of a company, pass their IDs from `listDocuments`, and a folder:

```ts
import { downloadDocuments, listDocuments } from "unternehmensregister-client";

const euid = "DER1101.HRB58414";
const { documents } = await listDocuments(page, { euid });
const articles = documents.filter(({ title }) => title.startsWith("Gesellschaftsvertrag"));

const { downloaded, failed } = await downloadDocuments(page, {
  euid,
  ids: articles.map(({ id }) => id),
  directory: "downloads",
});
for (const { path, format } of downloaded) console.log(path, format);
for (const { document, reason } of failed) console.error(document.title, reason);
```

From the command line:

```sh
pnpm --silent download:documents '{"euid":"DER1101.HRB58414","ids":["<id>","<id>"],"directory":"downloads"}'
```

The flow downloads each document as a PDF, or as a TIFF if the register has no PDF, as for many documents from before 2021. It downloads a document once, even if you pass its ID several times. It returns the following:

| Field        | Value                                                                                                     |
| ------------ | --------------------------------------------------------------------------------------------------------- |
| `downloaded` | Each `document` from the list, with the file's absolute `path` and its `format`: `pdf`, `tif`, or `tiff`. |
| `failed`     | Each `document` that the flow couldn't download, with the `reason`.                                       |
| `register`   | The result of `readRegister`.                                                                             |

- **The flow tries again.** The site often answers a download with a 502 error a few times in a row, so the flow tries each document up to three times. Each new try starts with a new search, because the download needs a new token. If the site refuses a request, the flow stops, and keeps the files that it already saved.
- **Check `failed`.** If some documents fail, the flow still succeeds, and the command still exits with code 0.
- **You can follow the progress.** To get each entry of `downloaded` as soon as its file is complete, pass `onReport` as an option.
- **The flow names the files.** The site gives all documents of a company the same file name, so the flow builds a name from the EUID, the title, and a short code for the ID, such as `DER1101.HRA27542_Anmeldung_vom_29.08.2024_a8e73dc1.pdf`. If you download a document again, the new file replaces the old one.
- **The documents can contain personal data**, such as names, birth dates, and signatures. Follow data protection law when you store or share them.
- **Don't download anything else** in the client's Chrome while the flow runs.

## Download and read the structured register content

The structured register content (SI) is an XML file in the XJustiz format, the data standard of the German courts. To download and read it, pass the EUID and a folder:

```ts
import { downloadStructuredContent } from "unternehmensregister-client";

const { path, register, content } = await downloadStructuredContent(page, {
  euid: "DEY1206.HRB400361",
  directory: "downloads",
});

console.log(content.legalForm?.label, content.address?.city, content.capital?.amount);
for (const participant of content.participants) {
  const name = participant.kind === "person" ? participant.lastName : participant.name;
  console.log(name, participant.roles[0]?.label);
}
```

From the command line:

```sh
pnpm --silent download:si '{"euid":"DEY1206.HRB400361","directory":"downloads"}'
```

`path` is the file's absolute path, and `register` is the result of `readRegister`. The file keeps the site's name, such as `Jena_HRB_400361_SI_29.12.2026.XML`, and replaces a file with the same name in the folder.

`content` holds the data from the XML:

| Field                                             | Value                                                                                    |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `name`, `legalForm`, `seat`, `address`, `purpose` | The company's basic data.                                                                |
| `court`, `registerType`, `registerNumber`         | Where the company is registered.                                                         |
| `capital`                                         | The share capital. Old entries can still use `DEM`.                                      |
| `furtherContributions`                            | The members' duty to pay further contributions, for a cooperative.                       |
| `representation`                                  | The general rule for who represents the company.                                         |
| `participants`                                    | People and companies with their roles, powers, and, for limited partners, contributions. |
| `articlesDate`, `articlesChanged`                 | The date of the articles of association, and of their last change.                       |
| `entries`                                         | Other entries as text, such as profit transfer agreements and insolvency proceedings.    |
| `lastEntry`, `entryCount`, `retrieved`            | The state of the register entry.                                                         |

A field is null when the file doesn't contain it. For the types, see [`structuredContent.ts`](src/flows/downloadStructuredContent/structuredContent.ts).

To read a file that you already have, use `parseStructuredContent(xml)`.

- **Not every company has this file.** If the register doesn't offer it, the flow fails.
- **The flow tries again.** If the site shows an error page, the flow starts again with a new search, up to three times in total.
- **The data is personal.** It includes names, birth dates, and home towns, so follow data protection law when you store or share it.
- **A company can appear as a person.** Some courts record a company that way. Then `lastName` holds its name, and `firstName` is null.
- **Download one file at a time.** Chrome has one download folder for all tabs, so don't download anything else in the client's Chrome while the flow runs.

## Behavior to know about

- Sometimes the courts' register portal is down. The flow then fails with a `FlowError` whose `cause` is a `PortalError`. Try again later.
- The flow accepts only the necessary cookies if the cookie dialog appears.
- Each search starts with an empty form. The site remembers the last search in a cookie, which the flow deletes first.
- The results page depends on a short-lived token, so the flow reads it in the same tab right after the search. A saved results address stops working.
- `searchAllAreas` reads only the first page of results, and doesn't open publications. To open one, use `readPublication`. No flow solves CAPTCHAs.
- The site's `robots.txt` disallows crawling the search pages. Use the flow for searches that you run yourself, not for unattended bulk queries.
- Chrome uses its own profile in `~/.unternehmensregister-client`. To use another Chromium browser, set `CHROME_PATH`.
- A redesign of the website can break the flow.

## Find elements on the page

To add or change a lookup, follow the [query priority](https://github.com/rilexus/browser/blob/main/src/page/README.md#query-priority). Copy names from the German page. The search form replaces its dropdown fields whenever a list opens or closes, so look them up again right before each click.

These lookups skip the priority on purpose. If you add one, explain why in a code comment.

| Lookup                                                                                                     | Why                                                                                  |
| ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Test ID `hidden_input` in [`form.ts`](src/flows/searchAllAreas/form.ts)                                    | The field that holds the submitted date is hidden, so it has no role or name         |
| `aria-controls` in [`form.ts`](src/flows/searchAllAreas/form.ts)                                           | It leads from the "Bundesländer" button to its panel, whose own ID is generated      |
| Test ID `companyHeader` in [`readRegister.ts`](src/flows/readRegister/readRegister.ts)                     | A row's accessible name is all of its text, so the flow uses its position            |
| Test ID `registerDocumentDownloadComponent` in [`readRegister.ts`](src/flows/readRegister/readRegister.ts) | The list's name contains a number that changes                                       |
| Test ID `searchResultTable` in [`results.ts`](src/flows/searchAllAreas/results.ts)                         | The results table has no accessible name                                             |
| Test ID `label` in [`readPublication.ts`](src/flows/readPublication/readPublication.ts)                    | A title can contain soft hyphens, so the flow uses the publication's position        |
| Test ID `scroll-info-content` in [`readPublication.ts`](src/flows/readPublication/readPublication.ts)      | The publication's container has no role, name, or test ID, but its first child does  |
| `aria-expanded` in [`listDocuments.ts`](src/flows/listDocuments/listDocuments.ts)                          | The queries can't filter by state, and the flow needs the closed folders             |
| Test ID `Dokumente zum Rechtsträger` in [`listDocuments.ts`](src/flows/listDocuments/listDocuments.ts)     | `readMain` waits for a test ID, and this one belongs to the outermost folder         |
| Test IDs in [`downloadDocuments.ts`](src/flows/downloadDocuments/downloadDocuments.ts)                     | Titles repeat, and only the hidden ID field shows which document the form belongs to |
| Test IDs and tags in `parseResults`, `parseRegister`, `parseDocuments`, and `parsePublicationContent`      | They parse saved HTML, which has no accessibility tree                               |

## Repair a broken lookup

If a search from the command line can't find an element, the client saves a report in `~/.unternehmensregister-client/failures`. Ask Claude Code to repair it, or run `/repair-lookup`. Reports contain the page's content, so don't share them.

## Scripts

| Command                   | Description                                                                            |
| ------------------------- | -------------------------------------------------------------------------------------- |
| `pnpm search:all-areas`   | Builds the project and runs one search.                                                |
| `pnpm read:register`      | Builds the project and reads one company's register information.                       |
| `pnpm read:publication`   | Builds the project and reads one publication of a company.                             |
| `pnpm list:documents`     | Builds the project and lists one company's filed documents.                            |
| `pnpm download:documents` | Builds the project and downloads filed documents of one company.                       |
| `pnpm download:ad`        | Builds the project and downloads one company's current register extract.               |
| `pnpm download:cd`        | Builds the project and downloads one company's chronological register extract.         |
| `pnpm download:si`        | Builds the project, and downloads and reads one company's structured register content. |
| `pnpm build`              | Compiles `src` to `dist`.                                                              |
| `pnpm check`              | Runs lint, type check, and tests.                                                      |
| `pnpm release`            | Releases a new version.                                                                |

## Release a new version

Commit your changes on `main`, then run the command with the part of the version to increase:

```sh
pnpm release patch # Or minor, or major.
```

The command stops if you have uncommitted changes, if `origin/main` has commits that you don't have, or if `pnpm check` fails. Otherwise, it updates the version in `package.json` and in the install instructions of this README, commits the changes, adds a tag such as `v0.1.1`, and pushes the commit and the tag to GitHub.

Projects that pin a version keep it until you change the tag in their `package.json`.

## License

[MIT](LICENSE)
