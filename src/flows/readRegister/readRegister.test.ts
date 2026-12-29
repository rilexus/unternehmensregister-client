import { describe, expect, it } from "vitest";
import { parseRegister } from "./readRegister.js";

const BASE = "https://www.unternehmensregister.de/de/registerinformationen?payload=x";

const row = (documents: string) => `<tr data-testid="companyDataRow">
  <td colspan="5"><div><span>BMW Fahrzeugtechnik GmbH</span></div></td>
  <td><div><span>Eisenach</span></div></td><td><div><span>Aktuell</span></div></td>
  <td><ul data-testid="registerDocumentDownloadComponent">${documents}</ul></td>
</tr>`;

const page = (rows: string, history = "") => `<main><table>
  <thead><tr><th>Land</th></tr></thead>
  <tbody>
    <tr><td colspan="8"><span>Thüringen</span> &nbsp; <b>Amtsgericht &nbsp; Jena &nbsp; HRB &nbsp; 400361</b></td></tr>
    ${rows}
    <tr><td colspan="7"><div><table data-testid="historyComponent"><tbody>
      <tr><td>Historie</td></tr>${history}
    </tbody></table></div></td></tr>
  </tbody>
</table></main>`;

const documents = `
  <li><button type="button" aria-label="Aktuellen Abdruck herunterladen">AD</button></li>
  <li><a aria-label="Unternehmensträger ansehen" href="/de/ut?companyName=BMW&amp;payload=y">UT</a></li>
  <li><button disabled="" type="button" aria-label="Strukturierten Registerinhalt herunterladen">SI</button></li>`;

const history = `<tr>
  <td><span>1</span>.)&nbsp;<span>BMW Fahrzeugtechnik GmbH</span></td>
  <td><div><span>1</span>.)&nbsp;<span>Krauthausen</span></div></td>
  <td><div><span>&nbsp;</span></div></td>
</tr>`;

describe("parseRegister", () => {
  it("reads the seat, the history, and the documents", () => {
    expect(parseRegister(page(row(documents), history), BASE)).toEqual({
      state: "Thüringen",
      seat: "Eisenach",
      history: [{ name: "BMW Fahrzeugtechnik GmbH", seat: "Krauthausen" }],
      documents: [
        { code: "AD", label: "Aktuellen Abdruck herunterladen", available: true, url: null },
        {
          code: "UT",
          label: "Unternehmensträger ansehen",
          available: true,
          url: "https://www.unternehmensregister.de/de/ut?companyName=BMW&payload=y",
        },
        {
          code: "SI",
          label: "Strukturierten Registerinhalt herunterladen",
          available: false,
          url: null,
        },
      ],
    });
  });

  it("reads an empty history", () => {
    expect(parseRegister(page(row(documents)), BASE).history).toEqual([]);
  });

  it.each([
    ["no company", ""],
    ["several companies", row(documents) + row(documents)],
  ])("rejects a page with %s", (_, rows) => {
    expect(() => parseRegister(page(rows), BASE)).toThrow("unknown format");
  });
});
