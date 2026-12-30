/** Reading structured register content (SI): XML in the XJustiz format. */
import { DOMParser, type Element, type Node } from "@xmldom/xmldom";

export interface StructuredContent {
  name: string;
  /** Such as `221110`, `Gesellschaft mit beschränkter Haftung (GmbH)`. */
  legalForm: CodedValue | null;
  /** The register court, such as `Amtsgericht Jena`. */
  court: string | null;
  /** Such as `HRB`. */
  registerType: string | null;
  /** Without the register type, such as `400361`. */
  registerNumber: string | null;
  seat: string | null;
  address: Address | null;
  /** What the company does (Gegenstand). */
  purpose: string | null;
  /** The share capital. Null for legal forms without one, such as a KG. */
  capital: Money | null;
  /** The members' duty to pay further contributions (Nachschusspflicht), for a cooperative. */
  furtherContributions: string | null;
  /** The general rule for who represents the company. */
  representation: string | null;
  /** The people and companies with a role, such as managing directors and limited partners. */
  participants: Participant[];
  /** The date of the articles of association. `YYYY-MM-DD`, or free text such as `01.01.1900 mit …`. */
  articlesDate: string | null;
  /** When the articles last changed, as `YYYY-MM-DD`. */
  articlesChanged: string | null;
  /** Other entries as text, such as profit transfer agreements and insolvency proceedings. */
  entries: Entry[];
  /** The date of the last entry in the register, as `YYYY-MM-DD`. */
  lastEntry: string | null;
  entryCount: number | null;
  /** The day of the download, as `YYYY-MM-DD`. */
  retrieved: string | null;
}

/** A value from an XJustiz code list. The label comes from a comment, so it can be missing. */
export interface CodedValue {
  code: string;
  label: string | null;
}

export interface Money {
  amount: number;
  /** Such as `EUR`. Old entries can still use `DEM`. */
  currency: string | null;
}

export interface Address {
  street: string | null;
  houseNumber: string | null;
  postalCode: string | null;
  city: string | null;
  /** Usually null for Germany. */
  country: string | null;
}

interface ParticipantBase {
  /** Such as `086`, `Geschäftsführer(in)`. */
  roles: CodedValue[];
  /** For a person, usually only the city. */
  address: Address | null;
  /** How this participant represents the company, if it differs from the general rule. */
  representation: string | null;
  /** The exemption from the ban on self-dealing in § 181 BGB. */
  selfDealing: string | null;
  /** The liable contribution of a limited partner (Hafteinlage). */
  contribution: Money | null;
}

export interface Person extends ParticipantBase {
  kind: "person";
  /** Null when a court recorded a company as a person. `lastName` holds the company's name then. */
  firstName: string | null;
  lastName: string;
  /** As `YYYY-MM-DD`. */
  birthDate: string | null;
}

export interface Organization extends ParticipantBase {
  kind: "organization";
  name: string;
  seat: string | null;
  /** The register that lists the organization, such as `Amtsgericht Hannover`. */
  register: string | null;
  /** Such as `HRB 204239`. */
  registerNumber: string | null;
}

export type Participant = Person | Organization;

export interface Entry {
  /** Such as `Satzung`, `Unternehmensvertrag`, `Insolvenz`, or `Freitext`. */
  type: string | null;
  text: string;
}

/** The register court and whoever submitted the data, which aren't part of the company. */
const COURT_ROLE = "288";
const ADMINISTRATIVE_ROLES = [COURT_ROLE, "215"];

/** For files without comments, which otherwise give only the code. */
const ROLE_LABELS: Record<string, string> = {
  "086": "Geschäftsführer(in)",
  "252": "Persönlich haftende(r) Gesellschafter(in)",
  "275": "Kommanditist(in)",
};

