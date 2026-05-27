import { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { IntentWizardShell } from '@/components/IntentWizardShell';
import { EntitySelectStep } from '@/components/EntitySelectStep';
import { BudgetTracker } from '@/components/BudgetTracker';
import { StatusBadge } from '@/components/StatusBadge';
import { useDashboardData } from '@/hooks/useDashboardData';
import { LivingAppsService, createRecordUrl } from '@/services/livingAppsService';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import type { Projekte, Mitarbeiter, Materialien } from '@/types/app';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { format } from 'date-fns';
import {
  IconBriefcase,
  IconCheck,
  IconUsers,
  IconPackage,
  IconAlertCircle,
  IconCircleCheck,
  IconArrowRight,
  IconArrowLeft,
} from '@tabler/icons-react';

const STEPS = [
  { label: 'Projekt' },
  { label: 'Aufgabe' },
  { label: 'Team & Material' },
  { label: 'Zusammenfassung' },
];

const PRIORITAET_OPTIONS = LOOKUP_OPTIONS['aufgaben']?.['prioritaet'] ?? [];

const PRIORITAET_COLORS: Record<string, string> = {
  niedrig: 'bg-blue-50 text-blue-700 border-blue-200',
  mittel: 'bg-yellow-50 text-yellow-700 border-yellow-200',
  hoch: 'bg-orange-50 text-orange-700 border-orange-200',
  dringend: 'bg-red-50 text-red-700 border-red-200',
};

function formatCurrency(val: number) {
  return val.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });
}

function formatDate(val: string | undefined) {
  if (!val) return '—';
  try { return format(new Date(val), 'dd.MM.yyyy'); } catch { return val; }
}

