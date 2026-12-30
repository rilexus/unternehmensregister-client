import { describe, expect, it } from "vitest";
import { parsePublicationContent } from "./content.js";

const page = (content: string) => `<div>
  <div data-testid="scroll-info-content" hidden="">scroll</div>
  <table id="begin_pub"><tbody><tr><td></td></tr><tr><td>
    <h3 class="z_titel">Muster GmbH &amp; Co. KG</h3>${content}
  </td></tr></tbody></table>
</div>`;

const tablesOf = (content: string) => parsePublicationContent(page(content), "").tables;

describe("parsePublicationContent", () => {
  it("reads a table with its section and header, without the layout table around it", () => {
    const content = `<h3 class="b_teil">Handels\u00ADbilanz</h3>
      <div class="scroll-info"><span>scroll</span></div>
      <table>
        <thead>
          <tr><th colspan="3"><h4>Aktiva</h4></th></tr>
          <tr><th></th><th>31.12.2023<br>EUR</th><th>31.12.2022<br>EUR</th></tr>
        </thead>
        <tbody><tr><td>A. Anlagevermögen</td><td> 9,00 </td><td>8,00</td></tr></tbody>
      </table>`;
    expect(tablesOf(content)).toEqual([
      {
        section: "Handelsbilanz",
        header: [
          ["Aktiva", "", ""],
          ["", "31.12.2023 EUR", "31.12.2022 EUR"],
        ],
        rows: [["A. Anlagevermögen", "9,00", "8,00"]],
      },
    ]);
  });

  it("keeps the columns in line when a cell spans several rows", () => {
    const content = `<table>
      <tr><td rowspan="2">Umsatz</td><td>2023</td><td>1,00</td></tr>
      <tr><td>2022</td><td>2,00</td></tr>
    </table>`;
    expect(tablesOf(content)[0]?.rows).toEqual([
      ["Umsatz", "2023", "1,00"],
      ["", "2022", "2,00"],
    ]);
  });

  it("returns no tables for a publication that has only text", () => {
    expect(tablesOf("<p>Text</p>")).toEqual([]);
  });

  it("removes the scroll hints, soft hyphens, and extra blank lines", () => {
    const text = "Bi\u00ADlanz\n\nscroll \n\n\nA.\t9,00\u00A0EUR\n";
    const content = parsePublicationContent(page('<div class="scroll-info">scroll</div>'), text);
    expect(content.text).toBe("Bilanz\n\nA.\t9,00 EUR");
    expect(content.html).not.toContain("scroll");
  });
});
