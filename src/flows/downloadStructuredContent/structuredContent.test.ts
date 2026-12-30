import { describe, expect, it } from "vitest";
import { parseStructuredContent } from "./structuredContent.js";

const code = (tag: string, value: string, label = "") =>
  `<tns:${tag} listVersionID="1.0"><!--${label}--><tns:code>${value}</tns:code></tns:${tag}>`;

const money = (amount: string, currency = "EUR") =>
  `<tns:zahl>${amount}</tns:zahl><tns:auswahl_waehrung>${code("waehrung", currency)}</tns:auswahl_waehrung>`;

const participation = (number: number, role: string, subject: string) => `<tns:beteiligung>
  <tns:rolle><tns:rollennummer>${number}</tns:rollennummer>${role}</tns:rolle>
  <tns:beteiligter><tns:auswahl_beteiligter>${subject}</tns:auswahl_beteiligter></tns:beteiligter>
</tns:beteiligung>`;

const organization = (name: string, details = "") =>
  `<tns:organisation><tns:bezeichnung><tns:bezeichnung.aktuell>${name}</tns:bezeichnung.aktuell></tns:bezeichnung>${details}</tns:organisation>`;

const person = (names: string, details = "") =>
  `<tns:natuerlichePerson><tns:vollerName>${names}</tns:vollerName>${details}</tns:natuerlichePerson>`;

const document = ({ participants = "", extract = "", basics = "", extra = "" } = {}) =>
  `<?xml version="1.0"?><tns:nachricht.reg.0400003 xmlns:tns="http://www.xjustiz.de">
  <tns:grunddaten><tns:verfahrensdaten>
    <tns:instanzdaten>
      <tns:auswahl_instanzbehoerde>${code("gericht", "Y1206V", "Amtsgericht Jena - Handelsregister")}</tns:auswahl_instanzbehoerde>
      <tns:aktenzeichen><tns:auswahl_aktenzeichen><tns:aktenzeichen.strukturiert>
        ${code("register", "HRB")}<tns:laufendeNummer>123</tns:laufendeNummer>
      </tns:aktenzeichen.strukturiert></tns:auswahl_aktenzeichen></tns:aktenzeichen>
    </tns:instanzdaten>
    ${participation(1, code("rollenbezeichnung", "287"), organization("Muster GmbH"))}
    ${participation(2, code("rollenbezeichnung", "288"), organization("Amtsgericht Jena"))}
    ${participants}
  </tns:verfahrensdaten></tns:grunddaten>
  <tns:fachdatenRegister>
    <tns:betroffenerRechtstraeger><tns:ref.rollennummer>1</tns:ref.rollennummer></tns:betroffenerRechtstraeger>
    <tns:auszug>${extract}</tns:auszug>
    <tns:basisdatenRegister>
      <tns:rechtstraeger>
        <tns:bezeichnung><tns:bezeichnung.aktuell>Muster &amp; Söhne GmbH</tns:bezeichnung.aktuell></tns:bezeichnung>
        <tns:angabenZurRechtsform>${code("rechtsform", "221110", "Gesellschaft mit beschrÃ¤nkter Haftung (GmbH)")}</tns:angabenZurRechtsform>
        <tns:sitz><tns:ort>Eisenach</tns:ort></tns:sitz>
        <tns:anschrift><tns:strasse>Musterstraße</tns:strasse><tns:hausnummer>2</tns:hausnummer>
          <tns:postleitzahl>99817</tns:postleitzahl><tns:ort>Eisenach</tns:ort></tns:anschrift>
      </tns:rechtstraeger>
      ${basics}
    </tns:basisdatenRegister>
    <tns:auswahl_zusatzangaben>${extra}</tns:auswahl_zusatzangaben>
  </tns:fachdatenRegister>
</tns:nachricht.reg.0400003>`;

