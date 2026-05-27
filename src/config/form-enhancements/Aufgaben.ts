// Auto-generated. Per-entity form-enhancements config for "Aufgaben".
// The sandbox sub-agent (Step 0) may overwrite this file with a richer config.
// Schema: see ./types.ts.

import type { FormEnhancements } from './types';

export const formEnhancements: FormEnhancements = {
  fieldOrder: [
    'aufgabentitel',
    'aufgabe_beschreibung',
    'prioritaet',
    'aufgabe_status',
    { row: ['aufgabe_startdatum', 'faelligkeitsdatum'] },
    { row: ['geschaetzte_stunden', 'tatsaechliche_stunden'], cols: '1fr 1fr' },
    'projekt',
    'mitarbeiter',
    'materialien',
    'aufgabe_notizen',
  ],
  defaults: {
    'aufgabe_startdatum': { kind: 'today' },
    'faelligkeitsdatum': { kind: 'todayOffset', days: 7 },
    'aufgabe_status': { kind: 'lookup', key: 'offen', label: 'Offen' },
    'geschaetzte_stunden': { kind: 'literal', value: 0 },
  },
  computed: {
    '_aufgaben_dauer_tage': { kind: 'dateDiff', from: 'aufgabe_startdatum', to: 'faelligkeitsdatum', unit: 'days' },
    'materialkosten_summe': (_fields, ctx) =>
      ctx.sumOver('materialien', it => Number(it.fields.preis_pro_einheit ?? 0)),
  },
};

// Build-time-populated field dependencies for MODUS-2 arrow functions in
// `computed`. The sub-agent leaves this empty; scripts/parse-formulas.mjs
// fills it after Step 0 by regex-extracting ctx.* calls from each function
// body. The dialog feeds these into classifyComputed so MODUS-2 entries get
// inline anchors instead of always landing in the aggregate section.
export const computedDeps: Record<string, string[]> = {
  'materialkosten_summe': ['materialien'],
};

// Build-time-populated applookup (ownKey → lookupKey) pairs found in MODUS-2
// arrow functions. Filled by scripts/parse-formulas.mjs from regex matches
// on `ctx.applookup('x','y')` and `ctx.applookupAny('x','y')`. The dialog
// merges this with MODUS-1 refs extracted at render time, so every numeric
// field the formula pulls from a selected lookup is surfaced as an inline
// hint next to the lookup combobox.
export const computedApplookupRefs: Record<string, {lookupKey: string}[]> = {};