/** Reads the XML of a structured register content (SI) file. */
export function parseStructuredContent(xml: string): StructuredContent {
  const root = new DOMParser().parseFromString(xml, "text/xml").documentElement;
  const procedure = find(root, "grunddaten", "verfahrensdaten");
  const data = find(root, "fachdatenRegister");
  const basics = find(data, "basisdatenRegister");
  // The software of some courts, such as Flensburg, lists the company only as a participant.
  const company = find(basics, "rechtstraeger") ?? findCompany(procedure, data);
  const name = text(company, "bezeichnung", "bezeichnung.aktuell");
  if (root?.localName !== "nachricht.reg.0400003" || !name) {
    throw new Error("The XML isn't structured register content in a known format.");
  }

  const instance = find(procedure, "instanzdaten");
  const file = find(instance, "aktenzeichen", "auswahl_aktenzeichen", "aktenzeichen.strukturiert");
  // Without a structured case number, the company's own entry has it, such as `HRA 123 FL`.
  const registration = /^(\S+)\s+(.+)$/.exec(
    text(company, "registereintragung", "registernummer") ?? "",
  );
  const extract = find(data, "auszug");
  const extra = find(data, "auswahl_zusatzangaben");
  const entryCount = text(extract, "anzahlEintragungen");
  return {
    name,
    legalForm: coded(find(company, "angabenZurRechtsform", "rechtsform")),
    court: parseCourt(procedure) ?? label(find(instance, "auswahl_instanzbehoerde", "gericht")),
    registerType: text(file, "register", "code") ?? registration?.[1] ?? null,
    registerNumber: text(file, "laufendeNummer") ?? registration?.[2] ?? null,
    seat: text(company, "sitz", "ort"),
    address: parseAddress(find(company, "anschrift")),
    purpose: text(basics, "gegenstand"),
    capital: parseCapital(find(extra, "kapitalgesellschaft")),
    furtherContributions: text(extra, "genossenschaft", "nachschusspflicht"),
    representation: parseRepresentation(
      find(basics, "vertretung", "allgemeineVertretungsregelung"),
    ),
    participants: parseParticipants(procedure, data),
    articlesDate:
      text(basics, "satzungsdatum", "aktuellesSatzungsdatum") ??
      text(extract, "ersteSatzung", "satzungsdatumFreitext"),
    articlesChanged: text(extract, "letzteAenderung", "aenderungsdatum"),
    entries: children(extract, "eintragungstext").flatMap((entry) => {
      const content = text(entry, "text");
      return content ? [{ type: label(find(entry, "eintragungsart")), text: content }] : [];
    }),
    lastEntry: text(extract, "letzteEintragung"),
    entryCount: entryCount ? Number(entryCount) : null,
    retrieved: text(extract, "abrufdatum"),
  };
}

function findCompany(procedure: Element | null, data: Element | null): Element | null {
  const companyRole = text(data, "betroffenerRechtstraeger", "ref.rollennummer");
  if (!companyRole) return null;
  const participation = children(procedure, "beteiligung").find((item) =>
    children(item, "rolle").some((role) => text(role, "rollennummer") === companyRole),
  );
  return find(participation ?? null, "beteiligter", "auswahl_beteiligter", "organisation");
}

/** The court's plain name. The label of its code can contain more, such as its departments. */
function parseCourt(procedure: Element | null): string | null {
  const court = children(procedure, "beteiligung").find((participation) =>
    children(participation, "rolle").some(
      (role) => text(role, "rollenbezeichnung", "code") === COURT_ROLE,
    ),
  );
  return text(
    court ?? null,
    "beteiligter",
    "auswahl_beteiligter",
    "organisation",
    "bezeichnung",
    "bezeichnung.aktuell",
  );
}

