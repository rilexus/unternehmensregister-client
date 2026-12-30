import { describe, expect, it } from "vitest";
import { parseDocuments } from "./listDocuments.js";

const folder = (name: string, content: string) => `
  <div data-testid="${name}" role="treeitem" aria-expanded="true"><button data-testid="fld_${name}">
    <span aria-hidden="true">▼</span><span><strong>${name}</strong></span>
  </button><div role="group">${content}</div></div>`;

const document = (id: string, title: string) => `
  <div data-testid="${id}" role="treeitem"><button data-testid="${id}">${title}</button></div>`;

const page = (content: string) => `<main><div role="tree">${content}</div></main>`;

describe("parseDocuments", () => {
  it("reads the documents at any depth, with their folders", () => {
    const html = page(
      folder(
        "Dokumente zum Rechtsträger",
        folder("Liste der Gesellschafter", document("a", "Liste vom &lt;unbekannt&gt;")) +
          folder(
            "Weitere Urkunden / Unterlagen",
            folder("Anmeldung", document("b", "Anmeldung vom 05.08.2026")) +
              document("a", "Liste vom &lt;unbekannt&gt;"),
          ),
      ),
    );
    expect(parseDocuments(html)).toEqual([
      {
        id: "a",
        title: "Liste vom <unbekannt>",
        folders: ["Dokumente zum Rechtsträger", "Liste der Gesellschafter"],
      },
      {
        id: "b",
        title: "Anmeldung vom 05.08.2026",
        folders: ["Dokumente zum Rechtsträger", "Weitere Urkunden / Unterlagen", "Anmeldung"],
      },
      {
        id: "a",
        title: "Liste vom <unbekannt>",
        folders: ["Dokumente zum Rechtsträger", "Weitere Urkunden / Unterlagen"],
      },
    ]);
  });

  it("ignores an empty folder", () => {
    expect(parseDocuments(page(folder("Anzeige nach Eingang", "")))).toEqual([]);
  });

  it("rejects a page without a tree", () => {
    expect(() => parseDocuments("<main></main>")).toThrow("unknown format");
  });
});
