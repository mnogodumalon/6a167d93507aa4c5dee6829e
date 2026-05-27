import { useState, useEffect, useMemo, useCallback } from 'react';
import type { Projekte, Mitarbeiter, Materialien, Aufgaben } from '@/types/app';
import { LivingAppsService } from '@/services/livingAppsService';

export function useDashboardData() {
  const [projekte, setProjekte] = useState<Projekte[]>([]);
  const [mitarbeiter, setMitarbeiter] = useState<Mitarbeiter[]>([]);
  const [materialien, setMaterialien] = useState<Materialien[]>([]);
  const [aufgaben, setAufgaben] = useState<Aufgaben[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  const fetchAll = useCallback(async () => {
    setError(null);
    try {
      const [projekteData, mitarbeiterData, materialienData, aufgabenData] = await Promise.all([
        LivingAppsService.getProjekte(),
        LivingAppsService.getMitarbeiter(),
        LivingAppsService.getMaterialien(),
        LivingAppsService.getAufgaben(),
      ]);
      setProjekte(projekteData);
      setMitarbeiter(mitarbeiterData);
      setMaterialien(materialienData);
      setAufgaben(aufgabenData);
    } catch (err) {
      setError(err instanceof Error ? err : new Error('Fehler beim Laden der Daten'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  // Silent background refresh (no loading state change → no flicker)
  useEffect(() => {
    async function silentRefresh() {
      try {
        const [projekteData, mitarbeiterData, materialienData, aufgabenData] = await Promise.all([
          LivingAppsService.getProjekte(),
          LivingAppsService.getMitarbeiter(),
          LivingAppsService.getMaterialien(),
          LivingAppsService.getAufgaben(),
        ]);
        setProjekte(projekteData);
        setMitarbeiter(mitarbeiterData);
        setMaterialien(materialienData);
        setAufgaben(aufgabenData);
      } catch {
        // silently ignore — stale data is better than no data
      }
    }
    function handleRefresh() { void silentRefresh(); }
    window.addEventListener('dashboard-refresh', handleRefresh);
    return () => window.removeEventListener('dashboard-refresh', handleRefresh);
  }, []);

  const projekteMap = useMemo(() => {
    const m = new Map<string, Projekte>();
    projekte.forEach(r => m.set(r.record_id, r));
    return m;
  }, [projekte]);

  const mitarbeiterMap = useMemo(() => {
    const m = new Map<string, Mitarbeiter>();
    mitarbeiter.forEach(r => m.set(r.record_id, r));
    return m;
  }, [mitarbeiter]);

  const materialienMap = useMemo(() => {
    const m = new Map<string, Materialien>();
    materialien.forEach(r => m.set(r.record_id, r));
    return m;
  }, [materialien]);

  return { projekte, setProjekte, mitarbeiter, setMitarbeiter, materialien, setMaterialien, aufgaben, setAufgaben, loading, error, fetchAll, projekteMap, mitarbeiterMap, materialienMap };
}