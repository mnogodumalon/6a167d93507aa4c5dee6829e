import '@/lib/sentry';
import { lazy, Suspense } from 'react';
import { HashRouter, Routes, Route } from 'react-router-dom';
import { ActionsProvider } from '@/context/ActionsContext';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { ErrorBusProvider } from '@/components/ErrorBus';
import { Layout } from '@/components/Layout';
import DashboardOverview from '@/pages/DashboardOverview';
import AdminPage from '@/pages/AdminPage';
import ProjektePage from '@/pages/ProjektePage';
import MitarbeiterPage from '@/pages/MitarbeiterPage';
import MaterialienPage from '@/pages/MaterialienPage';
import AufgabenPage from '@/pages/AufgabenPage';
import PublicFormProjekte from '@/pages/public/PublicForm_Projekte';
import PublicFormMitarbeiter from '@/pages/public/PublicForm_Mitarbeiter';
import PublicFormMaterialien from '@/pages/public/PublicForm_Materialien';
import PublicFormAufgaben from '@/pages/public/PublicForm_Aufgaben';
// <public:imports>
// </public:imports>
// <custom:imports>
const AufgabePlanenPage = lazy(() => import('@/pages/intents/AufgabePlanenPage'));
const ProjektAbschliessenPage = lazy(() => import('@/pages/intents/ProjektAbschliessenPage'));
// </custom:imports>

export default function App() {
  return (
    <ErrorBoundary>
      <ErrorBusProvider>
        <HashRouter>
          <ActionsProvider>
            <Routes>
              <Route path="public/6a167d7163e2f35f57e1bea3" element={<PublicFormProjekte />} />
              <Route path="public/6a167d749921c57492375644" element={<PublicFormMitarbeiter />} />
              <Route path="public/6a167d74934698e328eb8845" element={<PublicFormMaterialien />} />
              <Route path="public/6a167d75ad63f4e1e0da1585" element={<PublicFormAufgaben />} />
              {/* <public:routes> */}
              {/* </public:routes> */}
              <Route element={<Layout />}>
                <Route index element={<DashboardOverview />} />
                <Route path="projekte" element={<ProjektePage />} />
                <Route path="mitarbeiter" element={<MitarbeiterPage />} />
                <Route path="materialien" element={<MaterialienPage />} />
                <Route path="aufgaben" element={<AufgabenPage />} />
                <Route path="admin" element={<AdminPage />} />
                {/* <custom:routes> */}
                <Route path="intents/aufgabe-planen" element={<Suspense fallback={null}><AufgabePlanenPage /></Suspense>} />
                <Route path="intents/projekt-abschliessen" element={<Suspense fallback={null}><ProjektAbschliessenPage /></Suspense>} />
                {/* </custom:routes> */}
              </Route>
            </Routes>
          </ActionsProvider>
        </HashRouter>
      </ErrorBusProvider>
    </ErrorBoundary>
  );
}
