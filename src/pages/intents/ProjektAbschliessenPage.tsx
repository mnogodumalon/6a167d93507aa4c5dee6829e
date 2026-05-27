import { useState, useEffect, useMemo, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useDashboardData } from '@/hooks/useDashboardData';
import { LivingAppsService, extractRecordId } from '@/services/livingAppsService';
import type { Projekte, Aufgaben } from '@/types/app';
import { IntentWizardShell } from '@/components/IntentWizardShell';
import { EntitySelectStep } from '@/components/EntitySelectStep';
import { BudgetTracker } from '@/components/BudgetTracker';
import { StatusBadge } from '@/components/StatusBadge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  IconBriefcase,
  IconAlertTriangle,
  IconCheck,
  IconClockHour4,
  IconCalendar,
  IconArrowRight,
  IconArrowLeft,
  IconDeviceFloppy,
  IconCircleCheck,
} from '@tabler/icons-react';

const WIZARD_STEPS = [
  { label: 'Projekt wählen' },
  { label: 'Aufgaben prüfen' },
  { label: 'Ist-Stunden' },
  { label: 'Abschließen' },
];

function formatDate(dateStr: string | undefined): string {
  if (!dateStr) return '–';
  try {
    const d = new Date(dateStr);
    return d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
  } catch {
    return dateStr;
  }
}

function formatCurrency(value: number | undefined): string {
  if (value == null) return '–';
  return value.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });
}

const DONE_STATUS_KEYS = new Set(['abgeschlossen_aufgabe']);

function isDone(aufgabe: Aufgaben): boolean {
  return DONE_STATUS_KEYS.has(aufgabe.fields.aufgabe_status?.key ?? '');
}

interface HourEntry {
  record_id: string;
  aufgabentitel: string;
  geschaetzte_stunden: number;
  tatsaechliche_stunden: number;
  original_tatsaechliche: number;
}

