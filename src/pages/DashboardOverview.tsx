import { useDashboardData } from '@/hooks/useDashboardData';
import { enrichAufgaben } from '@/lib/enrich';
import type { EnrichedAufgaben } from '@/types/enriched';
import type { Projekte, Mitarbeiter, Aufgaben } from '@/types/app';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import { LivingAppsService, createRecordUrl, extractRecordId } from '@/services/livingAppsService';
import { formatDate, formatCurrency } from '@/lib/formatters';
import { useState, useMemo } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { StatCard } from '@/components/StatCard';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { ProjekteDialog } from '@/components/dialogs/ProjekteDialog';
import { AufgabenDialog } from '@/components/dialogs/AufgabenDialog';
import { AI_PHOTO_SCAN, AI_PHOTO_LOCATION } from '@/config/ai-features';
import {
  IconAlertCircle, IconTool, IconRefresh, IconCheck,
  IconPlus, IconPencil, IconTrash, IconBuilding,
  IconUsers, IconPackage, IconListCheck,
  IconCalendar, IconClock, IconChevronDown, IconChevronUp,
  IconClipboardList, IconCircleCheck, IconChevronRight,
} from '@tabler/icons-react';

const APPGROUP_ID = '6a167d93507aa4c5dee6829e';
const REPAIR_ENDPOINT = '/claude/build/repair';

const STATUS_ORDER = ['planung', 'in_bearbeitung', 'pausiert', 'abgeschlossen'];

const STATUS_STYLES: Record<string, { bg: string; text: string; border: string; dot: string }> = {
  planung:        { bg: 'bg-blue-50',   text: 'text-blue-700',   border: 'border-blue-200',  dot: 'bg-blue-400' },
  in_bearbeitung: { bg: 'bg-amber-50',  text: 'text-amber-700',  border: 'border-amber-200', dot: 'bg-amber-400' },
  pausiert:       { bg: 'bg-slate-50',  text: 'text-slate-600',  border: 'border-slate-200', dot: 'bg-slate-400' },
  abgeschlossen:  { bg: 'bg-green-50',  text: 'text-green-700',  border: 'border-green-200', dot: 'bg-green-400' },
};

const PRIO_STYLES: Record<string, string> = {
  niedrig:  'bg-slate-100 text-slate-600',
  mittel:   'bg-blue-100 text-blue-700',
  hoch:     'bg-orange-100 text-orange-700',
  dringend: 'bg-red-100 text-red-700',
};

const AUFGABE_STATUS_STYLES: Record<string, string> = {
  offen:                  'bg-slate-100 text-slate-600',
  in_bearbeitung_aufgabe: 'bg-amber-100 text-amber-700',
  abgeschlossen_aufgabe:  'bg-green-100 text-green-700',
  blockiert:              'bg-red-100 text-red-700',
};