describe("parseStructuredContent", () => {
  it("reads files that list the company only as a participant, without labels", () => {
    const plain = (tag: string, value: string) => `<tns:${tag}><code>${value}</code></tns:${tag}>`;
    const content = parseStructuredContent(`<?xml version="1.0"?>
      <tns:nachricht.reg.0400003 xmlns:tns="http://www.xjustiz.de">
      <tns:grunddaten><tns:verfahrensdaten>
        <tns:instanzdaten><tns:aktenzeichen><tns:auswahl_aktenzeichen>
          <tns:aktenzeichen.freitext>HRA 123 FL</tns:aktenzeichen.freitext>
        </tns:auswahl_aktenzeichen></tns:aktenzeichen></tns:instanzdaten>
        ${participation(
          1,
          plain("rollenbezeichnung", "287"),
          organization(
            "Muster GmbH &amp; Co. KG",
            `<tns:sitz><tns:ort>Husum</tns:ort></tns:sitz>
            <tns:registereintragung><tns:registernummer>HRA 123 FL</tns:registernummer></tns:registereintragung>`,
          ),
        )}
        ${participation(2, plain("rollenbezeichnung", "288"), organization("Amtsgericht Flensburg"))}
        ${participation(3, plain("rollenbezeichnung", "252"), organization("Muster Verwaltungs GmbH"))}
      </tns:verfahrensdaten></tns:grunddaten>
      <tns:fachdatenRegister>
        <tns:betroffenerRechtstraeger><tns:ref.rollennummer>1</tns:ref.rollennummer></tns:betroffenerRechtstraeger>
        <tns:basisdatenRegister/>
      </tns:fachdatenRegister></tns:nachricht.reg.0400003>`);
    expect(content).toMatchObject({
      name: "Muster GmbH & Co. KG",
      court: "Amtsgericht Flensburg",
      registerType: "HRA",
      registerNumber: "123 FL",
      seat: "Husum",
    });
    expect(content.participants).toMatchObject([
      {
        name: "Muster Verwaltungs GmbH",
        roles: [{ code: "252", label: "Persönlich haftende(r) Gesellschafter(in)" }],
      },
    ]);
  });

  it("reads the company, and leaves out the court", () => {
    expect(
      parseStructuredContent(
        document({
          extract: `
            <tns:eintragungstext>${code("eintragungsart", "009", "Satzung")}<tns:text>Vertrag vom 07.08.1990</tns:text></tns:eintragungstext>
            <tns:abrufdatum>2026-12-29</tns:abrufdatum><tns:letzteEintragung>2023-02-14</tns:letzteEintragung>
            <tns:anzahlEintragungen>12</tns:anzahlEintragungen>
            <tns:letzteAenderung><tns:aenderungsdatum>2015-01-21</tns:aenderungsdatum></tns:letzteAenderung>`,
          basics: `
            <tns:satzungsdatum><tns:aktuellesSatzungsdatum>1990-08-07</tns:aktuellesSatzungsdatum></tns:satzungsdatum>
            <tns:vertretung><tns:allgemeineVertretungsregelung><tns:auswahl_vertretungsbefugnis>
              ${code("vertretungsbefugnis", "066", "Ein GeschÃ¤ftsfÃ¼hrer vertritt allein.")}
            </tns:auswahl_vertretungsbefugnis></tns:allgemeineVertretungsregelung></tns:vertretung>
            <tns:gegenstand>Fahrzeugtechnik</tns:gegenstand>`,
          extra: `<tns:kapitalgesellschaft><tns:zusatzGmbH><tns:stammkapital>${money("50000.00", "DEM")}</tns:stammkapital></tns:zusatzGmbH></tns:kapitalgesellschaft>`,
        }),
      ),
    ).toEqual({
      name: "Muster & Söhne GmbH",
      legalForm: { code: "221110", label: "Gesellschaft mit beschränkter Haftung (GmbH)" },
      court: "Amtsgericht Jena",
      registerType: "HRB",
      registerNumber: "123",
      seat: "Eisenach",
      address: {
        street: "Musterstraße",
        houseNumber: "2",
        postalCode: "99817",
        city: "Eisenach",
        country: null,
      },
      purpose: "Fahrzeugtechnik",
      capital: { amount: 50000, currency: "DEM" },
      furtherContributions: null,
      representation: "Ein Geschäftsführer vertritt allein.",
      participants: [],
      articlesDate: "1990-08-07",
      articlesChanged: "2015-01-21",
      entries: [{ type: "Satzung", text: "Vertrag vom 07.08.1990" }],
      lastEntry: "2023-02-14",
      entryCount: 12,
      retrieved: "2026-12-29",
    });
  });

  it("reads people with their powers", () => {
    const content = parseStructuredContent(
      document({
        participants: participation(
          4,
          code("rollenbezeichnung", "086", "Geschäftsführer(in)"),
          person(
            "<tns:vorname>Erika</tns:vorname><tns:nachname>Mustermann</tns:nachname>",
            "<tns:geburt><tns:geburtsdatum>1970-01-31</tns:geburtsdatum></tns:geburt><tns:anschrift><tns:ort>Köln</tns:ort></tns:anschrift>",
          ),
        ),
        basics: `<tns:vertretung><tns:vertretungsberechtigte><tns:ref.rollennummer>4</tns:ref.rollennummer>
          <tns:besondereVertretungsregelung>
            <tns:auswahl_vertretungsbefugnis>${code("vertretungsbefugnis", "003", "einzelvertretungsberechtigt")}</tns:auswahl_vertretungsbefugnis>
            <tns:auswahl_befreiungVon181BGB>${code("befreiungVon181BGB", "010", "mit der Befugnis")}</tns:auswahl_befreiungVon181BGB>
          </tns:besondereVertretungsregelung></tns:vertretungsberechtigte></tns:vertretung>`,
      }),
    );
    expect(content.participants).toEqual([
      {
        kind: "person",
        firstName: "Erika",
        lastName: "Mustermann",
        birthDate: "1970-01-31",
        // The label was already correct, so it stays as it is.
        roles: [{ code: "086", label: "Geschäftsführer(in)" }],
        address: { street: null, houseNumber: null, postalCode: null, city: "Köln", country: null },
        representation: "einzelvertretungsberechtigt",
        selfDealing: "mit der Befugnis",
        contribution: null,
      },
    ]);
  });

  it("reads limited partners, their registers, and their contributions", () => {
    const partner = code("rollenbezeichnung", "275", "Kommanditist(in)");
    const register = (authority: string) =>
      `<tns:registereintragung><tns:auswahl_registerbehoerde>${authority}</tns:auswahl_registerbehoerde><tns:registernummer>1</tns:registernummer></tns:registereintragung>`;
    const { participants } = parseStructuredContent(
      document({
        participants: [
          participation(5, partner, person("<tns:nachname>Alt GmbH</tns:nachname>")),
          ...[
            `<tns:inlaendischesRegistergericht>${code("gericht", "P2305", "Amtsgericht Hannover")}</tns:inlaendischesRegistergericht>`,
            "<tns:sonstigeRegisterbehoerde><tns:registerbehoerde>Amtsgericht Essen</tns:registerbehoerde></tns:sonstigeRegisterbehoerde>",
            "<tns:auslaendischeRegisterbehoerde><tns:code>BRA</tns:code><tns:name>Firmenbuch</tns:name></tns:auslaendischeRegisterbehoerde>",
          ].map((authority, index) =>
            participation(
              6 + index,
              partner,
              organization(`Partner ${index}`, register(authority)),
            ),
          ),
        ].join(""),
        extra: `<tns:personengesellschaft><tns:zusatzKG><tns:datenKommanditist><tns:ref.rollennummer>6</tns:ref.rollennummer><tns:hafteinlage>${money("125500.50")}</tns:hafteinlage></tns:datenKommanditist></tns:zusatzKG></tns:personengesellschaft>`,
      }),
    );
    expect(participants[0]).toMatchObject({
      kind: "person",
      firstName: null,
      lastName: "Alt GmbH",
    });
    expect(participants.slice(1)).toMatchObject([
      { register: "Amtsgericht Hannover", contribution: { amount: 125500.5, currency: "EUR" } },
      { register: "Amtsgericht Essen", contribution: null },
      { register: "Firmenbuch", registerNumber: "1" },
    ]);
  });

  it.each([
    ["zusatzAktiengesellschaft><tns:grundkapital><tns:hoehe", "a stock corporation"],
    ["kapital><tns:hoehe", "a general entry"],
  ])("reads the capital from %s, for %s", (path) => {
    const tags = path.split("><tns:");
    const nested = tags.reduceRight(
      (inner, tag) => `<tns:${tag}>${inner}</tns:${tag}>`,
      money("100000.00"),
    );
    const extra = `<tns:kapitalgesellschaft>${nested}</tns:kapitalgesellschaft>`;
    expect(parseStructuredContent(document({ extra })).capital).toEqual({
      amount: 100000,
      currency: "EUR",
    });
  });

  it("reads the articles' date as text, and a cooperative's further contributions", () => {
    const content = parseStructuredContent(
      document({
        extract:
          "<tns:ersteSatzung><tns:satzungsdatumFreitext>01.01.1900 mit Neufassung</tns:satzungsdatumFreitext></tns:ersteSatzung>",
        extra:
          "<tns:genossenschaft><tns:nachschusspflicht>Keine.</tns:nachschusspflicht></tns:genossenschaft>",
      }),
    );
    expect(content).toMatchObject({
      articlesDate: "01.01.1900 mit Neufassung",
      furtherContributions: "Keine.",
      capital: null,
    });
  });

  it("rejects other XML", () => {
    expect(() => parseStructuredContent("<other/>")).toThrow("known format");
  });
});