export default function ProjektAbschliessenPage() {
  const { projekte, aufgaben, loading, error, fetchAll } = useDashboardData();
  const [searchParams] = useSearchParams();

  // Wizard state
  const [step, setStep] = useState<number>(1);
  const [selectedProjekt, setSelectedProjekt] = useState<Projekte | null>(null);

  // Step 3: hour entries
  const [hourEntries, setHourEntries] = useState<HourEntry[]>([]);

  // Step 4: notes + saving
  const [notizen, setNotizen] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [erfolg, setErfolg] = useState(false);

  // Deep-link: read projektId and step from URL on mount
  useEffect(() => {
    const projektId = searchParams.get('projektId');
    const urlStep = parseInt(searchParams.get('step') ?? '', 10);

    if (projektId && projekte.length > 0) {
      const found = projekte.find(p => p.record_id === projektId);
      if (found) {
        setSelectedProjekt(found);
        if (urlStep >= 2 && urlStep <= 4) {
          setStep(urlStep);
        } else {
          setStep(2);
        }
        return;
      }
    }
    if (urlStep >= 1 && urlStep <= 4) {
      setStep(urlStep);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projekte]);

  // Filter aufgaben for selected project
  const projektAufgaben = useMemo<Aufgaben[]>(() => {
    if (!selectedProjekt) return [];
    return aufgaben.filter(a => {
      const id = extractRecordId(a.fields.projekt);
      return id === selectedProjekt.record_id;
    });
  }, [aufgaben, selectedProjekt]);

  const doneAufgaben = useMemo(() => projektAufgaben.filter(isDone), [projektAufgaben]);
  const openAufgaben = useMemo(() => projektAufgaben.filter(a => !isDone(a)), [projektAufgaben]);

  const totalGeschaetzt = useMemo(
    () => projektAufgaben.reduce((sum, a) => sum + (a.fields.geschaetzte_stunden ?? 0), 0),
    [projektAufgaben]
  );
  const totalTatsaechlich = useMemo(
    () => projektAufgaben.reduce((sum, a) => sum + (a.fields.tatsaechliche_stunden ?? 0), 0),
    [projektAufgaben]
  );

  // Initialise hour entries when moving to step 3
  const initHourEntries = useCallback(() => {
    const entries = projektAufgaben
      .filter(a => (a.fields.geschaetzte_stunden ?? 0) > 0 || (a.fields.tatsaechliche_stunden ?? 0) === 0)
      .map<HourEntry>(a => ({
        record_id: a.record_id,
        aufgabentitel: a.fields.aufgabentitel ?? '(Ohne Titel)',
        geschaetzte_stunden: a.fields.geschaetzte_stunden ?? 0,
        tatsaechliche_stunden: a.fields.tatsaechliche_stunden ?? 0,
        original_tatsaechliche: a.fields.tatsaechliche_stunden ?? 0,
      }));
    setHourEntries(entries);
  }, [projektAufgaben]);

  // Live totals for step 3
  const liveTotal = useMemo(
    () => hourEntries.reduce((sum, e) => sum + e.tatsaechliche_stunden, 0),
    [hourEntries]
  );
  const liveGeschaetzt = useMemo(
    () => hourEntries.reduce((sum, e) => sum + e.geschaetzte_stunden, 0),
    [hourEntries]
  );
  const liveDiff = liveTotal - liveGeschaetzt;

  // Final summary totals (using updated hourEntries)
  const finalTatsaechlich = useMemo(() => {
    const updatedMap = new Map(hourEntries.map(e => [e.record_id, e.tatsaechliche_stunden]));
    return projektAufgaben.reduce((sum, a) => {
      const updated = updatedMap.get(a.record_id);
      return sum + (updated !== undefined ? updated : (a.fields.tatsaechliche_stunden ?? 0));
    }, 0);
  }, [hourEntries, projektAufgaben]);

  const handleSelectProjekt = useCallback((id: string) => {
    const found = projekte.find(p => p.record_id === id);
    if (found) {
      setSelectedProjekt(found);
      setStep(2);
    }
  }, [projekte]);

  const handleGoToStep3 = useCallback(() => {
    initHourEntries();
    setStep(3);
  }, [initHourEntries]);

  const handleSaveHours = useCallback(async () => {
    setSaving(true);
    setSaveError(null);
    try {
      const changed = hourEntries.filter(e => e.tatsaechliche_stunden !== e.original_tatsaechliche);
      await Promise.all(
        changed.map(e =>
          LivingAppsService.updateAufgabenEntry(e.record_id, {
            tatsaechliche_stunden: e.tatsaechliche_stunden,
          })
        )
      );
      await fetchAll();
      setStep(4);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Fehler beim Speichern');
    } finally {
      setSaving(false);
    }
  }, [hourEntries, fetchAll]);

  const handleAbschliessen = useCallback(async () => {
    if (!selectedProjekt) return;
    setSaving(true);
    setSaveError(null);
    try {
      await LivingAppsService.updateProjekteEntry(selectedProjekt.record_id, {
        status: 'abgeschlossen',
        notizen: notizen || selectedProjekt.fields.notizen,
      });
      await fetchAll();
      setErfolg(true);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Fehler beim Abschließen');
    } finally {
      setSaving(false);
    }
  }, [selectedProjekt, notizen, fetchAll]);

  const handleReset = useCallback(() => {
    setSelectedProjekt(null);
    setHourEntries([]);
    setNotizen('');
    setSaveError(null);
    setErfolg(false);
    setStep(1);
  }, []);

  // Filter out already-closed projects for step 1 (highlight them differently)
  const activeProjects = useMemo(
    () => projekte.filter(p => p.fields.status?.key !== 'abgeschlossen'),
    [projekte]
  );

  // --- SUCCESS STATE ---
  if (erfolg) {
    return (
      <div className="max-w-4xl mx-auto space-y-6">
        <div>
          <a href="#/" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors mb-2">
            <IconArrowLeft size={14} className="shrink-0" />
            Zurück zum Dashboard
          </a>
          <h1 className="text-2xl font-bold tracking-tight">Projekt abschließen</h1>
        </div>
        <div className="flex flex-col items-center justify-center py-16 gap-6 text-center">
          <div className="w-16 h-16 rounded-full bg-green-100 flex items-center justify-center">
            <IconCircleCheck size={36} className="text-green-600" stroke={1.5} />
          </div>
          <div>
            <h2 className="text-xl font-bold text-foreground mb-2">Projekt erfolgreich abgeschlossen!</h2>
            <p className="text-muted-foreground text-sm">
              "{selectedProjekt?.fields.projektname}" wurde als abgeschlossen markiert.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-3">
            <Button onClick={handleReset} variant="outline">
              Weiteres Projekt abschließen
            </Button>
            <Button asChild>
              <a href="#/">Zurück zum Dashboard</a>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <IntentWizardShell
      title="Projekt abschließen"
      subtitle="Aufgaben prüfen, Stunden erfassen und Projekt final abschließen"
      steps={WIZARD_STEPS}
      currentStep={step}
      onStepChange={setStep}
      loading={loading}
      error={error}
      onRetry={fetchAll}
    >
      {/* ── STEP 1: Projekt wählen ── */}
      {step === 1 && (
        <div className="space-y-4">
          <div className="rounded-xl border bg-card p-4">
            <p className="text-sm text-muted-foreground">
              Wähle das Projekt, das du abschließen möchtest. Bereits abgeschlossene Projekte werden nicht angezeigt.
            </p>
          </div>
          <EntitySelectStep
            items={activeProjects.map(p => ({
              id: p.record_id,
              title: p.fields.projektname ?? '(Ohne Name)',
              subtitle: [p.fields.ort, p.fields.startdatum ? `Start: ${formatDate(p.fields.startdatum)}` : null]
                .filter(Boolean).join(' · '),
              status: p.fields.status
                ? { key: p.fields.status.key, label: p.fields.status.label }
                : undefined,
              stats: [
                { label: 'Budget', value: p.fields.budget != null ? formatCurrency(p.fields.budget) : '–' },
                {
                  label: 'Zeitraum',
                  value: p.fields.startdatum && p.fields.enddatum
                    ? `${formatDate(p.fields.startdatum)} – ${formatDate(p.fields.enddatum)}`
                    : p.fields.startdatum ? `ab ${formatDate(p.fields.startdatum)}` : '–'
                },
              ],
              icon: <IconBriefcase size={20} className="text-primary" />,
            }))}
            onSelect={handleSelectProjekt}
            searchPlaceholder="Projekt suchen..."
            emptyIcon={<IconBriefcase size={32} />}
            emptyText="Keine aktiven Projekte gefunden."
          />
        </div>
      )}

      {/* ── STEP 2: Aufgaben überprüfen ── */}
      {step === 2 && selectedProjekt && (
        <div className="space-y-5">
          {/* Project context */}
          <div className="rounded-xl border bg-card p-4 flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
              <IconBriefcase size={20} className="text-primary" />
            </div>
            <div className="min-w-0">
              <p className="font-semibold text-sm truncate">{selectedProjekt.fields.projektname}</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {formatDate(selectedProjekt.fields.startdatum)} – {formatDate(selectedProjekt.fields.enddatum)}
              </p>
            </div>
          </div>

          {/* Summary stats */}
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-xl border bg-card p-3 text-center">
              <p className="text-2xl font-bold">{projektAufgaben.length}</p>
              <p className="text-xs text-muted-foreground mt-0.5">Aufgaben gesamt</p>
            </div>
            <div className="rounded-xl border bg-card p-3 text-center">
              <p className="text-2xl font-bold text-green-600">{doneAufgaben.length}</p>
              <p className="text-xs text-muted-foreground mt-0.5">Erledigt</p>
            </div>
            <div className="rounded-xl border bg-card p-3 text-center">
              <p className={`text-2xl font-bold ${openAufgaben.length > 0 ? 'text-amber-600' : 'text-muted-foreground'}`}>
                {openAufgaben.length}
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">Offen</p>
            </div>
          </div>

          {/* Hours tracker */}
          <BudgetTracker
            budget={totalGeschaetzt}
            booked={totalTatsaechlich}
            label="Stunden (geschätzt vs. tatsächlich)"
            showRemaining={false}
          />

          {/* Warning for open tasks */}
          {openAufgaben.length > 0 && (
            <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
              <IconAlertTriangle size={18} className="text-amber-600 shrink-0 mt-0.5" stroke={2} />
              <p className="text-sm text-amber-800">
                Es {openAufgaben.length === 1 ? 'ist noch 1 Aufgabe' : `sind noch ${openAufgaben.length} Aufgaben`} offen.
                Du kannst trotzdem fortfahren und das Projekt abschließen.
              </p>
            </div>
          )}

          {/* Open tasks */}
          {openAufgaben.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
                Offen / In Arbeit ({openAufgaben.length})
              </h3>
              {openAufgaben.map(a => (
                <div key={a.record_id} className="rounded-xl border bg-card p-3 flex items-start gap-3 overflow-hidden">
                  <div className="w-2 h-2 rounded-full bg-amber-400 mt-1.5 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-medium truncate">{a.fields.aufgabentitel ?? '(Ohne Titel)'}</span>
                      {a.fields.prioritaet && (
                        <StatusBadge statusKey={a.fields.prioritaet.key} label={a.fields.prioritaet.label} />
                      )}
                      {a.fields.aufgabe_status && (
                        <StatusBadge statusKey={a.fields.aufgabe_status.key} label={a.fields.aufgabe_status.label} />
                      )}
                    </div>
                    <div className="flex gap-3 mt-1 text-xs text-muted-foreground flex-wrap">
                      {a.fields.faelligkeitsdatum && (
                        <span className="flex items-center gap-1">
                          <IconCalendar size={12} />
                          {formatDate(a.fields.faelligkeitsdatum)}
                        </span>
                      )}
                      {(a.fields.geschaetzte_stunden ?? 0) > 0 && (
                        <span className="flex items-center gap-1">
                          <IconClockHour4 size={12} />
                          {a.fields.geschaetzte_stunden} h geschätzt
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Done tasks */}
          {doneAufgaben.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
                Erledigt ({doneAufgaben.length})
              </h3>
              {doneAufgaben.map(a => (
                <div key={a.record_id} className="rounded-xl border bg-card p-3 flex items-start gap-3 overflow-hidden opacity-70">
                  <IconCheck size={16} className="text-green-600 mt-0.5 shrink-0" stroke={2.5} />
                  <div className="flex-1 min-w-0">
                    <span className="text-sm line-through text-muted-foreground truncate block">
                      {a.fields.aufgabentitel ?? '(Ohne Titel)'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {projektAufgaben.length === 0 && (
            <div className="text-center py-8 text-muted-foreground text-sm">
              Keine Aufgaben für dieses Projekt vorhanden.
            </div>
          )}

          {/* Navigation */}
          <div className="flex items-center justify-between pt-2">
            <Button variant="outline" onClick={() => setStep(1)}>
              <IconArrowLeft size={16} className="mr-2" />
              Zurück
            </Button>
            <Button onClick={handleGoToStep3}>
              Weiter zu Ist-Stunden
              <IconArrowRight size={16} className="ml-2" />
            </Button>
          </div>
        </div>
      )}

      {/* ── STEP 3: Ist-Stunden erfassen ── */}
      {step === 3 && selectedProjekt && (
        <div className="space-y-5">
          <div className="rounded-xl border bg-card p-4 flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
              <IconClockHour4 size={20} className="text-primary" />
            </div>
            <div className="min-w-0">
              <p className="font-semibold text-sm truncate">{selectedProjekt.fields.projektname}</p>
              <p className="text-xs text-muted-foreground mt-0.5">Tatsächliche Stunden pro Aufgabe erfassen</p>
            </div>
          </div>

          {/* Live totals card */}
          <div className="rounded-xl border bg-card p-4 space-y-3">
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium text-muted-foreground">Gesamtstunden (aktuell)</span>
              <span className="font-bold text-lg">{liveTotal.toFixed(1)} h</span>
            </div>
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Geschätzt: <span className="font-medium text-foreground">{liveGeschaetzt.toFixed(1)} h</span></span>
              {liveDiff !== 0 && (
                <span className={`font-semibold ${liveDiff > 0 ? 'text-red-600' : 'text-green-600'}`}>
                  {liveDiff > 0 ? `+${liveDiff.toFixed(1)} h über Plan` : `${Math.abs(liveDiff).toFixed(1)} h unter Plan`}
                </span>
              )}
            </div>
            {liveGeschaetzt > 0 && (
              <div className="h-2 rounded-full bg-muted overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${liveTotal > liveGeschaetzt ? 'bg-red-500' : liveTotal / liveGeschaetzt >= 0.8 ? 'bg-amber-500' : 'bg-primary'}`}
                  style={{ width: `${Math.min((liveTotal / liveGeschaetzt) * 100, 100)}%` }}
                />
              </div>
            )}
          </div>

          {hourEntries.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground text-sm">
              Keine Aufgaben mit Stundenschätzung vorhanden.
            </div>
          ) : (
            <div className="space-y-2">
              {hourEntries.map((entry, idx) => {
                const diff = entry.tatsaechliche_stunden - entry.geschaetzte_stunden;
                return (
                  <div key={entry.record_id} className="rounded-xl border bg-card p-4 space-y-2 overflow-hidden">
                    <div className="flex items-start justify-between gap-2 flex-wrap">
                      <span className="text-sm font-medium truncate min-w-0 flex-1">{entry.aufgabentitel}</span>
                      {entry.geschaetzte_stunden > 0 && (
                        <span className="text-xs text-muted-foreground shrink-0">
                          Geschätzt: {entry.geschaetzte_stunden} h
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3">
                      <label className="text-xs text-muted-foreground shrink-0 w-28">Tatsächlich (h)</label>
                      <Input
                        type="number"
                        min={0}
                        step={0.5}
                        value={entry.tatsaechliche_stunden}
                        onChange={e => {
                          const val = parseFloat(e.target.value) || 0;
                          setHourEntries(prev =>
                            prev.map((en, i) => i === idx ? { ...en, tatsaechliche_stunden: val } : en)
                          );
                        }}
                        className="w-28 text-right"
                      />
                      {entry.geschaetzte_stunden > 0 && entry.tatsaechliche_stunden > 0 && (
                        <span className={`text-xs font-semibold shrink-0 ${diff > 0 ? 'text-red-600' : diff < 0 ? 'text-green-600' : 'text-muted-foreground'}`}>
                          {diff > 0 ? `+${diff.toFixed(1)} h` : diff < 0 ? `${diff.toFixed(1)} h` : 'Plan OK'}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {saveError && (
            <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              <IconAlertTriangle size={16} stroke={2} />
              {saveError}
            </div>
          )}

          {/* Navigation */}
          <div className="flex items-center justify-between pt-2">
            <Button variant="outline" onClick={() => setStep(2)}>
              <IconArrowLeft size={16} className="mr-2" />
              Zurück
            </Button>
            <Button onClick={handleSaveHours} disabled={saving}>
              <IconDeviceFloppy size={16} className="mr-2" />
              {saving ? 'Speichern...' : 'Alle speichern & weiter'}
            </Button>
          </div>
        </div>
      )}

      {/* ── STEP 4: Projekt abschließen ── */}
      {step === 4 && selectedProjekt && (
        <div className="space-y-5">
          {/* Project summary card */}
          <div className="rounded-xl border bg-card p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                <IconBriefcase size={20} className="text-primary" />
              </div>
              <div className="min-w-0">
                <p className="font-bold text-base truncate">{selectedProjekt.fields.projektname}</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {formatDate(selectedProjekt.fields.startdatum)} – {formatDate(selectedProjekt.fields.enddatum)}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-lg bg-muted/50 p-3">
                <p className="text-xs text-muted-foreground mb-1">Aufgaben abgeschlossen</p>
                <p className="text-xl font-bold">
                  {doneAufgaben.length}
                  <span className="text-sm font-normal text-muted-foreground"> / {projektAufgaben.length}</span>
                </p>
              </div>
              <div className="rounded-lg bg-muted/50 p-3">
                <p className="text-xs text-muted-foreground mb-1">Stunden gesamt</p>
                <p className={`text-xl font-bold ${finalTatsaechlich > totalGeschaetzt && totalGeschaetzt > 0 ? 'text-red-600' : ''}`}>
                  {finalTatsaechlich.toFixed(1)} h
                  {totalGeschaetzt > 0 && (
                    <span className="text-sm font-normal text-muted-foreground"> / {totalGeschaetzt.toFixed(1)} h</span>
                  )}
                </p>
              </div>
            </div>

            {totalGeschaetzt > 0 && (
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Tatsächlich: <span className="font-semibold text-foreground">{finalTatsaechlich.toFixed(1)} h</span></span>
                  <span className={`font-semibold ${finalTatsaechlich > totalGeschaetzt ? 'text-red-600' : 'text-green-600'}`}>
                    {finalTatsaechlich > totalGeschaetzt
                      ? `+${(finalTatsaechlich - totalGeschaetzt).toFixed(1)} h über Plan`
                      : `${(totalGeschaetzt - finalTatsaechlich).toFixed(1)} h unter Plan`}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-muted overflow-hidden">
                  <div
                    className={`h-full rounded-full ${finalTatsaechlich > totalGeschaetzt ? 'bg-red-500' : finalTatsaechlich / totalGeschaetzt >= 0.8 ? 'bg-amber-500' : 'bg-primary'}`}
                    style={{ width: `${Math.min((finalTatsaechlich / totalGeschaetzt) * 100, 100)}%` }}
                  />
                </div>
              </div>
            )}

            {selectedProjekt.fields.budget != null && (
              <BudgetTracker
                budget={selectedProjekt.fields.budget}
                booked={0}
                label="Projektbudget"
              />
            )}
          </div>

          {/* Open tasks warning */}
          {openAufgaben.length > 0 && (
            <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
              <IconAlertTriangle size={18} className="text-amber-600 shrink-0 mt-0.5" stroke={2} />
              <div>
                <p className="text-sm font-medium text-amber-800">
                  {openAufgaben.length} Aufgabe{openAufgaben.length !== 1 ? 'n' : ''} noch offen
                </p>
                <p className="text-xs text-amber-700 mt-0.5">
                  Du kannst das Projekt trotzdem abschließen.
                </p>
              </div>
            </div>
          )}

          {/* Notes */}
          <div className="rounded-xl border bg-card p-4 space-y-3">
            <label className="text-sm font-medium">Abschlussnotizen (optional)</label>
            <textarea
              value={notizen}
              onChange={e => setNotizen(e.target.value)}
              placeholder={selectedProjekt.fields.notizen ?? 'Abschlusskommentar, Erkenntnisse, Besonderheiten...'}
              rows={4}
              className="w-full rounded-lg border bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring resize-none"
            />
          </div>

          {saveError && (
            <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              <IconAlertTriangle size={16} stroke={2} />
              {saveError}
            </div>
          )}

          {/* Navigation */}
          <div className="flex items-center justify-between pt-2">
            <Button variant="outline" onClick={() => setStep(3)}>
              <IconArrowLeft size={16} className="mr-2" />
              Zurück
            </Button>
            <Button
              onClick={handleAbschliessen}
              disabled={saving}
              className="bg-green-600 hover:bg-green-700 text-white"
            >
              <IconCheck size={16} className="mr-2" stroke={2.5} />
              {saving ? 'Wird abgeschlossen...' : 'Projekt abschließen'}
            </Button>
          </div>
        </div>
      )}
    </IntentWizardShell>
  );
}
