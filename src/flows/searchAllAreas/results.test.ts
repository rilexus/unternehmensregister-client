import { describe, expect, it } from "vitest";
import { parseResults } from "./results.js";

const BASE = "https://www.unternehmensregister.de/de/suche?companyName=BMW";

const page = (rows: string, pages = "27 Seiten", limit = "") => `<main>
  <div data-testid="search-results-limit-info">${limit}</div>
  <div data-testid="pages">${pages}</div>
  <table data-testid="searchResultTable">
    <thead><tr><th>Firma</th><th>Information</th><th>Bezeichnung</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>
  <div data-testid="pages">${pages}</div>
</main>`;

const header = `<tr data-testid="companyHeader">
  <th><div><p data-testid="company-name">BMW Fahrzeugtechnik GmbH</p><p>Amtsgericht Jena</p>
    <p>HRB 400361 </p><p>EUID: DEY1206.HRB400361</p><p>Status: Aktuell</p>
    <p>Letzte Aktualisierung: 14.02.2023 </p></div></th>
  <th data-testid="company-information"><div>Registerinformationen</div></th>
  <th><div><p><a href="/de/registerPortalAdvice?payload=x">Registerinformationen</a></p></div></th>
</tr>`;

const publication = (details = "", more = "") => `<tr>
  <td data-testid="company"><div>BMW Fahrzeugtechnik GmbH, Eisenach</div></td>
  <td data-testid="information"><div><span>Rechnungs\u00ADlegung / Finanz\u00ADberichte</span><br><span>Bundesanzeiger</span></div></td>
  <td data-testid="label"><div><div>
    <a data-testid="normal-pub" href="/de/veroeffentlichung?payload=a&amp;b=c">Jahresabschluss</a>${details}<span data-cy="searchResult-date">Datum: 10.02.2015</span><span>Sprache: Deutsch</span>
  </div></div><div>${more}</div></td>
</tr>`;

describe("parseResults", () => {
  it("reads a register number with the register's full name", () => {
    const row = header.replace("HRB 400361 ", "Genossenschafts\u00ADregister 360001");
    expect(parseResults(page(row), BASE).groups[0]?.company?.registerNumber).toBe(
      "Genossenschaftsregister 360001",
    );
  });

  it("reads a company and its publications", () => {
    expect(parseResults(page(header + publication()), BASE)).toEqual({
      pageCount: 27,
      limitNotice: null,
      groups: [
        {
          company: {
            name: "BMW Fahrzeugtechnik GmbH",
            court: "Amtsgericht Jena",
            registerNumber: "HRB 400361",
            euid: "DEY1206.HRB400361",
            status: "Aktuell",
            lastUpdated: "2023-02-14",
          },
          publications: [
            {
              company: "BMW Fahrzeugtechnik GmbH, Eisenach",
              category: "Rechnungslegung / Finanzberichte",
              source: "Bundesanzeiger",
              title: "Jahresabschluss",
              date: "2015-02-10",
              language: "Deutsch",
              relatedCompany: null,
              note: null,
              exemptedCompanies: [],
              url: "https://www.unternehmensregister.de/de/veroeffentlichung?payload=a&b=c",
            },
          ],
        },
      ],
    });
  });

  it("reads the optional details of a publication", () => {
    const row = publication(
      "<div>Bayerische Motoren Werke Aktiengesellschaft, München</div><strong>Ergänzung</strong>",
      "<button>Befreite Unternehmen anzeigen</button><ul><li>BMW M GmbH, München</li><li>Alphabet</li></ul>",
    );
    expect(parseResults(page(row), BASE).groups[0]?.publications[0]).toMatchObject({
      relatedCompany: "Bayerische Motoren Werke Aktiengesellschaft, München",
      note: "Ergänzung",
      exemptedCompanies: ["BMW M GmbH, München", "Alphabet"],
    });
  });

  it("reads a register announcement, which nests its link and has no source", () => {
    const row = `<tr>
      <td data-testid="company"><div>Siemens Aktiengesellschaft, Berlin und München</div></td>
      <td data-testid="information"><div><span>Registerbekanntmachungen </span><br><span></span></div></td>
      <td data-testid="label"><div><svg></svg><div>
        <span data-testid="other-content-type"><a href="/de/veroeffentlichung?payload=x">Registerbekanntmachung nach dem Umwandlungsgesetz</a></span><span data-cy="searchResult-date">Datum: 09.12.2026</span><span>Sprache: Deutsch</span>
      </div></div></td>
    </tr>`;
    expect(parseResults(page(row), BASE).groups[0]?.publications[0]).toMatchObject({
      category: "Registerbekanntmachungen",
      source: null,
      title: "Registerbekanntmachung nach dem Umwandlungsgesetz",
      date: "2026-12-09",
      language: "Deutsch",
    });
  });

  it("starts a group for each company, and one without a company if needed", () => {
    const { groups } = parseResults(
      page(publication() + header + header + publication() + publication()),
      BASE,
    );
    expect(groups.map(({ company, publications }) => [company?.name, publications.length])).toEqual(
      [
        [undefined, 1],
        ["BMW Fahrzeugtechnik GmbH", 0],
        ["BMW Fahrzeugtechnik GmbH", 2],
      ],
    );
  });

  it("reads page counts and the limit notice", () => {
    expect(parseResults(page("", "0 Seiten"), BASE)).toEqual({
      pageCount: 0,
      limitNotice: null,
      groups: [],
    });
    expect(parseResults(page(header, "1.234 Seiten", "Zu viele Treffer"), BASE)).toMatchObject({
      pageCount: 1234,
      limitNotice: "Zu viele Treffer",
    });
  });

  it("rejects a page or row with an unknown format", () => {
    expect(() => parseResults("<main></main>", BASE)).toThrow(/unknown format/);
    expect(() => parseResults(page("<tr><td>Hinweis</td></tr>"), BASE)).toThrow(/Hinweis/);
  });
});
