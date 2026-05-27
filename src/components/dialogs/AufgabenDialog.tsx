import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import type { Aufgaben, Projekte, Mitarbeiter, Materialien } from '@/types/app';
import { APP_IDS } from '@/types/app';
import { extractRecordId, createRecordUrl, cleanFieldsForApi, extractRecordIds, getUserProfile, LivingAppsService } from '@/services/livingAppsService';
import {
  Dialog, DialogContent, DialogHeader,
  DialogTitle, DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { ComputedContext } from '@/config/form-enhancements/types';
import { applyFieldOrder, flattenFieldOrder, applyDefaults, evalComputed, numberInputProps, clampNumberValue, classifyComputed, extractApplookupRefs, mergeApplookupRefs, resolveApplookupRef } from '@/config/form-enhancements/types';
import { formEnhancements, computedDeps, computedApplookupRefs } from '@/config/form-enhancements/Aufgaben';
import { AttachmentsSection } from '@/components/AttachmentsSection';
import { Textarea } from '@/components/ui/textarea';
import { Combobox, MultiCombobox } from '@/components/Combobox';
import { ProjekteDialog } from '@/components/dialogs/ProjekteDialog';
import { MitarbeiterDialog } from '@/components/dialogs/MitarbeiterDialog';
import { MaterialienDialog } from '@/components/dialogs/MaterialienDialog';
import { DatePicker } from '@/components/DatePicker';
import { Checkbox } from '@/components/ui/checkbox';
import { IconCamera, IconChevronDown, IconCircleCheck, IconClipboard, IconFileText, IconLoader2, IconPhotoPlus, IconSparkles, IconUpload, IconX } from '@tabler/icons-react';
import { fileToDataUri, extractFromInput, extractPhotoMeta, reverseGeocode } from '@/lib/ai';
import { lookupKey } from '@/lib/formatters';

interface AufgabenDialogProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (fields: Aufgaben['fields']) => Promise<void>;
  defaultValues?: Aufgaben['fields'];
  /** Record id when editing — enables the attachments section. Omit on create. */
  recordId?: string;
  projekteList: Projekte[];
  mitarbeiterList: Mitarbeiter[];
  materialienList: Materialien[];
  enablePhotoScan?: boolean;
  enablePhotoLocation?: boolean;
}