export default function AufgabePlanenPage() {
  const { projekte, mitarbeiter, materialien, loading, error, fetchAll } = useDashboardData();
  const [searchParams] = useSearchParams();

  // Step state — initialized from URL on mount
  const [step, setStep] = useState(() => {
    const urlStep = parseInt(searchParams.get('step') ?? '', 10);
    if (urlStep >= 1 && urlStep <= 4) return urlStep;
    return 1;
  });

  // Step 1 selection
  const [selectedProjekt, setSelectedProjekt] = useState<Projekte | null>(null);

  // Step 2 form
  const [aufgabentitel, setAufgabentitel] = useState('');
  const [aufgabeBeschreibung, setAufgabeBeschreibung] = useState('');
  const [prioritaet, setPrioritaet] = useState('');
  const [aufgabeStartdatum, setAufgabeStartdatum] = useState('');
  const [faelligkeitsdatum, setFaelligkeitsdatum] = useState('');
  const [geschaetzteStunden, setGeschaetzteStunden] = useState('');
  const [step2Error, setStep2Error] = useState('');

  // Step 3 selections
  const [selectedMitarbeiter, setSelectedMitarbeiter] = useState<Set<string>>(new Set());
  const [selectedMaterialien, setSelectedMaterialien] = useState<Set<string>>(new Set());

  // Step 4 submit
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [success, setSuccess] = useState(false);

  // Deep-link: if ?projektId= is in URL, auto-select and advance to step 2
  useEffect(() => {
    const projektId = searchParams.get('projektId');
    if (projektId && projekte.length > 0 && !selectedProjekt) {
      const found = projekte.find(p => p.record_id === projektId);
      if (found) {
        setSelectedProjekt(found);
        setStep(prev => (prev < 2 ? 2 : prev));
      }
    }
  }, [projekte, searchParams, selectedProjekt]);

  // Computed material cost
  const totalMaterialkosten = useMemo(() => {
    let total = 0;
    selectedMaterialien.forEach(id => {
      const mat = materialien.find(m => m.record_id === id);
      if (mat) total += mat.fields.preis_pro_einheit ?? 0;
    });
    return total;
  }, [selectedMaterialien, materialien]);

  // Sorted mitarbeiter: available first
  const sortedMitarbeiter = useMemo<Mitarbeiter[]>(() => {
    return [...mitarbeiter].sort((a, b) => {
      const aAvail = a.fields.verfuegbar ? 1 : 0;
      const bAvail = b.fields.verfuegbar ? 1 : 0;
      return bAvail - aAvail;
    });
  }, [mitarbeiter]);

  function handleProjektSelect(id: string) {
    const found = projekte.find(p => p.record_id === id) ?? null;
    setSelectedProjekt(found);
    setStep(2);
  }

  function handleStep2Next() {
    if (!aufgabentitel.trim()) {
      setStep2Error('Bitte gib einen Aufgabentitel ein.');
      return;
    }
    setStep2Error('');
    setStep(3);
  }

  function toggleMitarbeiter(id: string) {
    setSelectedMitarbeiter(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleMaterial(id: string) {
    setSelectedMaterialien(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleSubmit() {
    if (!selectedProjekt) return;
    setSubmitting(true);
    setSubmitError('');
    try {
      const mitarbeiterUrls = Array.from(selectedMitarbeiter).map(id =>
        createRecordUrl(APP_IDS.MITARBEITER, id)
      );
      const materialienUrls = Array.from(selectedMaterialien).map(id =>
        createRecordUrl(APP_IDS.MATERIALIEN, id)
      );
      await (LivingAppsService.createAufgabenEntry as (f: Record<string, unknown>) => Promise<unknown>)({
        aufgabentitel: aufgabentitel.trim(),
        aufgabe_beschreibung: aufgabeBeschreibung.trim() || undefined,
        prioritaet: prioritaet || undefined,
        aufgabe_status: 'offen',
        aufgabe_startdatum: aufgabeStartdatum || undefined,
        faelligkeitsdatum: faelligkeitsdatum || undefined,
        geschaetzte_stunden: geschaetzteStunden ? Number(geschaetzteStunden) : undefined,
        projekt: createRecordUrl(APP_IDS.PROJEKTE, selectedProjekt.record_id),
        // multipleapplookup fields: string[] of full record URLs
        mitarbeiter: mitarbeiterUrls.length > 0 ? mitarbeiterUrls : undefined,
        materialien: materialienUrls.length > 0 ? materialienUrls : undefined,
      });
      await fetchAll();
      setSuccess(true);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Fehler beim Erstellen der Aufgabe.');
    } finally {
      setSubmitting(false);
    }
  }

  function handleReset() {
    setSelectedProjekt(null);
    setAufgabentitel('');
    setAufgabeBeschreibung('');
    setPrioritaet('');
    setAufgabeStartdatum('');
    setFaelligkeitsdatum('');
    setGeschaetzteStunden('');
    setStep2Error('');
    setSelectedMitarbeiter(new Set());
    setSelectedMaterialien(new Set());
    setSubmitError('');
    setSuccess(false);
    setStep(1);
  }

  // Success state
  if (success) {
    return (
      <IntentWizardShell
        title="Aufgabe planen"
        subtitle="Neue Aufgabe einem Projekt zuweisen"
        steps={STEPS}
        currentStep={4}
        onStepChange={setStep}
        loading={false}
        error={null}
      >
        <div className="flex flex-col items-center justify-center py-16 gap-6">
          <div className="w-16 h-16 rounded-full bg-green-100 flex items-center justify-center">
            <IconCircleCheck size={36} className="text-green-600" stroke={1.5} />
          </div>
          <div className="text-center">
            <h2 className="text-xl font-bold text-foreground mb-1">Aufgabe erfolgreich erstellt!</h2>
            <p className="text-muted-foreground text-sm">
              "{aufgabentitel}" wurde dem Projekt "{selectedProjekt?.fields.projektname}" hinzugefügt.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-3">
            <Button onClick={handleReset} variant="outline">
              Weitere Aufgabe anlegen
            </Button>
            <Button asChild>
              <a href="#/">Zurück zum Dashboard</a>
            </Button>
          </div>
        </div>
      </IntentWizardShell>
    );
  }

  return (
    <IntentWizardShell
      title="Aufgabe planen"
      subtitle="Neue Aufgabe einem Projekt zuweisen"
      steps={STEPS}
      currentStep={step}
      onStepChange={setStep}
      loading={loading}
      error={error}
      onRetry={fetchAll}
    >
      {/* Step 1: Projekt wählen */}
      {step === 1 && (
        <div className="space-y-4">
          <div>
            <h2 className="text-lg font-semibold">Projekt auswählen</h2>
            <p className="text-sm text-muted-foreground mt-0.5">
              Wähle das Projekt, dem du eine Aufgabe zuweisen möchtest.
            </p>
          </div>
          <EntitySelectStep
            items={projekte.map(p => ({
              id: p.record_id,
              title: p.fields.projektname ?? '(Kein Name)',
              subtitle: [p.fields.status?.label, p.fields.ort].filter(Boolean).join(' · '),
              status: p.fields.status
                ? { key: p.fields.status.key, label: p.fields.status.label }
                : undefined,
              stats: [
                { label: 'Budget', value: p.fields.budget != null ? formatCurrency(p.fields.budget) : '—' },
                {
                  label: 'Zeitraum',
                  value: p.fields.startdatum || p.fields.enddatum
                    ? `${formatDate(p.fields.startdatum)} – ${formatDate(p.fields.enddatum)}`
                    : '—',
                },
              ],
              icon: <IconBriefcase size={20} className="text-primary" stroke={1.5} />,
            }))}
            onSelect={handleProjektSelect}
            searchPlaceholder="Projekt suchen..."
            emptyIcon={<IconBriefcase size={32} />}
            emptyText="Keine Projekte gefunden."
          />
        </div>
      )}

      {/* Step 2: Aufgabe definieren */}
      {step === 2 && selectedProjekt && (
        <div className="space-y-5">
          {/* Selected project context */}
          <div className="rounded-xl border bg-card p-4 flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
              <IconBriefcase size={18} className="text-primary" stroke={1.5} />
            </div>
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">Ausgewähltes Projekt</p>
              <p className="font-semibold text-sm truncate">{selectedProjekt.fields.projektname}</p>
            </div>
            {selectedProjekt.fields.status && (
              <StatusBadge
                statusKey={selectedProjekt.fields.status.key}
                label={selectedProjekt.fields.status.label}
                className="ml-auto shrink-0"
              />
            )}
          </div>

          <div>
            <h2 className="text-lg font-semibold">Aufgabe definieren</h2>
            <p className="text-sm text-muted-foreground mt-0.5">
              Gib die Details der neuen Aufgabe ein.
            </p>
          </div>

          <div className="space-y-4">
            {/* Aufgabentitel */}
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-foreground">
                Aufgabentitel <span className="text-red-500">*</span>
              </label>
              <Input
                placeholder="z. B. Wände streichen im Erdgeschoss"
                value={aufgabentitel}
                onChange={e => setAufgabentitel(e.target.value)}
              />
            </div>

            {/* Aufgabe Beschreibung */}
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-foreground">Beschreibung</label>
              <textarea
                className="w-full min-h-[80px] rounded-md border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-0 resize-y"
                placeholder="Optionale Beschreibung der Aufgabe..."
                value={aufgabeBeschreibung}
                onChange={e => setAufgabeBeschreibung(e.target.value)}
              />
            </div>

            {/* Priorität — Tile-Style */}
            <div className="space-y-2">
              <label className="text-sm font-medium text-foreground">Priorität</label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {PRIORITAET_OPTIONS.map(opt => {
                  const isSelected = prioritaet === opt.key;
                  const colorClass = PRIORITAET_COLORS[opt.key] ?? 'bg-muted text-muted-foreground border-border';
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setPrioritaet(isSelected ? '' : opt.key)}
                      className={`relative px-3 py-2.5 rounded-xl border-2 text-sm font-medium transition-all text-center ${
                        isSelected
                          ? `${colorClass} border-current ring-2 ring-offset-1 ring-current/40`
                          : 'bg-card text-muted-foreground border-border hover:border-muted-foreground/40'
                      }`}
                    >
                      {isSelected && (
                        <span className="absolute top-1 right-1">
                          <IconCheck size={12} stroke={3} />
                        </span>
                      )}
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Datum row */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-foreground">Startdatum</label>
                <Input
                  type="date"
                  value={aufgabeStartdatum}
                  onChange={e => setAufgabeStartdatum(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-foreground">Fälligkeitsdatum</label>
                <Input
                  type="date"
                  value={faelligkeitsdatum}
                  onChange={e => setFaelligkeitsdatum(e.target.value)}
                />
              </div>
            </div>

            {/* Geschätzte Stunden */}
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-foreground">Geschätzte Stunden</label>
              <Input
                type="number"
                min="0"
                step="0.5"
                placeholder="z. B. 8"
                value={geschaetzteStunden}
                onChange={e => setGeschaetzteStunden(e.target.value)}
                className="max-w-[180px]"
              />
            </div>
          </div>

          {step2Error && (
            <div className="flex items-center gap-2 text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              <IconAlertCircle size={16} />
              {step2Error}
            </div>
          )}

          <div className="flex items-center justify-between pt-2">
            <Button variant="outline" onClick={() => setStep(1)}>
              <IconArrowLeft size={16} className="mr-1.5" />
              Zurück
            </Button>
            <Button onClick={handleStep2Next}>
              Weiter
              <IconArrowRight size={16} className="ml-1.5" />
            </Button>
          </div>
        </div>
      )}

      {/* Step 3: Team & Materialien */}
      {step === 3 && selectedProjekt && (
        <div className="space-y-5">
          <div>
            <h2 className="text-lg font-semibold">Team & Materialien</h2>
            <p className="text-sm text-muted-foreground mt-0.5">
              Weise Mitarbeiter zu und wähle benötigte Materialien aus.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* LEFT: Mitarbeiter */}
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <IconUsers size={16} className="text-primary shrink-0" />
                <h3 className="text-sm font-semibold">Mitarbeiter auswählen</h3>
                {selectedMitarbeiter.size > 0 && (
                  <span className="ml-auto text-xs bg-primary text-primary-foreground rounded-full px-2 py-0.5 font-medium">
                    {selectedMitarbeiter.size} ausgewählt
                  </span>
                )}
              </div>
              <div className="space-y-2 max-h-[400px] overflow-y-auto pr-1">
                {sortedMitarbeiter.map((m: Mitarbeiter) => {
                  const isSelected = selectedMitarbeiter.has(m.record_id);
                  const isAvailable = m.fields.verfuegbar ?? false;
                  return (
                    <button
                      key={m.record_id}
                      type="button"
                      onClick={() => toggleMitarbeiter(m.record_id)}
                      className={`w-full text-left flex items-center gap-3 p-3 rounded-xl border-2 transition-all ${
                        isSelected
                          ? 'border-primary bg-primary/5 ring-1 ring-primary/20'
                          : isAvailable
                          ? 'border-border bg-card hover:border-muted-foreground/40'
                          : 'border-border bg-muted/30 opacity-60'
                      }`}
                    >
                      <div className={`w-9 h-9 rounded-full flex items-center justify-center text-sm font-bold shrink-0 ${
                        isSelected ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'
                      }`}>
                        {(m.fields.vorname?.[0] ?? '?').toUpperCase()}
                        {(m.fields.nachname?.[0] ?? '').toUpperCase()}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate">
                          {m.fields.vorname} {m.fields.nachname}
                        </p>
                        <p className="text-xs text-muted-foreground truncate">
                          {m.fields.rolle?.label ?? '—'}
                          {!isAvailable && ' · nicht verfügbar'}
                        </p>
                      </div>
                      {isSelected && (
                        <IconCheck size={16} className="text-primary shrink-0" stroke={2.5} />
                      )}
                    </button>
                  );
                })}
                {sortedMitarbeiter.length === 0 && (
                  <p className="text-sm text-muted-foreground text-center py-8">
                    Keine Mitarbeiter vorhanden.
                  </p>
                )}
              </div>
            </div>

            {/* RIGHT: Materialien */}
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <IconPackage size={16} className="text-primary shrink-0" />
                <h3 className="text-sm font-semibold">Materialien auswählen</h3>
                {selectedMaterialien.size > 0 && (
                  <span className="ml-auto text-xs bg-primary text-primary-foreground rounded-full px-2 py-0.5 font-medium">
                    {selectedMaterialien.size} ausgewählt
                  </span>
                )}
              </div>

              {/* Live total */}
              {selectedMaterialien.size > 0 && (
                <div className="flex items-center justify-between bg-primary/5 border border-primary/20 rounded-lg px-3 py-2">
                  <span className="text-sm text-muted-foreground">Materialkosten:</span>
                  <span className="text-sm font-bold text-primary">{formatCurrency(totalMaterialkosten)}</span>
                </div>
              )}

              <div className="space-y-2 max-h-[350px] overflow-y-auto pr-1">
                {materialien.map((mat: Materialien) => {
                  const isSelected = selectedMaterialien.has(mat.record_id);
                  return (
                    <button
                      key={mat.record_id}
                      type="button"
                      onClick={() => toggleMaterial(mat.record_id)}
                      className={`w-full text-left flex items-center gap-3 p-3 rounded-xl border-2 transition-all ${
                        isSelected
                          ? 'border-primary bg-primary/5 ring-1 ring-primary/20'
                          : 'border-border bg-card hover:border-muted-foreground/40'
                      }`}
                    >
                      <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        isSelected ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'
                      }`}>
                        <IconPackage size={16} stroke={1.5} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate">{mat.fields.materialname ?? '—'}</p>
                        <p className="text-xs text-muted-foreground truncate">
                          {mat.fields.kategorie?.label ?? '—'}
                          {mat.fields.preis_pro_einheit != null && (
                            <> · {formatCurrency(mat.fields.preis_pro_einheit)} / {mat.fields.einheit?.label ?? 'Stk.'}</>
                          )}
                        </p>
                      </div>
                      {isSelected && (
                        <IconCheck size={16} className="text-primary shrink-0" stroke={2.5} />
                      )}
                    </button>
                  );
                })}
                {materialien.length === 0 && (
                  <p className="text-sm text-muted-foreground text-center py-8">
                    Keine Materialien vorhanden.
                  </p>
                )}
              </div>

              {/* Budget tracker */}
              {selectedMaterialien.size > 0 && (
                <BudgetTracker
                  budget={selectedProjekt.fields.budget ?? 0}
                  booked={totalMaterialkosten}
                  label="Projektbudget"
                />
              )}
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            <Button variant="outline" onClick={() => setStep(2)}>
              <IconArrowLeft size={16} className="mr-1.5" />
              Zurück
            </Button>
            <Button onClick={() => setStep(4)}>
              Weiter zur Zusammenfassung
              <IconArrowRight size={16} className="ml-1.5" />
            </Button>
          </div>
        </div>
      )}

      {/* Step 4: Zusammenfassung */}
      {step === 4 && selectedProjekt && (
        <div className="space-y-5">
          <div>
            <h2 className="text-lg font-semibold">Zusammenfassung</h2>
            <p className="text-sm text-muted-foreground mt-0.5">
              Überprüfe alle Angaben und erstelle die Aufgabe.
            </p>
          </div>

          <div className="space-y-4">
            {/* Projekt */}
            <div className="rounded-xl border bg-card p-4 space-y-2">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Projekt</p>
              <div className="flex items-start justify-between gap-2 flex-wrap">
                <div>
                  <p className="font-semibold text-foreground">{selectedProjekt.fields.projektname}</p>
                  {(selectedProjekt.fields.startdatum || selectedProjekt.fields.enddatum) && (
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {formatDate(selectedProjekt.fields.startdatum)} – {formatDate(selectedProjekt.fields.enddatum)}
                    </p>
                  )}
                </div>
                {selectedProjekt.fields.status && (
                  <StatusBadge
                    statusKey={selectedProjekt.fields.status.key}
                    label={selectedProjekt.fields.status.label}
                  />
                )}
              </div>
              {selectedProjekt.fields.budget != null && (
                <p className="text-xs text-muted-foreground">
                  Budget: <span className="font-medium text-foreground">{formatCurrency(selectedProjekt.fields.budget)}</span>
                </p>
              )}
            </div>

            {/* Aufgabe */}
            <div className="rounded-xl border bg-card p-4 space-y-2">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Aufgabe</p>
              <div className="flex items-start justify-between gap-2 flex-wrap">
                <p className="font-semibold text-foreground">{aufgabentitel}</p>
                {prioritaet && (
                  <span className={`text-xs font-medium px-2 py-0.5 rounded-full border ${PRIORITAET_COLORS[prioritaet] ?? 'bg-muted text-muted-foreground border-border'}`}>
                    {PRIORITAET_OPTIONS.find(o => o.key === prioritaet)?.label ?? prioritaet}
                  </span>
                )}
              </div>
              {aufgabeBeschreibung && (
                <p className="text-sm text-muted-foreground">{aufgabeBeschreibung}</p>
              )}
              <div className="flex gap-4 flex-wrap text-xs text-muted-foreground">
                {aufgabeStartdatum && (
                  <span>Start: <span className="font-medium text-foreground">{formatDate(aufgabeStartdatum)}</span></span>
                )}
                {faelligkeitsdatum && (
                  <span>Fällig: <span className="font-medium text-foreground">{formatDate(faelligkeitsdatum)}</span></span>
                )}
                {geschaetzteStunden && (
                  <span>Geplant: <span className="font-medium text-foreground">{geschaetzteStunden} Std.</span></span>
                )}
              </div>
            </div>

            {/* Team */}
            <div className="rounded-xl border bg-card p-4 space-y-2">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                Team ({selectedMitarbeiter.size})
              </p>
              {selectedMitarbeiter.size === 0 ? (
                <p className="text-sm text-muted-foreground">Kein Mitarbeiter ausgewählt.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {Array.from(selectedMitarbeiter).map(id => {
                    const m = mitarbeiter.find(x => x.record_id === id);
                    if (!m) return null;
                    return (
                      <div key={id} className="flex items-center gap-1.5 bg-secondary rounded-full pl-1 pr-3 py-1">
                        <div className="w-6 h-6 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-xs font-bold">
                          {(m.fields.vorname?.[0] ?? '?').toUpperCase()}
                        </div>
                        <span className="text-xs font-medium">
                          {m.fields.vorname} {m.fields.nachname}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Materialien */}
            <div className="rounded-xl border bg-card p-4 space-y-2">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                Materialien ({selectedMaterialien.size})
              </p>
              {selectedMaterialien.size === 0 ? (
                <p className="text-sm text-muted-foreground">Keine Materialien ausgewählt.</p>
              ) : (
                <div className="space-y-1.5">
                  {Array.from(selectedMaterialien).map(id => {
                    const mat = materialien.find(x => x.record_id === id);
                    if (!mat) return null;
                    return (
                      <div key={id} className="flex items-center justify-between text-sm">
                        <span className="text-foreground truncate min-w-0 mr-3">{mat.fields.materialname}</span>
                        <span className="text-muted-foreground shrink-0">
                          {mat.fields.preis_pro_einheit != null ? formatCurrency(mat.fields.preis_pro_einheit) : '—'}
                        </span>
                      </div>
                    );
                  })}
                  <div className="border-t pt-1.5 mt-1.5 flex justify-between text-sm font-semibold">
                    <span>Gesamt Materialkosten</span>
                    <span className="text-primary">{formatCurrency(totalMaterialkosten)}</span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {submitError && (
            <div className="flex items-center gap-2 text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              <IconAlertCircle size={16} />
              {submitError}
            </div>
          )}

          <div className="flex items-center justify-between pt-2">
            <Button variant="outline" onClick={() => setStep(3)} disabled={submitting}>
              <IconArrowLeft size={16} className="mr-1.5" />
              Zurück
            </Button>
            <Button onClick={handleSubmit} disabled={submitting} className="min-w-[160px]">
              {submitting ? (
                'Wird erstellt...'
              ) : (
                <>
                  Aufgabe erstellen
                  <IconCheck size={16} className="ml-1.5" stroke={2.5} />
                </>
              )}
            </Button>
          </div>
        </div>
      )}
    </IntentWizardShell>
  );
}
