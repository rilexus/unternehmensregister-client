import { describe, expect, it } from "vitest";
import type { Publication, ResultGroup } from "../searchAllAreas/index.js";
import { findPublication } from "./readPublication.js";

const group = (...titles: string[]): ResultGroup => ({
  company: null,
  publications: titles.map((title) => ({ title }) as Publication),
});

describe("findPublication", () => {
  it("returns the position among the publications of all groups", () => {
    const groups = [group("Jahresabschluss 2022", "Lagebericht"), group("Jahresabschluss 2023")];
    expect(findPublication({ groups }, "Jahresabschluss 2023")).toEqual({
      publication: { title: "Jahresabschluss 2023" },
      index: 2,
    });
  });

  it("accepts a title with the page's soft hyphens and line breaks", () => {
    const groups = [group("Jahresabschluss zum Geschäftsjahr")];
    expect(findPublication({ groups }, "Jahres\u00ADabschluss\n zum Geschäftsjahr").index).toBe(0);
  });

  it("lists the available titles if none matches", () => {
    const groups = [group("Lagebericht")];
    expect(() => findPublication({ groups }, "Jahresabschluss")).toThrow('lists: "Lagebericht".');
    expect(() => findPublication({ groups: [] }, "Jahresabschluss")).toThrow("lists: nothing.");
  });

  it("rejects a title that several publications have", () => {
    const groups = [group("Jahresabschluss", "Jahresabschluss")];
    expect(() => findPublication({ groups }, "Jahresabschluss")).toThrow("lists 2 publications");
  });
});
