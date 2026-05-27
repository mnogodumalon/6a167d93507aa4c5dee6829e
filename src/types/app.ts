// AUTOMATICALLY GENERATED TYPES - DO NOT EDIT

export type LookupValue = { key: string; label: string };
export type GeoLocation = { lat: number; long: number; info?: string };

export type AttachmentType = 'file' | 'note' | 'url' | 'json';
export interface Attachment {
  id: string;
  type: AttachmentType;
  label: string | null;
  value: string | null;
  active: boolean;
  createdat?: string | null;
  updatedat?: string | null;
}

export interface AttachmentInput {
  type: AttachmentType;
  label?: string;
  value: string;
  active?: boolean;
}

export interface Projekte {
  record_id: string;
  createdat: string;
  updatedat: string | null;
  fields: {
    projektname?: string;
    beschreibung?: string;
    strasse?: string;
    hausnummer?: string;
    plz?: string;
    ort?: string;
    startdatum?: string; // Format: YYYY-MM-DD oder ISO String
    enddatum?: string; // Format: YYYY-MM-DD oder ISO String
    budget?: number;
    status?: LookupValue;
    notizen?: string;
  };
}

export interface Mitarbeiter {
  record_id: string;
  createdat: string;
  updatedat: string | null;
  fields: {
    vorname?: string;
    nachname?: string;
    telefon?: string;
    email?: string;
    rolle?: LookupValue;
    verfuegbar?: boolean;
    notizen_mitarbeiter?: string;
  };
}

export interface Materialien {
  record_id: string;
  createdat: string;
  updatedat: string | null;
  fields: {
    materialname?: string;
    kategorie?: LookupValue;
    einheit?: LookupValue;
    preis_pro_einheit?: number;
    lieferant?: string;
    lieferant_kontakt?: string;
    notizen_material?: string;
  };
}

export interface Aufgaben {
  record_id: string;
  createdat: string;
  updatedat: string | null;
  fields: {
    aufgabentitel?: string;
    aufgabe_beschreibung?: string;
    prioritaet?: LookupValue;
    aufgabe_status?: LookupValue;
    aufgabe_startdatum?: string; // Format: YYYY-MM-DD oder ISO String
    faelligkeitsdatum?: string; // Format: YYYY-MM-DD oder ISO String
    geschaetzte_stunden?: number;
    tatsaechliche_stunden?: number;
    projekt?: string; // applookup -> URL zu 'Projekte' Record
    mitarbeiter?: string;
    materialien?: string;
    aufgabe_notizen?: string;
  };
}

export const APP_IDS = {
  PROJEKTE: '6a167d7163e2f35f57e1bea3',
  MITARBEITER: '6a167d749921c57492375644',
  MATERIALIEN: '6a167d74934698e328eb8845',
  AUFGABEN: '6a167d75ad63f4e1e0da1585',
} as const;


export const LOOKUP_OPTIONS: Record<string, Record<string, {key: string, label: string}[]>> = {
  'projekte': {
    status: [{ key: "planung", label: "Planung" }, { key: "in_bearbeitung", label: "In Bearbeitung" }, { key: "pausiert", label: "Pausiert" }, { key: "abgeschlossen", label: "Abgeschlossen" }],
  },
  'mitarbeiter': {
    rolle: [{ key: "elektriker", label: "Elektriker" }, { key: "klempner", label: "Klempner" }, { key: "maler", label: "Maler" }, { key: "fliesenleger", label: "Fliesenleger" }, { key: "schreiner", label: "Schreiner" }, { key: "maurer", label: "Maurer" }, { key: "helfer", label: "Helfer" }, { key: "sonstiges", label: "Sonstiges" }, { key: "projektleiter", label: "Projektleiter" }],
  },
  'materialien': {
    kategorie: [{ key: "baumaterial", label: "Baumaterial" }, { key: "werkzeug", label: "Werkzeug" }, { key: "farbe_lack", label: "Farbe / Lack" }, { key: "sanitaer", label: "Sanitär" }, { key: "elektro", label: "Elektro" }, { key: "holz", label: "Holz / Holzwerkstoffe" }, { key: "sonstiges_material", label: "Sonstiges" }],
    einheit: [{ key: "stueck", label: "Stück" }, { key: "liter", label: "Liter" }, { key: "kilogramm", label: "Kilogramm" }, { key: "meter", label: "Meter" }, { key: "quadratmeter", label: "Quadratmeter" }, { key: "kubikmeter", label: "Kubikmeter" }, { key: "packung", label: "Packung" }, { key: "palette", label: "Palette" }],
  },
  'aufgaben': {
    prioritaet: [{ key: "niedrig", label: "Niedrig" }, { key: "mittel", label: "Mittel" }, { key: "hoch", label: "Hoch" }, { key: "dringend", label: "Dringend" }],
    aufgabe_status: [{ key: "offen", label: "Offen" }, { key: "in_bearbeitung_aufgabe", label: "In Bearbeitung" }, { key: "abgeschlossen_aufgabe", label: "Abgeschlossen" }, { key: "blockiert", label: "Blockiert" }],
  },
};

export const FIELD_TYPES: Record<string, Record<string, string>> = {
  'projekte': {
    'projektname': 'string/text',
    'beschreibung': 'string/textarea',
    'strasse': 'string/text',
    'hausnummer': 'string/text',
    'plz': 'string/text',
    'ort': 'string/text',
    'startdatum': 'date/date',
    'enddatum': 'date/date',
    'budget': 'number',
    'status': 'lookup/select',
    'notizen': 'string/textarea',
  },
  'mitarbeiter': {
    'vorname': 'string/text',
    'nachname': 'string/text',
    'telefon': 'string/tel',
    'email': 'string/email',
    'rolle': 'lookup/select',
    'verfuegbar': 'bool',
    'notizen_mitarbeiter': 'string/textarea',
  },
  'materialien': {
    'materialname': 'string/text',
    'kategorie': 'lookup/select',
    'einheit': 'lookup/select',
    'preis_pro_einheit': 'number',
    'lieferant': 'string/text',
    'lieferant_kontakt': 'string/tel',
    'notizen_material': 'string/textarea',
  },
  'aufgaben': {
    'aufgabentitel': 'string/text',
    'aufgabe_beschreibung': 'string/textarea',
    'prioritaet': 'lookup/radio',
    'aufgabe_status': 'lookup/select',
    'aufgabe_startdatum': 'date/date',
    'faelligkeitsdatum': 'date/date',
    'geschaetzte_stunden': 'number',
    'tatsaechliche_stunden': 'number',
    'projekt': 'applookup/select',
    'mitarbeiter': 'multipleapplookup/select',
    'materialien': 'multipleapplookup/select',
    'aufgabe_notizen': 'string/textarea',
  },
};

type StripLookup<T> = {
  [K in keyof T]: T[K] extends LookupValue | undefined ? string | LookupValue | undefined
    : T[K] extends LookupValue[] | undefined ? string[] | LookupValue[] | undefined
    : T[K];
};

// Helper Types for creating new records (lookup fields as plain strings for API)
export type CreateProjekte = StripLookup<Projekte['fields']>;
export type CreateMitarbeiter = StripLookup<Mitarbeiter['fields']>;
export type CreateMaterialien = StripLookup<Materialien['fields']>;
export type CreateAufgaben = StripLookup<Aufgaben['fields']>;