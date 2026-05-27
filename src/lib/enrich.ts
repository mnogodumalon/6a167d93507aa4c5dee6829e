import type { EnrichedAufgaben } from '@/types/enriched';
import type { Aufgaben, Materialien, Mitarbeiter, Projekte } from '@/types/app';
import { extractRecordId } from '@/services/livingAppsService';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function resolveDisplay(url: unknown, map: Map<string, any>, ...fields: string[]): string {
  if (!url) return '';
  const id = extractRecordId(url);
  if (!id) return '';
  const r = map.get(id);
  if (!r) return '';
  return fields.map(f => String(r.fields[f] ?? '')).join(' ').trim();
}

interface AufgabenMaps {
  projekteMap: Map<string, Projekte>;
  mitarbeiterMap: Map<string, Mitarbeiter>;
  materialienMap: Map<string, Materialien>;
}

export function enrichAufgaben(
  aufgaben: Aufgaben[],
  maps: AufgabenMaps
): EnrichedAufgaben[] {
  return aufgaben.map(r => ({
    ...r,
    projektName: resolveDisplay(r.fields.projekt, maps.projekteMap, 'projektname'),
    mitarbeiterName: resolveDisplay(r.fields.mitarbeiter, maps.mitarbeiterMap, 'vorname', 'nachname'),
    materialienName: resolveDisplay(r.fields.materialien, maps.materialienMap, 'materialname'),
  }));
}