export function AufgabenDialog({ open, onClose, onSubmit, defaultValues, recordId, projekteList, mitarbeiterList, materialienList, enablePhotoScan = true, enablePhotoLocation = true }: AufgabenDialogProps) {
  const [fields, setFields] = useState<Partial<Aufgaben['fields']>>({});
  const [saving, setSaving] = useState(false);
  // Dirty-tracking: in edit-mode the Speichern button is disabled until the
  // user actually changes something. JSON.stringify is good enough for our
  // fields (plain values + LookupValue objects + string arrays).
  const isDirty = useMemo(() => {
    if (!defaultValues) return true;  // create-mode: always allow submit
    try {
      return JSON.stringify(fields) !== JSON.stringify(defaultValues);
    } catch {
      return true;
    }
  }, [fields, defaultValues]);
  // Inline-Create state for "Projekte" target. The dropdown's
  // "+ Neuer …" option opens a sub-dialog; on submit we POST, add the new
  // record to the local `extraProjekte` list, and select it in
  // the originating Combobox via the captured `createProjekteField`.
  const [createProjekteOpen, setCreateProjekteOpen] = useState(false);
  const [createProjekteInitial, setCreateProjekteInitial] = useState('');
  const [createProjekteField, setCreateProjekteField] = useState<string>('');
  const [extraProjekte, setExtraProjekte] = useState< Projekte[]>([]);
  const projekteListAll = useMemo(
    () => [...projekteList, ...extraProjekte],
    [projekteList, extraProjekte],
  );
  function openCreateProjekte(fieldKey: string, q: string) {
    setCreateProjekteField(fieldKey);
    setCreateProjekteInitial(q);
    setCreateProjekteOpen(true);
  }
  // Inline-Create state for "Mitarbeiter" target. The dropdown's
  // "+ Neuer …" option opens a sub-dialog; on submit we POST, add the new
  // record to the local `extraMitarbeiter` list, and select it in
  // the originating Combobox via the captured `createMitarbeiterField`.
  const [createMitarbeiterOpen, setCreateMitarbeiterOpen] = useState(false);
  const [createMitarbeiterInitial, setCreateMitarbeiterInitial] = useState('');
  const [createMitarbeiterField, setCreateMitarbeiterField] = useState<string>('');
  const [extraMitarbeiter, setExtraMitarbeiter] = useState< Mitarbeiter[]>([]);
  const mitarbeiterListAll = useMemo(
    () => [...mitarbeiterList, ...extraMitarbeiter],
    [mitarbeiterList, extraMitarbeiter],
  );
  function openCreateMitarbeiter(fieldKey: string, q: string) {
    setCreateMitarbeiterField(fieldKey);
    setCreateMitarbeiterInitial(q);
    setCreateMitarbeiterOpen(true);
  }
  // Inline-Create state for "Materialien" target. The dropdown's
  // "+ Neuer …" option opens a sub-dialog; on submit we POST, add the new
  // record to the local `extraMaterialien` list, and select it in
  // the originating Combobox via the captured `createMaterialienField`.
  const [createMaterialienOpen, setCreateMaterialienOpen] = useState(false);
  const [createMaterialienInitial, setCreateMaterialienInitial] = useState('');
  const [createMaterialienField, setCreateMaterialienField] = useState<string>('');
  const [extraMaterialien, setExtraMaterialien] = useState< Materialien[]>([]);
  const materialienListAll = useMemo(
    () => [...materialienList, ...extraMaterialien],
    [materialienList, extraMaterialien],
  );
  function openCreateMaterialien(fieldKey: string, q: string) {
    setCreateMaterialienField(fieldKey);
    setCreateMaterialienInitial(q);
    setCreateMaterialienOpen(true);
  }
  const [aiOpen, setAiOpen] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanSuccess, setScanSuccess] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const [usePersonalInfo, setUsePersonalInfo] = useState(() => {
    try { return localStorage.getItem('ai-use-personal-info') === 'true'; } catch { return false; }
  });
  const [showProfileInfo, setShowProfileInfo] = useState(false);
  const [profileData, setProfileData] = useState<Record<string, unknown> | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [aiText, setAiText] = useState('');

  // Computed-field plumbing. Pure no-op when formEnhancements.computed is {}.
  // The number renderer uses computedValues only as a fallback when the user
  // hasn't typed anything — clearing the input always restores the computation.
  // computedContext exposes applookup list props so { kind: 'applookup', ... }
  // operands can resolve to numeric fields on the target record.
  const computedContext = useMemo<ComputedContext>(() => ({
    lookupLists: {
      'projekt': projekteList,
      'mitarbeiter': mitarbeiterList,
      'materialien': materialienList,
    },
  }), [projekteList, mitarbeiterList, materialienList, ]);
  const computedValues = useMemo<Record<string, number | null>>(() => {
    let out: Record<string, number | null> = {};
    const entries = Object.entries(formEnhancements.computed);
    for (let i = 0; i < 5; i++) {
      const merged: Record<string, unknown> = { ...(fields as Record<string, unknown>) };
      for (const [k, v] of Object.entries(out)) {
        if (v === null) continue;
        const cur = merged[k];
        if (cur === undefined || cur === null || cur === '') merged[k] = v;
      }
      const next: Record<string, number | null> = {};
      let changed = false;
      for (const [key, spec] of entries) {
        const v = evalComputed(spec, merged, computedContext);
        next[key] = v;
        if (v !== out[key]) changed = true;
      }
      out = next;
      if (!changed) break;
    }
    return out;
  }, [fields, computedContext]);

  useEffect(() => {
    if (open) {
      setFields(applyDefaults((defaultValues ?? {}) as Record<string, unknown>, formEnhancements.defaults) as Partial<Aufgaben['fields']>);
      setPreview(null);
      setScanSuccess(false);
      setAiText('');
    }
  }, [open, defaultValues]);
  useEffect(() => {
    try { localStorage.setItem('ai-use-personal-info', String(usePersonalInfo)); } catch {}
  }, [usePersonalInfo]);
  async function handleShowProfileInfo() {
    if (showProfileInfo) { setShowProfileInfo(false); return; }
    setProfileLoading(true);
    try {
      const p = await getUserProfile();
      setProfileData(p);
    } catch {
      setProfileData(null);
    } finally {
      setProfileLoading(false);
      setShowProfileInfo(true);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      // Fill empty number slots from computed values; user-typed values always win.
      // CRITICAL: only backend-mapped keys may be backfilled. Virtual computeds
      // (sub-agent invents `_netto`, `_bestellung_gesamtbetrag` etc. for the
      // "Berechnungen" display) have no backend counterpart — writing them
      // triggers a 422 from the Living-Apps API ("field does not exist").
      const merged = { ...fields };
      for (const [key, val] of Object.entries(computedValues)) {
        if (val === null) continue;
        if (!backendFieldSet.has(key)) continue;
        const cur = (merged as Record<string, unknown>)[key];
        if (cur === undefined || cur === null || cur === '') {
          (merged as Record<string, unknown>)[key] = val;
        }
      }
      const clean = cleanFieldsForApi(merged, 'aufgaben');
      await onSubmit(clean as Aufgaben['fields']);
      onClose();
    } finally {
      setSaving(false);
    }
  }

  async function handleAiExtract(file?: File) {
    if (!file && !aiText.trim()) return;
    setScanning(true);
    setScanSuccess(false);
    try {
      let uri: string | undefined;
      let gps: { latitude: number; longitude: number } | null = null;
      let geoAddr = '';
      const parts: string[] = [];
      if (file) {
        const [dataUri, meta] = await Promise.all([fileToDataUri(file), extractPhotoMeta(file)]);
        uri = dataUri;
        if (file.type.startsWith('image/')) setPreview(uri);
        gps = enablePhotoLocation ? meta?.gps ?? null : null;
        if (gps) {
          geoAddr = await reverseGeocode(gps.latitude, gps.longitude);
          parts.push(`Location coordinates: ${gps.latitude}, ${gps.longitude}`);
          if (geoAddr) parts.push(`Reverse-geocoded address: ${geoAddr}`);
        }
        if (meta?.dateTime) {
          parts.push(`Date taken: ${meta.dateTime.replace(/^(\d{4}):(\d{2}):(\d{2})/, '$1-$2-$3')}`);
        }
      }
      const contextParts: string[] = [];
      if (parts.length) {
        contextParts.push(`<photo-metadata>\nThe following metadata was extracted from the photo\'s EXIF data:\n${parts.join('\n')}\n</photo-metadata>`);
      }
      contextParts.push(`<available-records field="projekt" entity="Projekte">\n${JSON.stringify(projekteList.map(r => ({ record_id: r.record_id, ...r.fields })), null, 2)}\n</available-records>`);
      contextParts.push(`<available-records field="mitarbeiter" entity="Mitarbeiter">\n${JSON.stringify(mitarbeiterList.map(r => ({ record_id: r.record_id, ...r.fields })), null, 2)}\n</available-records>`);
      contextParts.push(`<available-records field="materialien" entity="Materialien">\n${JSON.stringify(materialienList.map(r => ({ record_id: r.record_id, ...r.fields })), null, 2)}\n</available-records>`);
      if (usePersonalInfo) {
        try {
          const profile = await getUserProfile();
          contextParts.push(`<user-profile>\nThe following is the logged-in user\'s personal information. Use this to pre-fill relevant fields like name, email, address, company etc. when appropriate:\n${JSON.stringify(profile, null, 2)}\n</user-profile>`);
        } catch (err) {
          console.warn('Failed to fetch user profile:', err);
        }
      }
      const photoContext = contextParts.length ? contextParts.join('\n') : undefined;
      const schema = `{\n  "aufgabentitel": string | null, // Aufgabentitel\n  "aufgabe_beschreibung": string | null, // Beschreibung\n  "prioritaet": LookupValue | null, // Priorität (select one key: "niedrig" | "mittel" | "hoch" | "dringend") mapping: niedrig=Niedrig, mittel=Mittel, hoch=Hoch, dringend=Dringend\n  "aufgabe_status": LookupValue | null, // Status (select one key: "offen" | "in_bearbeitung_aufgabe" | "abgeschlossen_aufgabe" | "blockiert") mapping: offen=Offen, in_bearbeitung_aufgabe=In Bearbeitung, abgeschlossen_aufgabe=Abgeschlossen, blockiert=Blockiert\n  "aufgabe_startdatum": string | null, // YYYY-MM-DD\n  "faelligkeitsdatum": string | null, // YYYY-MM-DD\n  "geschaetzte_stunden": number | null, // Geschätzte Stunden\n  "tatsaechliche_stunden": number | null, // Tatsächliche Stunden\n  "projekt": string | null, // Display name from Projekte (see <available-records>)\n  "mitarbeiter": string | null, // Display name from Mitarbeiter (see <available-records>)\n  "materialien": string | null, // Display name from Materialien (see <available-records>)\n  "aufgabe_notizen": string | null, // Notizen\n}`;
      const raw = await extractFromInput<Record<string, unknown>>(schema, {
        dataUri: uri,
        userText: aiText.trim() || undefined,
        photoContext,
        intent: DIALOG_INTENT,
      });
      setFields(prev => {
        const merged = { ...prev } as Record<string, unknown>;
        function matchName(name: string, candidates: string[]): boolean {
          const n = name.toLowerCase().trim();
          return candidates.some(c => c.toLowerCase().includes(n) || n.includes(c.toLowerCase()));
        }
        const applookupKeys = new Set<string>(["projekt", "mitarbeiter", "materialien"]);
        for (const [k, v] of Object.entries(raw)) {
          if (applookupKeys.has(k)) continue;
          if (v != null) merged[k] = v;
        }
        const projektName = raw['projekt'] as string | null;
        if (projektName) {
          const projektMatch = projekteList.find(r => matchName(projektName!, [String(r.fields.projektname ?? '')]));
          if (projektMatch) merged['projekt'] = createRecordUrl(APP_IDS.PROJEKTE, projektMatch.record_id);
        }
        const mitarbeiterName = raw['mitarbeiter'] as string | null;
        if (mitarbeiterName) {
          const mitarbeiterMatch = mitarbeiterList.find(r => matchName(mitarbeiterName!, [[r.fields.vorname ?? '', r.fields.nachname ?? ''].filter(Boolean).join(' ')]));
          if (mitarbeiterMatch) merged['mitarbeiter'] = createRecordUrl(APP_IDS.MITARBEITER, mitarbeiterMatch.record_id);
        }
        const materialienName = raw['materialien'] as string | null;
        if (materialienName) {
          const materialienMatch = materialienList.find(r => matchName(materialienName!, [String(r.fields.materialname ?? '')]));
          if (materialienMatch) merged['materialien'] = createRecordUrl(APP_IDS.MATERIALIEN, materialienMatch.record_id);
        }
        return merged as Partial<Aufgaben['fields']>;
      });
      setAiText('');
      setScanSuccess(true);
      setTimeout(() => setScanSuccess(false), 3000);
    } catch (err) {
      console.error('Scan fehlgeschlagen:', err);
      alert(err instanceof Error ? err.message : String(err));
    } finally {
      setScanning(false);
    }
  }

  function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (f) handleAiExtract(f);
    e.target.value = '';
  }

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(false);
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file && (file.type.startsWith('image/') || file.type === 'application/pdf')) {
      handleAiExtract(file);
    }
  }, []);

  const DIALOG_INTENT = defaultValues ? 'Aufgaben bearbeiten' : 'Aufgaben hinzufügen';

  const fieldBlocks: Record<string, React.ReactNode> = {
    'aufgabentitel': (
      <div key="aufgabentitel" className="space-y-1.5">
        <Label htmlFor="aufgabentitel">Aufgabentitel</Label>
        <Input
          id="aufgabentitel"
          placeholder="z. B. Wände tapezieren Wohnzimmer"
          value={fields.aufgabentitel ?? ''}
          onChange={e => setFields(f => ({ ...f, aufgabentitel: e.target.value }))}
        />
      </div>
    ),
    'aufgabe_beschreibung': (
      <div key="aufgabe_beschreibung" className="space-y-1.5">
        <Label htmlFor="aufgabe_beschreibung">Beschreibung</Label>
        <Textarea
          id="aufgabe_beschreibung"
          placeholder="Scope, Anforderungen, Metriken, Besonderheiten..."
          value={fields.aufgabe_beschreibung ?? ''}
          onChange={e => setFields(f => ({ ...f, aufgabe_beschreibung: e.target.value }))}
          rows={3}
        />
      </div>
    ),
    'prioritaet': (
      <div key="prioritaet" className="space-y-1.5">
        <Label htmlFor="prioritaet">Priorität</Label>
        <div role="radiogroup" className="flex flex-wrap gap-1.5">
          <button
            type="button"
            role="radio"
            aria-checked={lookupKey(fields.prioritaet) === 'niedrig'}
            onClick={() => setFields(f => ({ ...f, prioritaet: (lookupKey(f.prioritaet) === 'niedrig' ? undefined : 'niedrig') as any }))}
            className={`inline-flex items-center rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${
              lookupKey(fields.prioritaet) === 'niedrig'
                ? 'bg-foreground text-background border-foreground'
                : 'bg-background text-foreground border-input hover:bg-accent'
            }`}
          >
            Niedrig
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={lookupKey(fields.prioritaet) === 'mittel'}
            onClick={() => setFields(f => ({ ...f, prioritaet: (lookupKey(f.prioritaet) === 'mittel' ? undefined : 'mittel') as any }))}
            className={`inline-flex items-center rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${
              lookupKey(fields.prioritaet) === 'mittel'
                ? 'bg-foreground text-background border-foreground'
                : 'bg-background text-foreground border-input hover:bg-accent'
            }`}
          >
            Mittel
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={lookupKey(fields.prioritaet) === 'hoch'}
            onClick={() => setFields(f => ({ ...f, prioritaet: (lookupKey(f.prioritaet) === 'hoch' ? undefined : 'hoch') as any }))}
            className={`inline-flex items-center rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${
              lookupKey(fields.prioritaet) === 'hoch'
                ? 'bg-foreground text-background border-foreground'
                : 'bg-background text-foreground border-input hover:bg-accent'
            }`}
          >
            Hoch
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={lookupKey(fields.prioritaet) === 'dringend'}
            onClick={() => setFields(f => ({ ...f, prioritaet: (lookupKey(f.prioritaet) === 'dringend' ? undefined : 'dringend') as any }))}
            className={`inline-flex items-center rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${
              lookupKey(fields.prioritaet) === 'dringend'
                ? 'bg-foreground text-background border-foreground'
                : 'bg-background text-foreground border-input hover:bg-accent'
            }`}
          >
            Dringend
          </button>
        </div>
      </div>
    ),
    'aufgabe_status': (
      <div key="aufgabe_status" className="space-y-1.5">
        <Label htmlFor="aufgabe_status">Status</Label>
        <div role="radiogroup" className="flex flex-wrap gap-1.5">
          <button
            type="button"
            role="radio"
            aria-checked={lookupKey(fields.aufgabe_status) === 'offen'}
            onClick={() => setFields(f => ({ ...f, aufgabe_status: (lookupKey(f.aufgabe_status) === 'offen' ? undefined : 'offen') as any }))}
            className={`inline-flex items-center rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${
              lookupKey(fields.aufgabe_status) === 'offen'
                ? 'bg-foreground text-background border-foreground'
                : 'bg-background text-foreground border-input hover:bg-accent'
            }`}
          >
            Offen
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={lookupKey(fields.aufgabe_status) === 'in_bearbeitung_aufgabe'}
            onClick={() => setFields(f => ({ ...f, aufgabe_status: (lookupKey(f.aufgabe_status) === 'in_bearbeitung_aufgabe' ? undefined : 'in_bearbeitung_aufgabe') as any }))}
            className={`inline-flex items-center rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${
              lookupKey(fields.aufgabe_status) === 'in_bearbeitung_aufgabe'
                ? 'bg-foreground text-background border-foreground'
                : 'bg-background text-foreground border-input hover:bg-accent'
            }`}
          >
            In Bearbeitung
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={lookupKey(fields.aufgabe_status) === 'abgeschlossen_aufgabe'}
            onClick={() => setFields(f => ({ ...f, aufgabe_status: (lookupKey(f.aufgabe_status) === 'abgeschlossen_aufgabe' ? undefined : 'abgeschlossen_aufgabe') as any }))}
            className={`inline-flex items-center rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${
              lookupKey(fields.aufgabe_status) === 'abgeschlossen_aufgabe'
                ? 'bg-foreground text-background border-foreground'
                : 'bg-background text-foreground border-input hover:bg-accent'
            }`}
          >
            Abgeschlossen
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={lookupKey(fields.aufgabe_status) === 'blockiert'}
            onClick={() => setFields(f => ({ ...f, aufgabe_status: (lookupKey(f.aufgabe_status) === 'blockiert' ? undefined : 'blockiert') as any }))}
            className={`inline-flex items-center rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${
              lookupKey(fields.aufgabe_status) === 'blockiert'
                ? 'bg-foreground text-background border-foreground'
                : 'bg-background text-foreground border-input hover:bg-accent'
            }`}
          >
            Blockiert
          </button>
        </div>
      </div>
    ),
    'aufgabe_startdatum': (
      <div key="aufgabe_startdatum" className="space-y-1.5">
        <Label htmlFor="aufgabe_startdatum">Startdatum</Label>
        <DatePicker
          id="aufgabe_startdatum"
          placeholder="Wann startet die Aufgabe?"
          mode="date"
          value={fields.aufgabe_startdatum ?? null}
          onChange={v => setFields(f => ({ ...f, aufgabe_startdatum: v ?? undefined }))}
        />
      </div>
    ),
    'faelligkeitsdatum': (
      <div key="faelligkeitsdatum" className="space-y-1.5">
        <Label htmlFor="faelligkeitsdatum">Fälligkeitsdatum</Label>
        <DatePicker
          id="faelligkeitsdatum"
          placeholder="Bis wann muss es fertig sein?"
          mode="date"
          value={fields.faelligkeitsdatum ?? null}
          onChange={v => setFields(f => ({ ...f, faelligkeitsdatum: v ?? undefined }))}
        />
      </div>
    ),
    'geschaetzte_stunden': (
      <div key="geschaetzte_stunden" className="space-y-1.5">
        <Label htmlFor="geschaetzte_stunden">Geschätzte Stunden</Label>
        <Input
          id="geschaetzte_stunden"
          type="number"
          step="any"
          {...numberInputProps(formEnhancements, 'geschaetzte_stunden')}
          placeholder="z. B. 8"
          value={fields.geschaetzte_stunden !== undefined ? fields.geschaetzte_stunden : (computedValues['geschaetzte_stunden'] ?? '')}
          onChange={e => setFields(f => ({ ...f, geschaetzte_stunden: clampNumberValue(formEnhancements, 'geschaetzte_stunden', e.target.value) }))}
        />
      </div>
    ),
    'tatsaechliche_stunden': (
      <div key="tatsaechliche_stunden" className="space-y-1.5">
        <Label htmlFor="tatsaechliche_stunden">Tatsächliche Stunden</Label>
        <Input
          id="tatsaechliche_stunden"
          type="number"
          step="any"
          {...numberInputProps(formEnhancements, 'tatsaechliche_stunden')}
          placeholder="z. B. 7,5"
          value={fields.tatsaechliche_stunden !== undefined ? fields.tatsaechliche_stunden : (computedValues['tatsaechliche_stunden'] ?? '')}
          onChange={e => setFields(f => ({ ...f, tatsaechliche_stunden: clampNumberValue(formEnhancements, 'tatsaechliche_stunden', e.target.value) }))}
        />
      </div>
    ),
    'projekt': (
      <div key="projekt" className="space-y-1.5">
        <Label htmlFor="projekt">Projekt</Label>
        <Combobox
          id="projekt"
          placeholder="Welches Projekt?"
          items={projekteListAll.map(r => ({
            id: r.record_id,
            label: String(r.fields.projektname ?? r.record_id),
          }))}
          value={extractRecordId(fields.projekt)}
          onChange={id => setFields(f => ({ ...f, projekt: id ? createRecordUrl(APP_IDS.PROJEKTE, id) : undefined }))}
          searchPlaceholder="Suchen…"
          emptyText="Kein Treffer"
          onCreateNew={(q) => openCreateProjekte("projekt", q)}
          createLabel="Neu in Projekte"
        />
      </div>
    ),
    'mitarbeiter': (
      <div key="mitarbeiter" className="space-y-1.5">
        <Label htmlFor="mitarbeiter">Mitarbeiter</Label>
        <MultiCombobox
          id="mitarbeiter"
          placeholder="Welche Mitarbeiter?"
          items={mitarbeiterListAll.map(r => ({
            id: r.record_id,
            label: String(r.fields.vorname ?? r.record_id),
          }))}
          values={extractRecordIds(fields.mitarbeiter)}
          onChange={ids => setFields(f => ({ ...f, mitarbeiter: ids.length ? ids.map(id => createRecordUrl(APP_IDS.MITARBEITER, id)) as any : undefined }))}
          searchPlaceholder="Suchen…"
          emptyText="Kein Treffer"
          onCreateNew={(q) => openCreateMitarbeiter("mitarbeiter", q)}
          createLabel="Neu in Mitarbeiter"
        />
      </div>
    ),
    'materialien': (
      <div key="materialien" className="space-y-1.5">
        <Label htmlFor="materialien">Materialien</Label>
        <MultiCombobox
          id="materialien"
          placeholder="Welche Materialien?"
          items={materialienListAll.map(r => ({
            id: r.record_id,
            label: String(r.fields.materialname ?? r.record_id),
          }))}
          values={extractRecordIds(fields.materialien)}
          onChange={ids => setFields(f => ({ ...f, materialien: ids.length ? ids.map(id => createRecordUrl(APP_IDS.MATERIALIEN, id)) as any : undefined }))}
          searchPlaceholder="Suchen…"
          emptyText="Kein Treffer"
          onCreateNew={(q) => openCreateMaterialien("materialien", q)}
          createLabel="Neu in Materialien"
        />
      </div>
    ),
    'aufgabe_notizen': (
      <div key="aufgabe_notizen" className="space-y-1.5">
        <Label htmlFor="aufgabe_notizen">Notizen</Label>
        <Textarea
          id="aufgabe_notizen"
          placeholder="Besonderheiten, Abhängigkeiten, Blockers..."
          value={fields.aufgabe_notizen ?? ''}
          onChange={e => setFields(f => ({ ...f, aufgabe_notizen: e.target.value }))}
          rows={3}
        />
      </div>
    ),
  };
  const orderedFields = applyFieldOrder(Object.keys(fieldBlocks), formEnhancements.fieldOrder);
  const orderedFieldsKey = orderedFields.map((it) => typeof it === 'string' ? it : it.row.join('+')).join(',');

  // Render-Modell für Computed-Felder:
  //
  //   • BACKEND-FELDER mit computed-Eintrag (z.B. gesamtpreis bei einer
  //     Katzenpension) bleiben als normales Eingabe-Feld stehen. Der Number-
  //     Input nutzt den computed-Wert als Vorschlag, der User kann jederzeit
  //     überschreiben (clearing → restore computed).
  //   • VIRTUELLE computed-Keys (Eintrag in formEnhancements.computed, ABER
  //     kein passendes Backend-Feld in orderedFields) erscheinen NICHT als
  //     Input, sondern unten als kompakte 'Berechnungen'-Übersicht oder als
  //     Inline-Hint unter dem letzten beitragenden Input.
  const FIELD_LABELS: Record<string, string> = {"aufgabentitel": "Aufgabentitel", "aufgabe_beschreibung": "Beschreibung", "prioritaet": "Priorität", "aufgabe_status": "Status", "aufgabe_startdatum": "Startdatum", "faelligkeitsdatum": "Fälligkeitsdatum", "geschaetzte_stunden": "Geschätzte Stunden", "tatsaechliche_stunden": "Tatsächliche Stunden", "projekt": "Projekt", "mitarbeiter": "Mitarbeiter", "materialien": "Materialien", "aufgabe_notizen": "Notizen"};
  const CURRENCY_KEYS = new Set<string>([]);
  // Applookup-Referenz-Labels: pro applookup-Feld in dieser Form (ownKey)
  // eine Map { lookupKey: label } für ALLE Felder des Target-Schemas. Wird
  // beim Render-Walk gefiltert auf die in der computed-Formel tatsächlich
  // referenzierten lookupKeys (siehe applookupRefs unten).
  const APPLOOKUP_LABELS: Record<string, Record<string, string>> = {"projekt": {"projektname": "Projektname", "beschreibung": "Beschreibung", "strasse": "Straße", "hausnummer": "Hausnummer", "plz": "Postleitzahl", "ort": "Ort", "startdatum": "Startdatum", "enddatum": "Geplantes Enddatum", "budget": "Budget (€)", "status": "Projektstatus", "notizen": "Notizen"}, "mitarbeiter": {"vorname": "Vorname", "nachname": "Nachname", "telefon": "Telefonnummer", "email": "E-Mail-Adresse", "rolle": "Rolle / Funktion", "verfuegbar": "Derzeit verfügbar", "notizen_mitarbeiter": "Notizen"}, "materialien": {"materialname": "Materialname", "kategorie": "Kategorie", "einheit": "Einheit", "preis_pro_einheit": "Preis pro Einheit (€)", "lieferant": "Lieferant", "lieferant_kontakt": "Kontakt Lieferant", "notizen_material": "Notizen"}};
  const inputFields = useMemo(() => flattenFieldOrder(orderedFields), [orderedFieldsKey]);
  const backendFieldSet = useMemo(() => new Set(inputFields), [inputFields.join(',')]);
  const virtualComputed = useMemo(
    () => Object.fromEntries(
      Object.entries(formEnhancements.computed).filter(([k]) => !backendFieldSet.has(k)),
    ),
    [backendFieldSet],
  );
  const virtualFormEnhancements = useMemo(
    () => ({ ...formEnhancements, computed: virtualComputed }),
    [virtualComputed],
  );
  const computedLayout = useMemo(
    () => classifyComputed(virtualFormEnhancements, inputFields, computedDeps),
    [virtualFormEnhancements, inputFields.join(',')],
  );
  // Applookup-Referenzen: pro ownKey (Lookup-Feld im Form) die Liste der
  // lookupKeys, die in irgendeiner computed-Formel referenziert werden.
  // MODUS-1: aus dem Spec-Tree extrahiert. MODUS-2: aus dem Build-Time-
  // Export computedApplookupRefs (parse-formulas hat Regex-Pairs gesammelt).
  // Pro (ownKey, lookupKey)-Paar nur einmal; pro ownKey können aber mehrere
  // lookupKeys gleichzeitig auftauchen (z.B. einzelpreis UND karten10_preis
  // beim Yoga-Kurs), und alle werden separat als Inline-Hint gerendert.
  const applookupRefs = useMemo(
    () => mergeApplookupRefs(
      extractApplookupRefs(formEnhancements.computed),
      computedApplookupRefs,
    ),
    [],
  );
  function summaryLabel(k: string): string {
    if (FIELD_LABELS[k]) return FIELD_LABELS[k];
    // Leading underscore(s) als Virtual-Marker abstreifen; Unterstriche zu
    // Leerzeichen, jedes Wort kapitalisieren. Umlaute kommen vom Sub-Agent
    // direkt im Key (z. B. `_buchung_dauer_nächte`) — JS/TS/Vite unterstützen
    // Unicode-Identifier nativ, daher keine ASCII-Transliteration nötig.
    return k.replace(/^_+/, '')
      .split('_')
      .map(w => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');
  }
  function formatSummaryValue(k: string, v: unknown): string {
    if (v === undefined || v === null || v === '' || (typeof v === 'number' && !Number.isFinite(v))) return '—';
    const n = typeof v === 'number' ? v : Number(v);
    if (!Number.isFinite(n)) return String(v);
    // Backend-Feld mit €-Label ODER virtueller Computed-Key, dessen Name nach Geld aussieht.
    const looksLikeCurrency = CURRENCY_KEYS.has(k) || /(?:kosten|preis|betrag|gesamt|netto|brutto|summe|mwst|rabatt|anzahlung|umsatz|saldo)/i.test(k);
    if (looksLikeCurrency) {
      return n.toLocaleString('de-DE', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }
    return n.toLocaleString('de-DE', { maximumFractionDigits: 2 });
  }

  return (
    <>
    <Dialog open={open} onOpenChange={v => !v && onClose()}>
      <DialogContent className="max-w-lg max-h-[92vh] flex flex-col overflow-hidden p-0 gap-0">
        <DialogHeader className="px-6 pt-5 pb-3 border-b flex flex-row items-center gap-3 space-y-0">
          <DialogTitle className="flex-1 truncate text-left">{DIALOG_INTENT}</DialogTitle>
          {enablePhotoScan && (
            <button
              type="button"
              onClick={() => setAiOpen(o => !o)}
              aria-expanded={aiOpen}
              aria-controls="ai-fill-panel"
              className={`shrink-0 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-all mr-7 shadow-sm ${
                aiOpen
                  ? 'bg-primary text-primary-foreground ring-2 ring-primary/30'
                  : 'bg-primary/10 text-primary border border-primary/30 hover:bg-primary/15 hover:border-primary/50'
              }`}
            >
              <IconSparkles className={`h-3.5 w-3.5 ${aiOpen ? '' : 'text-primary'}`} />
              <span className="hidden sm:inline">KI-Ausfüllen</span>
              <IconChevronDown className={`h-3 w-3 transition-transform ${aiOpen ? 'rotate-180' : ''}`} />
            </button>
          )}
        </DialogHeader>
        {enablePhotoScan && aiOpen && (
          <div id="ai-fill-panel" className="border-b bg-muted/20 px-6 py-4 space-y-3">
            <p className="text-xs text-muted-foreground">Versteht Fotos, Dokumente und Text und füllt alles für dich aus</p>
            <div className="flex items-start gap-2 pl-0.5">
              <Checkbox
                id="ai-use-personal-info"
                checked={usePersonalInfo}
                onCheckedChange={(v) => setUsePersonalInfo(!!v)}
                className="mt-0.5"
              />
              <span className="text-xs text-muted-foreground leading-snug">
                <Label htmlFor="ai-use-personal-info" className="text-xs font-normal text-muted-foreground cursor-pointer inline">
                  KI-Assistent darf zusätzlich Informationen zu meiner Person verwenden
                </Label>
                {' '}
                <button type="button" onClick={handleShowProfileInfo} className="text-xs text-primary hover:underline whitespace-nowrap">
                  {profileLoading ? 'Lade...' : '(mehr Infos)'}
                </button>
              </span>
            </div>
            {showProfileInfo && (
              <div className="rounded-md border bg-muted/50 p-2 text-xs max-h-40 overflow-y-auto">
                <p className="font-medium mb-1">Folgende Infos über dich können von der KI genutzt werden:</p>
                {profileData ? Object.values(profileData).map((v, i) => (
                  <span key={i}>{i > 0 && ", "}{typeof v === "object" ? JSON.stringify(v) : String(v)}</span>
                )) : (
                  <span className="text-muted-foreground">Profil konnte nicht geladen werden</span>
                )}
              </div>
            )}

            <input ref={fileInputRef} type="file" accept="image/*,application/pdf" className="hidden" onChange={handleFileSelect} />
            <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleFileSelect} />

            <div
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              onClick={() => !scanning && fileInputRef.current?.click()}
              className={`
                relative rounded-xl border-2 border-dashed transition-all duration-200 cursor-pointer
                ${scanning
                  ? 'border-primary/40 bg-primary/5'
                  : scanSuccess
                    ? 'border-green-500/40 bg-green-50/50 dark:bg-green-950/20'
                    : dragOver
                      ? 'border-primary bg-primary/10 scale-[1.01]'
                      : 'border-muted-foreground/25 hover:border-primary/50 hover:bg-muted/50'
                }
              `}
            >
              {scanning ? (
                <div className="flex flex-col items-center justify-center py-8 gap-3">
                  <div className="h-14 w-14 rounded-full bg-primary/10 flex items-center justify-center">
                    <IconLoader2 className="h-7 w-7 text-primary animate-spin" />
                  </div>
                  <div className="text-center">
                    <p className="text-sm font-medium">KI analysiert...</p>
                    <p className="text-xs text-muted-foreground mt-0.5">Felder werden automatisch ausgefüllt</p>
                  </div>
                </div>
              ) : scanSuccess ? (
                <div className="flex flex-col items-center justify-center py-8 gap-3">
                  <div className="h-14 w-14 rounded-full bg-green-100 dark:bg-green-900/30 flex items-center justify-center">
                    <IconCircleCheck className="h-7 w-7 text-green-600 dark:text-green-400" />
                  </div>
                  <div className="text-center">
                    <p className="text-sm font-medium text-green-700 dark:text-green-400">Felder ausgefüllt!</p>
                    <p className="text-xs text-muted-foreground mt-0.5">Prüfe die Werte und passe sie ggf. an</p>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-8 gap-3">
                  <div className="h-14 w-14 rounded-full bg-primary/8 flex items-center justify-center">
                    <IconPhotoPlus className="h-7 w-7 text-primary/70" />
                  </div>
                  <div className="text-center">
                    <p className="text-sm font-medium">Foto oder Dokument hierher ziehen oder auswählen</p>
                  </div>
                </div>
              )}

              {preview && !scanning && (
                <div className="absolute top-2 right-2">
                  <div className="relative group">
                    <img src={preview} alt="" className="h-10 w-10 rounded-md object-cover border shadow-sm" />
                    <button
                      type="button"
                      onClick={e => { e.stopPropagation(); setPreview(null); }}
                      className="absolute -top-1.5 -right-1.5 h-4 w-4 rounded-full bg-muted-foreground/80 text-white flex items-center justify-center"
                    >
                      <IconX className="h-2.5 w-2.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2">
              <Button type="button" variant="outline" size="sm" className="h-10 text-xs" disabled={scanning}
                onClick={e => { e.stopPropagation(); cameraInputRef.current?.click(); }}>
                <IconCamera className="h-3.5 w-3.5 mr-1" />Kamera
              </Button>
              <Button type="button" variant="outline" size="sm" className="h-10 text-xs" disabled={scanning}
                onClick={e => { e.stopPropagation(); fileInputRef.current?.click(); }}>
                <IconUpload className="h-3.5 w-3.5 mr-1" />Foto wählen
              </Button>
              <Button type="button" variant="outline" size="sm" className="h-10 text-xs" disabled={scanning}
                onClick={e => {
                  e.stopPropagation();
                  if (fileInputRef.current) {
                    fileInputRef.current.accept = 'application/pdf,.pdf';
                    fileInputRef.current.click();
                    setTimeout(() => { if (fileInputRef.current) fileInputRef.current.accept = 'image/*,application/pdf'; }, 100);
                  }
                }}>
                <IconFileText className="h-3.5 w-3.5 mr-1" />Dokument
              </Button>
            </div>

            <div className="relative">
              <Textarea
                placeholder="Text eingeben oder einfügen, z.B. Notizen, E-Mails, Beschreibungen..."
                value={aiText}
                onChange={e => {
                  setAiText(e.target.value);
                  const el = e.target;
                  el.style.height = 'auto';
                  el.style.height = Math.min(Math.max(el.scrollHeight, 56), 96) + 'px';
                }}
                onKeyDown={e => {
                  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && aiText.trim() && !scanning) {
                    e.preventDefault();
                    handleAiExtract();
                  }
                }}
                disabled={scanning}
                rows={2}
                className="pr-12 resize-none text-sm overflow-y-auto"
              />
              <button
                type="button"
                className="absolute right-2 top-2 h-8 w-8 inline-flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                disabled={scanning}
                onClick={async () => {
                  try {
                    const text = await navigator.clipboard.readText();
                    if (text) setAiText(prev => prev ? prev + '\n' + text : text);
                  } catch {}
                }}
                title="Paste"
              >
                <IconClipboard className="h-4 w-4" />
              </button>
            </div>
            {aiText.trim() && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full h-9 text-xs"
                disabled={scanning}
                onClick={() => handleAiExtract()}
              >
                <IconSparkles className="h-3.5 w-3.5 mr-1.5" />Analysieren
              </Button>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col min-h-0 min-w-0">
          <div className="flex-1 overflow-y-auto overflow-x-hidden px-6 py-4 space-y-4 min-w-0">
            {(() => {
              const renderField = (k: string) => {
                const inlineHints = computedLayout.anchors[k] ?? [];
                const refs = applookupRefs[k] ?? [];
                return (
                  <div key={k} className="space-y-1.5 min-w-0">
                    {fieldBlocks[k]}
                    {refs.map(({ lookupKey }) => {
                      // Show the live numeric value the formula will pull from
                      // the selected lookup target (e.g. "Monatspreis: 34,90 €"
                      // under the Tarif combobox). Hidden while no lookup is
                      // selected or the target field is non-numeric.
                      const v = resolveApplookupRef(k, lookupKey, fields as Record<string, unknown>, computedContext);
                      if (v === null) return null;
                      const lbl = APPLOOKUP_LABELS[k]?.[lookupKey] ?? lookupKey;
                      const text = formatSummaryValue(lookupKey, v);
                      return (
                        <div key={`alh-${k}-${lookupKey}`} className="flex items-center gap-1.5 pl-3 text-xs text-muted-foreground">
                          <span className="text-primary/70">→</span>
                          <span>{lbl}</span>
                          <span className="ml-auto font-medium tabular-nums text-foreground">{text}</span>
                        </div>
                      );
                    })}
                    {inlineHints.map((cKey) => {
                      const v = computedValues[cKey];
                      const text = formatSummaryValue(cKey, v);
                      if (text === '—') return null;
                      return (
                        <div key={cKey} className="flex items-center gap-1.5 pl-3 text-xs text-muted-foreground">
                          <span className="text-primary/70">→</span>
                          <span>{summaryLabel(cKey)}</span>
                          <span className="ml-auto font-medium tabular-nums text-foreground">{text}</span>
                        </div>
                      );
                    })}
                  </div>
                );
              };
              return orderedFields.map((item, idx) => {
                if (typeof item === 'string') return renderField(item);
                const cols = item.cols ?? `repeat(${item.row.length}, minmax(0, 1fr))`;
                return (
                  <div key={`row-${idx}`} className="grid gap-3" style={{ gridTemplateColumns: cols }}>
                    {item.row.map(renderField)}
                  </div>
                );
              });
            })()}
            {(computedLayout.aggregates.length > 0 || computedLayout.finalTotal) && (
              <div className="mt-6 pt-4 border-t border-border space-y-1.5">
                {computedLayout.aggregates.length > 0 && (
                  <dl className="space-y-1.5 pb-2">
                    {computedLayout.aggregates.map((k) => {
                      const userVal = (fields as Record<string, unknown>)[k];
                      const computed = computedValues[k];
                      const v = userVal !== undefined && userVal !== null && userVal !== '' ? userVal : computed;
                      return (
                        <div key={k} className="flex justify-between items-baseline gap-3">
                          <dt className="text-sm text-muted-foreground truncate">{summaryLabel(k)}</dt>
                          <dd className="text-sm font-medium tabular-nums whitespace-nowrap">{formatSummaryValue(k, v)}</dd>
                        </div>
                      );
                    })}
                  </dl>
                )}
                {computedLayout.finalTotal && (() => {
                  const k = computedLayout.finalTotal;
                  const userVal = (fields as Record<string, unknown>)[k];
                  const computed = computedValues[k];
                  const v = userVal !== undefined && userVal !== null && userVal !== '' ? userVal : computed;
                  // Innere Border nur wenn aggregates existieren — sonst hätten wir
                  // zwei direkt aufeinanderfolgende Striche (Outer + Inner) mit nur
                  // einer Aggregat-Zeile dazwischen → zu viel visuelles Rauschen.
                  const sep = computedLayout.aggregates.length > 0 ? 'pt-3 border-t border-border' : 'pt-1';
                  return (
                    <div className={`flex justify-between items-baseline gap-3 ${sep}`}>
                      <span className="text-base font-semibold text-foreground">{summaryLabel(k)}</span>
                      <span className="text-lg font-bold tabular-nums whitespace-nowrap text-foreground">{formatSummaryValue(k, v)}</span>
                    </div>
                  );
                })()}
              </div>
            )}
            {recordId && (
              <div className="pt-2 border-t border-border">
                <AttachmentsSection appId={APP_IDS.AUFGABEN} recordId={recordId} />
              </div>
            )}
          </div>
          <DialogFooter className="sticky bottom-0 border-t bg-background/95 backdrop-blur px-6 py-3 gap-2">
            <Button type="button" variant="outline" onClick={onClose}>Abbrechen</Button>
            <Button
              type="submit"
              disabled={saving || !isDirty}
            >
              {saving ? 'Speichern...' : defaultValues ? 'Speichern' : 'Erstellen'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
    {createProjekteOpen && (
      <ProjekteDialog
        open={createProjekteOpen}
        onClose={() => setCreateProjekteOpen(false)}
        onSubmit={async (newFields) => {
          const result = await LivingAppsService.createProjekteEntry(newFields as any) as { id?: string };
          if (result?.id) {
            const newRec = { record_id: result.id, fields: newFields } as unknown as Projekte;
            setExtraProjekte(prev => [...prev, newRec]);
            const url = createRecordUrl(APP_IDS.PROJEKTE, result.id);
            setFields(prev => ({ ...prev, [createProjekteField]: url } as any));
          }
          setCreateProjekteOpen(false);
        }}
        defaultValues={createProjekteInitial
          ? ({ projektname: createProjekteInitial } as any)
          : undefined}
      />
    )}
    {createMitarbeiterOpen && (
      <MitarbeiterDialog
        open={createMitarbeiterOpen}
        onClose={() => setCreateMitarbeiterOpen(false)}
        onSubmit={async (newFields) => {
          const result = await LivingAppsService.createMitarbeiterEntry(newFields as any) as { id?: string };
          if (result?.id) {
            const newRec = { record_id: result.id, fields: newFields } as unknown as Mitarbeiter;
            setExtraMitarbeiter(prev => [...prev, newRec]);
            const url = createRecordUrl(APP_IDS.MITARBEITER, result.id);
            setFields(prev => ({ ...prev, [createMitarbeiterField]: url } as any));
          }
          setCreateMitarbeiterOpen(false);
        }}
        defaultValues={createMitarbeiterInitial
          ? ({ vorname: createMitarbeiterInitial } as any)
          : undefined}
      />
    )}
    {createMaterialienOpen && (
      <MaterialienDialog
        open={createMaterialienOpen}
        onClose={() => setCreateMaterialienOpen(false)}
        onSubmit={async (newFields) => {
          const result = await LivingAppsService.createMaterialienEntry(newFields as any) as { id?: string };
          if (result?.id) {
            const newRec = { record_id: result.id, fields: newFields } as unknown as Materialien;
            setExtraMaterialien(prev => [...prev, newRec]);
            const url = createRecordUrl(APP_IDS.MATERIALIEN, result.id);
            setFields(prev => ({ ...prev, [createMaterialienField]: url } as any));
          }
          setCreateMaterialienOpen(false);
        }}
        defaultValues={createMaterialienInitial
          ? ({ materialname: createMaterialienInitial } as any)
          : undefined}
      />
    )}
    </>
  );
}