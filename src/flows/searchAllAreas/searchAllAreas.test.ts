import { describe, expect, it } from "vitest";
import { searchAllAreasInput } from "./searchAllAreas.js";

const messages = (input: unknown) =>
  searchAllAreasInput.safeParse(input).error?.issues.map(({ message }) => message);

describe("searchAllAreasInput", () => {
  it("trims text and fills in defaults", () => {
    expect(searchAllAreasInput.parse({ companyName: " Siemens " })).toEqual({
      companyName: "Siemens",
      states: [],
      includeDeleted: false,
      withoutBranches: false,
    });
  });

  it.each([{}, { includeDeleted: true }, { states: [] }])("rejects %j as too broad", (input) => {
    expect(messages(input)).toEqual(["Set at least one search criterion."]);
  });

  it("accepts states as the only criterion", () => {
    expect(messages({ states: ["BR"] })).toBeUndefined();
  });

  it("rejects an incomplete or reversed date range", () => {
    expect(messages({ publishedFrom: "2026-01-01" })).toEqual([
      "Set both publishedFrom and publishedTo, or neither.",
    ]);
    expect(messages({ publishedFrom: "2026-02-01", publishedTo: "2026-01-01" })).toEqual([
      "publishedFrom must not be after publishedTo.",
    ]);
  });

  it("rejects invalid dates, unknown states, and unknown fields", () => {
    const base = { companyName: "Siemens" };
    for (const extra of [{ publishedFrom: "2026-02-30" }, { states: ["BB"] }, { name: "x" }]) {
      expect(searchAllAreasInput.safeParse({ ...base, ...extra }).success).toBe(false);
    }
  });
});