function parseParticipants(procedure: Element | null, data: Element | null): Participant[] {
  const companyRole = text(data, "betroffenerRechtstraeger", "ref.rollennummer");
  const byRole = (parent: Element | null, name: string) =>
    new Map(children(parent, name).map((item) => [text(item, "ref.rollennummer"), item]));
  const rules = byRole(find(data, "basisdatenRegister", "vertretung"), "vertretungsberechtigte");
  const partners = byRole(
    find(data, "auswahl_zusatzangaben", "personengesellschaft", "zusatzKG"),
    "datenKommanditist",
  );

  return children(procedure, "beteiligung").flatMap((participation): Participant[] => {
    const numbered = children(participation, "rolle").map((role) => ({
      number: text(role, "rollennummer"),
      role: coded(find(role, "rollenbezeichnung")),
    }));
    const numbers = numbered.map(({ number }) => number);
    const roles = numbered
      .map(({ role }) => role)
      .filter((role) => role !== null)
      .map(({ code, label }) => ({ code, label: label ?? ROLE_LABELS[code] ?? null }));
    if (numbers.includes(companyRole)) return [];
    if (roles.every(({ code }) => ADMINISTRATIVE_ROLES.includes(code))) return [];

    const ofParticipant = (items: Map<string | null, Element>) =>
      numbers.map((number) => items.get(number)).find((item) => item !== undefined) ?? null;
    const rule = find(ofParticipant(rules), "besondereVertretungsregelung");
    const subject = find(participation, "beteiligter", "auswahl_beteiligter");
    const person = find(subject, "natuerlichePerson");
    const organization = find(subject, "organisation");
    const base: ParticipantBase = {
      roles,
      address: parseAddress(find(person ?? organization, "anschrift")),
      representation: parseRepresentation(rule),
      selfDealing: label(find(rule, "auswahl_befreiungVon181BGB", "befreiungVon181BGB")),
      contribution: parseMoney(find(ofParticipant(partners), "hafteinlage")),
    };

    const lastName = text(person, "vollerName", "nachname");
    if (lastName) {
      return [
        {
          kind: "person",
          firstName: text(person, "vollerName", "vorname"),
          lastName,
          birthDate: text(person, "geburt", "geburtsdatum"),
          ...base,
        },
      ];
    }
    const name = text(organization, "bezeichnung", "bezeichnung.aktuell");
    if (!name) throw new Error("A participant in the register content has an unknown format.");
    const entry = find(organization, "registereintragung");
    const authority = find(entry, "auswahl_registerbehoerde");
    return [
      {
        kind: "organization",
        name,
        seat: text(organization, "sitz", "ort"),
        register:
          label(find(authority, "inlaendischesRegistergericht", "gericht")) ??
          text(authority, "sonstigeRegisterbehoerde", "registerbehoerde") ??
          text(authority, "auslaendischeRegisterbehoerde", "name"),
        registerNumber: text(entry, "registernummer"),
        ...base,
      },
    ];
  });
}

/** The capital's place depends on the legal form, and on the software that the court uses. */
function parseCapital(details: Element | null): Money | null {
  const capital =
    find(details, "zusatzGmbH", "stammkapital") ??
    find(details, "zusatzAktiengesellschaft", "grundkapital") ??
    find(details, "kapital");
  return parseMoney(find(capital, "hoehe") ?? capital);
}

function parseMoney(element: Element | null): Money | null {
  const amount = text(element, "zahl");
  if (amount === null) return null;
  return {
    amount: Number(amount),
    currency: text(element, "auswahl_waehrung", "waehrung", "code"),
  };
}

function parseAddress(element: Element | null): Address | null {
  if (!element) return null;
  return {
    street: text(element, "strasse"),
    houseNumber: text(element, "hausnummer"),
    postalCode: text(element, "postleitzahl"),
    city: text(element, "ort"),
    country: label(find(element, "staat")),
  };
}

function parseRepresentation(rule: Element | null): string | null {
  const choice = find(rule, "auswahl_vertretungsbefugnis");
  return text(choice, "vertretungsbefugnisFreitext") ?? label(find(choice, "vertretungsbefugnis"));
}

function coded(element: Element | null): CodedValue | null {
  const code = text(element, "code");
  return code ? { code, label: label(element) } : null;
}

/** What a code means. The files say so only in a comment next to the code. */
function label(element: Element | null): string | null {
  for (const node of nodes(element)) {
    if (node.nodeType === node.COMMENT_NODE) return clean(repairEncoding(node.nodeValue ?? ""));
  }
  return null;
}

/** Follows the names of child elements, taking the first of each. */
function find(element: Element | null, ...path: string[]): Element | null {
  let current = element;
  for (const name of path) current = children(current, name)[0] ?? null;
  return current;
}

function children(element: Element | null, name: string): Element[] {
  return nodes(element).filter(
    (node): node is Element =>
      node.nodeType === node.ELEMENT_NODE && (node as Element).localName === name,
  );
}

function nodes(element: Element | null): Node[] {
  return element ? Array.from(element.childNodes) : [];
}

function text(element: Element | null, ...path: string[]): string | null {
  return clean(find(element, ...path)?.textContent ?? "");
}

function clean(value: string): string | null {
  return value.replace(/\s+/g, " ").trim() || null;
}

/** The byte of each character in Windows-1252. */
const WINDOWS_1252 = new Map(
  Array.from({ length: 256 }, (_, byte) => [
    new TextDecoder("windows-1252").decode(Uint8Array.of(byte)),
    byte,
  ]),
);

/**
 * Some courts' software reads its UTF-8 labels as Windows-1252, which turns `ä` into `Ã¤`. Reverses
 * that, and returns any other text unchanged.
 */
function repairEncoding(value: string): string {
  const bytes = Array.from(value, (character) => WINDOWS_1252.get(character));
  if (!bytes.every((byte) => byte !== undefined)) return value;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(bytes));
  } catch {
    return value;
  }
}