export default function DashboardOverview() {
  const {
    projekte, mitarbeiter, materialien, aufgaben,
    projekteMap, mitarbeiterMap, materialienMap,
    loading, error, fetchAll,
  } = useDashboardData();

  const enrichedAufgaben = enrichAufgaben(aufgaben, { projekteMap, mitarbeiterMap, materialienMap });

  // Projekt dialog state
  const [projektDialog, setProjektDialog] = useState(false);
  const [editProjekt, setEditProjekt] = useState<Projekte | null>(null);
  const [deleteProjektTarget, setDeleteProjektTarget] = useState<Projekte | null>(null);

  // Aufgaben dialog state
  const [aufgabeDialog, setAufgabeDialog] = useState(false);
  const [editAufgabe, setEditAufgabe] = useState<EnrichedAufgaben | null>(null);
  const [deleteAufgabeTarget, setDeleteAufgabeTarget] = useState<EnrichedAufgaben | null>(null);
  const [newAufgabeProjektId, setNewAufgabeProjektId] = useState<string | null>(null);

  // Expanded projects
  const [expandedProjects, setExpandedProjects] = useState<Set<string>>(new Set());

  // Active status filter
  const [statusFilter, setStatusFilter] = useState<string | null>(null);

  // KPIs
  const totalBudget = useMemo(() => projekte.reduce((s, p) => s + (p.fields.budget ?? 0), 0), [projekte]);
  const activeProjects = useMemo(() => projekte.filter(p => p.fields.status?.key === 'in_bearbeitung').length, [projekte]);
  const offeneAufgaben = useMemo(() => aufgaben.filter(a => a.fields.aufgabe_status?.key === 'offen' || a.fields.aufgabe_status?.key === 'in_bearbeitung_aufgabe').length, [aufgaben]);
  const verfuegbareMitarbeiter = useMemo(() => mitarbeiter.filter(m => m.fields.verfuegbar).length, [mitarbeiter]);

  // Projekte grouped by status
  const grouped = useMemo(() => {
    const filtered = statusFilter ? projekte.filter(p => p.fields.status?.key === statusFilter) : projekte;
    const map = new Map<string, Projekte[]>();
    STATUS_ORDER.forEach(s => map.set(s, []));
    filtered.forEach(p => {
      const key = p.fields.status?.key ?? 'planung';
      const arr = map.get(key) ?? [];
      arr.push(p);
      map.set(key, arr);
    });
    return map;
  }, [projekte, statusFilter]);

  // Aufgaben by projekt
  const aufgabenByProjekt = useMemo(() => {
    const map = new Map<string, EnrichedAufgaben[]>();
    enrichedAufgaben.forEach(a => {
      const pid = extractRecordId(a.fields.projekt);
      if (!pid) return;
      const arr = map.get(pid) ?? [];
      arr.push(a);
      map.set(pid, arr);
    });
    return map;
  }, [enrichedAufgaben]);

  const toggleExpand = (id: string) => {
    setExpandedProjects(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const openNewAufgabe = (projektId: string) => {
    setEditAufgabe(null);
    setNewAufgabeProjektId(projektId);
    setAufgabeDialog(true);
  };

  const openEditAufgabe = (a: EnrichedAufgaben) => {
    setEditAufgabe(a);
    setNewAufgabeProjektId(null);
    setAufgabeDialog(true);
  };

  const handleDeleteProjekt = async () => {
    if (!deleteProjektTarget) return;
    await LivingAppsService.deleteProjekteEntry(deleteProjektTarget.record_id);
    setDeleteProjektTarget(null);
    fetchAll();
  };

  const handleDeleteAufgabe = async () => {
    if (!deleteAufgabeTarget) return;
    await LivingAppsService.deleteAufgabenEntry(deleteAufgabeTarget.record_id);
    setDeleteAufgabeTarget(null);
    fetchAll();
  };

  if (loading) return <DashboardSkeleton />;
  if (error) return <DashboardError error={error} onRetry={fetchAll} />;

  return (
    <div className="space-y-6">
      {/* Workflow Navigation */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <a
          href="#/intents/aufgabe-planen"
          className="bg-card border border-border border-l-4 border-l-primary rounded-xl p-4 shadow-sm hover:shadow-md transition-shadow flex items-center gap-3 min-w-0"
        >
          <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
            <IconClipboardList size={20} className="text-primary" stroke={1.5} />
          </div>
          <div className="flex-1 min-w-0">
            <p className="font-semibold text-sm text-foreground truncate">Aufgabe planen & zuweisen</p>
            <p className="text-xs text-muted-foreground truncate">Projekt wählen, Aufgabe anlegen, Team & Materialien zuweisen</p>
          </div>
          <IconChevronRight size={16} className="text-muted-foreground shrink-0" stroke={1.5} />
        </a>
        <a
          href="#/intents/projekt-abschliessen"
          className="bg-card border border-border border-l-4 border-l-primary rounded-xl p-4 shadow-sm hover:shadow-md transition-shadow flex items-center gap-3 min-w-0"
        >
          <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
            <IconCircleCheck size={20} className="text-primary" stroke={1.5} />
          </div>
          <div className="flex-1 min-w-0">
            <p className="font-semibold text-sm text-foreground truncate">Projekt abschließen</p>
            <p className="text-xs text-muted-foreground truncate">Aufgaben prüfen, Ist-Stunden erfassen, Projekt als abgeschlossen markieren</p>
          </div>
          <IconChevronRight size={16} className="text-muted-foreground shrink-0" stroke={1.5} />
        </a>
      </div>

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Projektübersicht</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Alle Bauprojekte auf einen Blick</p>
        </div>
        <Button
          onClick={() => { setEditProjekt(null); setProjektDialog(true); }}
          className="shrink-0"
        >
          <IconPlus size={16} className="mr-1.5 shrink-0" />
          Neues Projekt
        </Button>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard
          title="Aktive Projekte"
          value={String(activeProjects)}
          description={`von ${projekte.length} gesamt`}
          icon={<IconBuilding size={18} className="text-muted-foreground" />}
        />
        <StatCard
          title="Gesamtbudget"
          value={totalBudget > 0 ? formatCurrency(totalBudget) : '—'}
          description="aller Projekte"
          icon={<IconPackage size={18} className="text-muted-foreground" />}
        />
        <StatCard
          title="Offene Aufgaben"
          value={String(offeneAufgaben)}
          description={`von ${aufgaben.length} gesamt`}
          icon={<IconListCheck size={18} className="text-muted-foreground" />}
        />
        <StatCard
          title="Verfügbare MA"
          value={String(verfuegbareMitarbeiter)}
          description={`von ${mitarbeiter.length} gesamt`}
          icon={<IconUsers size={18} className="text-muted-foreground" />}
        />
      </div>

      {/* Status Filter */}
      <div className="flex flex-wrap gap-2">
        <button
          onClick={() => setStatusFilter(null)}
          className={`px-3 py-1.5 rounded-full text-sm font-medium transition-colors ${
            statusFilter === null
              ? 'bg-primary text-primary-foreground'
              : 'bg-muted text-muted-foreground hover:bg-accent'
          }`}
        >
          Alle ({projekte.length})
        </button>
        {STATUS_ORDER.map(key => {
          const opt = LOOKUP_OPTIONS.projekte?.status?.find(o => o.key === key);
          const count = grouped.get(key)?.length ?? 0;
          const style = STATUS_STYLES[key] ?? STATUS_STYLES.planung;
          return (
            <button
              key={key}
              onClick={() => setStatusFilter(statusFilter === key ? null : key)}
              className={`px-3 py-1.5 rounded-full text-sm font-medium border transition-colors ${
                statusFilter === key
                  ? `${style.bg} ${style.text} ${style.border}`
                  : 'bg-muted text-muted-foreground border-transparent hover:bg-accent'
              }`}
            >
              {opt?.label ?? key} ({count})
            </button>
          );
        })}
      </div>

      {/* Kanban Board */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {STATUS_ORDER.map(statusKey => {
          const items = grouped.get(statusKey) ?? [];
          const style = STATUS_STYLES[statusKey] ?? STATUS_STYLES.planung;
          const opt = LOOKUP_OPTIONS.projekte?.status?.find(o => o.key === statusKey);
          return (
            <div key={statusKey} className="flex flex-col gap-3">
              {/* Column header */}
              <div className={`flex items-center gap-2 px-3 py-2 rounded-xl ${style.bg} ${style.border} border`}>
                <span className={`w-2 h-2 rounded-full shrink-0 ${style.dot}`} />
                <span className={`font-semibold text-sm ${style.text} flex-1 truncate`}>{opt?.label ?? statusKey}</span>
                <span className={`text-xs font-medium ${style.text} opacity-70`}>{items.length}</span>
              </div>

              {/* Project cards */}
              {items.length === 0 && (
                <div className="border-2 border-dashed border-border rounded-xl p-4 text-center text-sm text-muted-foreground">
                  Keine Projekte
                </div>
              )}
              {items.map(projekt => {
                const isExpanded = expandedProjects.has(projekt.record_id);
                const aufgabenList = aufgabenByProjekt.get(projekt.record_id) ?? [];
                const offene = aufgabenList.filter(a =>
                  a.fields.aufgabe_status?.key === 'offen' ||
                  a.fields.aufgabe_status?.key === 'in_bearbeitung_aufgabe'
                ).length;
                return (
                  <div
                    key={projekt.record_id}
                    className="bg-card border border-border rounded-xl overflow-hidden shadow-sm"
                  >
                    {/* Projekt header */}
                    <div className="p-3 space-y-2">
                      <div className="flex items-start gap-2">
                        <div className="flex-1 min-w-0">
                          <h3 className="font-semibold text-sm text-foreground truncate">
                            {projekt.fields.projektname ?? 'Unbenanntes Projekt'}
                          </h3>
                          {(projekt.fields.strasse || projekt.fields.ort) && (
                            <p className="text-xs text-muted-foreground truncate mt-0.5">
                              {[projekt.fields.strasse, projekt.fields.hausnummer, projekt.fields.plz, projekt.fields.ort].filter(Boolean).join(' ')}
                            </p>
                          )}
                        </div>
                        <div className="flex gap-1 shrink-0">
                          <button
                            onClick={() => { setEditProjekt(projekt); setProjektDialog(true); }}
                            className="p-1.5 rounded-lg hover:bg-accent text-muted-foreground hover:text-foreground transition-colors"
                          >
                            <IconPencil size={14} />
                          </button>
                          <button
                            onClick={() => setDeleteProjektTarget(projekt)}
                            className="p-1.5 rounded-lg hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors"
                          >
                            <IconTrash size={14} />
                          </button>
                        </div>
                      </div>

                      {/* Budget & Dates */}
                      <div className="flex flex-wrap gap-2">
                        {projekt.fields.budget != null && (
                          <span className="text-xs font-medium text-foreground bg-muted px-2 py-0.5 rounded-md">
                            {formatCurrency(projekt.fields.budget)}
                          </span>
                        )}
                        {projekt.fields.enddatum && (
                          <span className="flex items-center gap-1 text-xs text-muted-foreground">
                            <IconCalendar size={12} className="shrink-0" />
                            {formatDate(projekt.fields.enddatum)}
                          </span>
                        )}
                      </div>

                      {/* Tasks summary row */}
                      <div className="flex items-center justify-between">
                        <button
                          onClick={() => toggleExpand(projekt.record_id)}
                          className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
                        >
                          <IconListCheck size={13} className="shrink-0" />
                          <span>{aufgabenList.length} Aufgaben{offene > 0 ? ` (${offene} offen)` : ''}</span>
                          {aufgabenList.length > 0 && (
                            isExpanded
                              ? <IconChevronUp size={13} className="shrink-0" />
                              : <IconChevronDown size={13} className="shrink-0" />
                          )}
                        </button>
                        <button
                          onClick={() => openNewAufgabe(projekt.record_id)}
                          className="flex items-center gap-1 text-xs text-primary hover:text-primary/80 font-medium transition-colors"
                        >
                          <IconPlus size={13} className="shrink-0" />
                          Aufgabe
                        </button>
                      </div>
                    </div>

                    {/* Expandable task list */}
                    {isExpanded && aufgabenList.length > 0 && (
                      <div className="border-t border-border bg-muted/30 px-3 py-2 space-y-1.5">
                        {aufgabenList.map(aufgabe => {
                          const prio = aufgabe.fields.prioritaet?.key ?? '';
                          const status = aufgabe.fields.aufgabe_status?.key ?? '';
                          return (
                            <div
                              key={aufgabe.record_id}
                              className="flex items-start gap-2 group"
                            >
                              <div className="flex-1 min-w-0">
                                <p className="text-xs font-medium text-foreground truncate">
                                  {aufgabe.fields.aufgabentitel ?? 'Ohne Titel'}
                                </p>
                                <div className="flex flex-wrap gap-1 mt-0.5">
                                  {status && (
                                    <span className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${AUFGABE_STATUS_STYLES[status] ?? 'bg-muted text-muted-foreground'}`}>
                                      {aufgabe.fields.aufgabe_status?.label}
                                    </span>
                                  )}
                                  {prio && (
                                    <span className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${PRIO_STYLES[prio] ?? 'bg-muted text-muted-foreground'}`}>
                                      {aufgabe.fields.prioritaet?.label}
                                    </span>
                                  )}
                                  {aufgabe.fields.faelligkeitsdatum && (
                                    <span className="flex items-center gap-0.5 text-[10px] text-muted-foreground">
                                      <IconClock size={10} className="shrink-0" />
                                      {formatDate(aufgabe.fields.faelligkeitsdatum)}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <div className="flex gap-0.5 shrink-0">
                                <button
                                  onClick={() => openEditAufgabe(aufgabe)}
                                  className="p-1 rounded hover:bg-accent text-muted-foreground hover:text-foreground transition-colors"
                                >
                                  <IconPencil size={12} />
                                </button>
                                <button
                                  onClick={() => setDeleteAufgabeTarget(aufgabe)}
                                  className="p-1 rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors"
                                >
                                  <IconTrash size={12} />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>

      {/* Bottom stats: Mitarbeiter + Materialien */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Mitarbeiter */}
        <div className="bg-card border border-border rounded-2xl p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-semibold text-foreground flex items-center gap-2">
              <IconUsers size={16} className="text-primary shrink-0" />
              Mitarbeiter
            </h2>
            <Badge variant="secondary">{mitarbeiter.length}</Badge>
          </div>
          {mitarbeiter.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">Keine Mitarbeiter vorhanden</p>
          ) : (
            <div className="space-y-2 max-h-52 overflow-y-auto">
              {mitarbeiter.map(m => (
                <div key={m.record_id} className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                    <span className="text-xs font-bold text-primary">
                      {(m.fields.vorname?.[0] ?? '') + (m.fields.nachname?.[0] ?? '')}
                    </span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-foreground truncate">
                      {[m.fields.vorname, m.fields.nachname].filter(Boolean).join(' ') || '—'}
                    </p>
                    <p className="text-xs text-muted-foreground truncate">{m.fields.rolle?.label ?? '—'}</p>
                  </div>
                  <span className={`text-xs px-2 py-0.5 rounded-full font-medium shrink-0 ${
                    m.fields.verfuegbar ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-500'
                  }`}>
                    {m.fields.verfuegbar ? 'Verfügbar' : 'Belegt'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Materialien */}
        <div className="bg-card border border-border rounded-2xl p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-semibold text-foreground flex items-center gap-2">
              <IconPackage size={16} className="text-primary shrink-0" />
              Materialien
            </h2>
            <Badge variant="secondary">{materialien.length}</Badge>
          </div>
          {materialien.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">Keine Materialien vorhanden</p>
          ) : (
            <div className="space-y-2 max-h-52 overflow-y-auto">
              {materialien.map(mat => (
                <div key={mat.record_id} className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-muted flex items-center justify-center shrink-0">
                    <IconPackage size={14} className="text-muted-foreground" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-foreground truncate">{mat.fields.materialname ?? '—'}</p>
                    <p className="text-xs text-muted-foreground truncate">{mat.fields.kategorie?.label ?? '—'}</p>
                  </div>
                  {mat.fields.preis_pro_einheit != null && (
                    <span className="text-xs font-medium text-foreground shrink-0">
                      {formatCurrency(mat.fields.preis_pro_einheit)}/{mat.fields.einheit?.label ?? 'Einh.'}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Dialogs */}
      <ProjekteDialog
        open={projektDialog}
        onClose={() => { setProjektDialog(false); setEditProjekt(null); }}
        onSubmit={async (fields) => {
          if (editProjekt) {
            await LivingAppsService.updateProjekteEntry(editProjekt.record_id, fields);
          } else {
            await LivingAppsService.createProjekteEntry(fields);
          }
          fetchAll();
        }}
        defaultValues={editProjekt?.fields}
        recordId={editProjekt?.record_id}
        enablePhotoScan={AI_PHOTO_SCAN['Projekte']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Projekte']}
      />

      <AufgabenDialog
        open={aufgabeDialog}
        onClose={() => { setAufgabeDialog(false); setEditAufgabe(null); setNewAufgabeProjektId(null); }}
        onSubmit={async (fields) => {
          if (editAufgabe) {
            await LivingAppsService.updateAufgabenEntry(editAufgabe.record_id, fields);
          } else {
            await LivingAppsService.createAufgabenEntry(fields);
          }
          fetchAll();
        }}
        defaultValues={
          editAufgabe
            ? editAufgabe.fields
            : newAufgabeProjektId
              ? { projekt: createRecordUrl(APP_IDS.PROJEKTE, newAufgabeProjektId) }
              : undefined
        }
        recordId={editAufgabe?.record_id}
        projekteList={projekte}
        mitarbeiterList={mitarbeiter}
        materialienList={materialien}
        enablePhotoScan={AI_PHOTO_SCAN['Aufgaben']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Aufgaben']}
      />

      <ConfirmDialog
        open={!!deleteProjektTarget}
        title="Projekt löschen"
        description={`"${deleteProjektTarget?.fields.projektname ?? 'Dieses Projekt'}" wirklich löschen?`}
        onConfirm={handleDeleteProjekt}
        onClose={() => setDeleteProjektTarget(null)}
      />

      <ConfirmDialog
        open={!!deleteAufgabeTarget}
        title="Aufgabe löschen"
        description={`"${deleteAufgabeTarget?.fields.aufgabentitel ?? 'Diese Aufgabe'}" wirklich löschen?`}
        onConfirm={handleDeleteAufgabe}
        onClose={() => setDeleteAufgabeTarget(null)}
      />
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-9 w-36" />
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-24 rounded-2xl" />)}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-64 rounded-xl" />)}
      </div>
    </div>
  );
}

function DashboardError({ error, onRetry }: { error: Error; onRetry: () => void }) {
  const [repairing, setRepairing] = useState(false);
  const [repairStatus, setRepairStatus] = useState('');
  const [repairDone, setRepairDone] = useState(false);
  const [repairFailed, setRepairFailed] = useState(false);

  const handleRepair = async () => {
    setRepairing(true);
    setRepairStatus('Reparatur wird gestartet...');
    setRepairFailed(false);

    const errorContext = JSON.stringify({
      type: 'data_loading',
      message: error.message,
      stack: (error.stack ?? '').split('\n').slice(0, 10).join('\n'),
      url: window.location.href,
    });

    try {
      const resp = await fetch(REPAIR_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ appgroup_id: APPGROUP_ID, error_context: errorContext }),
      });

      if (!resp.ok || !resp.body) {
        setRepairing(false);
        setRepairFailed(true);
        return;
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';
        for (const raw of lines) {
          const line = raw.trim();
          if (!line.startsWith('data: ')) continue;
          const content = line.slice(6);
          if (content.startsWith('[STATUS]')) {
            setRepairStatus(content.replace(/^\[STATUS]\s*/, ''));
          }
          if (content.startsWith('[DONE]')) {
            setRepairDone(true);
            setRepairing(false);
          }
          if (content.startsWith('[ERROR]') && !content.includes('Dashboard-Links')) {
            setRepairFailed(true);
          }
        }
      }
    } catch {
      setRepairing(false);
      setRepairFailed(true);
    }
  };

  if (repairDone) {
    return (
      <div className="flex flex-col items-center justify-center py-24 gap-4">
        <div className="w-12 h-12 rounded-2xl bg-green-500/10 flex items-center justify-center">
          <IconCheck size={22} className="text-green-500" />
        </div>
        <div className="text-center">
          <h3 className="font-semibold text-foreground mb-1">Dashboard repariert</h3>
          <p className="text-sm text-muted-foreground max-w-xs">Das Problem wurde behoben. Bitte laden Sie die Seite neu.</p>
        </div>
        <Button size="sm" onClick={() => window.location.reload()}>
          <IconRefresh size={14} className="mr-1" />Neu laden
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center py-24 gap-4">
      <div className="w-12 h-12 rounded-2xl bg-destructive/10 flex items-center justify-center">
        <IconAlertCircle size={22} className="text-destructive" />
      </div>
      <div className="text-center">
        <h3 className="font-semibold text-foreground mb-1">Fehler beim Laden</h3>
        <p className="text-sm text-muted-foreground max-w-xs">
          {repairing ? repairStatus : error.message}
        </p>
      </div>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" onClick={onRetry} disabled={repairing}>Erneut versuchen</Button>
        <Button size="sm" onClick={handleRepair} disabled={repairing}>
          {repairing
            ? <span className="inline-block w-3.5 h-3.5 border-2 border-primary-foreground/30 border-t-primary-foreground rounded-full animate-spin mr-1" />
            : <IconTool size={14} className="mr-1" />}
          {repairing ? 'Reparatur läuft...' : 'Dashboard reparieren'}
        </Button>
      </div>
      {repairFailed && <p className="text-sm text-destructive">Automatische Reparatur fehlgeschlagen.</p>}
    </div>
  );
}
