import { describe, expect, it } from "vitest";
import { fileName } from "./downloadDocuments.js";

const EUID = "DER1101.HRA27542";

describe("fileName", () => {
  it("contains the company and the title", () => {
    expect(fileName(EUID, { id: "a", title: "Anmeldung vom 29.08.2024" }, ".pdf")).toMatch(
      /^DER1101\.HRA27542_Anmeldung_vom_29\.08\.2024_[0-9a-f]{8}\.pdf$/,
    );
  });

  it("differs for documents with the same title", () => {
    const title = "Jahresabschluss / Bilanz zum 31.12.2023";
    expect(fileName(EUID, { id: "a", title }, ".pdf")).not.toBe(
      fileName(EUID, { id: "b", title }, ".pdf"),
    );
  });

  it("removes characters that a path can't contain", () => {
    const title = "=> ../Liste \\ am <Aufnahmedatum: unbekannt>";
    expect(fileName(EUID, { id: "a", title }, ".tif")).toMatch(
      /^DER1101\.HRA27542_.._Liste_am_Aufnahmedatum_unbekannt_[0-9a-f]{8}\.tif$/,
    );
  });
});
