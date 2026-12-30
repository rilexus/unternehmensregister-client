/** Reading the content of a publication, such as annual financial statements. */
import { type HTMLElement, parse } from "node-html-parser";
import { textOf } from "../../helpers/content.js";

export interface PublicationContent {
  /** The whole publication as text, with tabs between the cells of a table. */
  text: string;
  /** The tables in the order of the page, such as the two sides of the balance sheet. */
  tables: PublicationTable[];
  /** The publication's HTML. It comes from the site, so sanitize it before you show it. */
  html: string;
}

export interface PublicationTable {
  /** The last section heading above the table, such as `Handelsbilanz`. */
  section: string | null;
  /** The rows at the top, such as `["Aktiva", "", ""]` and `["", "31.12.2023 EUR", "31.12.2022 EUR"]`. */
  header: string[][];
  /**
   * The other rows, such as `["A. Anlagevermögen", "9,00", "9,00"]`. All values are text, as the page
   * shows them. A cell that spans several columns or rows has its text only in the first one.
   */
  rows: string[][];
}

/**
 * @param html The HTML of the element that contains the publication.
 * @param text The element's text as the page shows it.
 */
export function parsePublicationContent(html: string, text: string): PublicationContent {
  const root = parse(html);
  // The page adds these hints for scrolling to wide tables.
  for (const hint of root.querySelectorAll('.scroll-info, [data-testid="scroll-info-content"]')) {
    hint.remove();
  }

  const tables: PublicationTable[] = [];
  let section: string | null = null;
  for (const element of root.querySelectorAll("h3, table")) {
    if (element.tagName === "H3") {
      section = textOf(element) ?? section;
      continue;
    }
    // The site also uses tables for the layout, such as `begin_pub` around the whole publication.
    if (element.id === "begin_pub" || element.querySelector("table")) continue;
    const rows = element.querySelectorAll("tr");
    const cells = readCells(rows);
    if (cells.flat().every((cell) => cell === "")) continue;
    const isHeader = (_: string[], index: number) => rows[index]?.parentNode?.tagName === "THEAD";
    tables.push({
      section,
      header: cells.filter(isHeader),
      rows: cells.filter((row, index) => !isHeader(row, index)),
    });
  }
  return { text: cleanText(text), tables, html: root.toString().trim() };
}

/** Reads the rows' cells, with empty ones where a cell spans several, so that the columns line up. */
function readCells(rows: HTMLElement[]): string[][] {
  const grid: string[][] = rows.map(() => []);
  rows.forEach((row, top) => {
    let column = 0;
    for (const cell of row.querySelectorAll("td, th")) {
      // Skip the places that cells from the rows above take.
      while (grid[top]?.[column] !== undefined) column++;
      const width = span(cell, "colspan");
      const height = span(cell, "rowspan");
      for (const [y, target] of grid.slice(top, top + height).entries()) {
        for (let x = 0; x < width; x++) {
          target[column + x] = x === 0 && y === 0 ? cellText(cell) : "";
        }
      }
      column += width;
    }
  });
  // A row can miss cells before one that spans rows from above.
  return grid.map((row) => Array.from(row, (cell) => cell ?? ""));
}

function span(cell: HTMLElement, name: "colspan" | "rowspan"): number {
  // The limit that browsers use for columns.
  return Math.min(Math.max(Number.parseInt(cell.getAttribute(name) ?? "", 10) || 1, 1), 1000);
}

function cellText(cell: HTMLElement): string {
  // Without this, `31.12.2023<br>EUR` would become one word.
  for (const lineBreak of cell.querySelectorAll("br")) lineBreak.replaceWith(" ");
  return textOf(cell) ?? "";
}

function cleanText(text: string): string {
  return text
    .replaceAll("\u00AD", "")
    .replaceAll("\u00A0", " ")
    .replace(/^scroll\s*$/gm, "")
    .replace(/[^\S\n\t]+$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
