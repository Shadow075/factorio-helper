import React from 'react';
import { api } from './api/client';
import type { DashboardPayload, EntityType, Lang, NavSection } from './types/knowledge';
import { Layout } from './components/Layout';
import { CommandPalette } from './components/CommandPalette';
import { DetailDrawer } from './components/DetailDrawer';
import { DashboardPage } from './pages/DashboardPage';
import { SearchPage } from './pages/SearchPage';
import { CatalogPage } from './pages/CatalogPage';
import { RecipeExplorerPage } from './pages/RecipeExplorerPage';
import { TechTreePage } from './pages/TechTreePage';
import { AutoFactoryPage } from './pages/AutoFactoryPage';
import { ProductionPlannerPage } from './pages/ProductionPlannerPage';
import { SavedPlansPage } from './pages/SavedPlansPage';
import { ResourceOptimizerPage } from './pages/ResourceOptimizerPage';
import { PowerOilPage } from './pages/PowerOilPage';
import { BlueprintGeneratorPage } from './pages/BlueprintGeneratorPage';
import { ModManagerPage } from './pages/ModManagerPage';
import { ModProfilesPage } from './pages/ModProfilesPage';
import { ModComparisonPage } from './pages/ModComparisonPage';
import { AiAssistantPage } from './pages/AiAssistantPage';
import { SettingsPage } from './pages/SettingsPage';

export function App() {
  const [section, setSection] = React.useState<NavSection>('dashboard');
  const [dashboard, setDashboard] = React.useState<DashboardPayload | null>(null);
  const [lang, setLang] = React.useState<Lang>('ru');
  const [offlineMode, setOfflineMode] = React.useState(true);
  const [cmdOpen, setCmdOpen] = React.useState(false);
  const [drawerTarget, setDrawerTarget] = React.useState<{ type: EntityType; id: string } | null>(null);
  const [explorerRoot, setExplorerRoot] = React.useState('processing-unit');
  const [plannerItem, setPlannerItem] = React.useState('processing-unit');
  const [autoItem, setAutoItem] = React.useState('electronic-circuit');
  const [optimizerItem, setOptimizerItem] = React.useState('solid-fuel');
  const [powerMwSeed, setPowerMwSeed] = React.useState<number>(100);
  const [bpSeed, setBpSeed] = React.useState<{ recipe: string; rate: number; strategy?: 'compact' | 'eco' | 'beaconed' }>({ recipe: 'electronic-circuit', rate: 120 });
  const [error, setError] = React.useState<string | null>(null);

  const loadDashboard = React.useCallback(async (profileId?: string) => {
    try {
      const data = await api.dashboard(profileId);
      setDashboard(data);
      setOfflineMode(data.settings.offline_mode !== 'false');
      if (data.settings.language === 'en' || data.settings.language === 'ru') {
        setLang(data.settings.language);
      }
      setError(null);
    } catch (e: any) {
      setError(e.message || 'Не удалось подключиться к локальной SQLite-базе');
    }
  }, []);

  React.useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  // Global Ctrl+K shortcut & Escape
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((o) => !o);
      } else if (e.key === 'Escape') {
        if (cmdOpen) setCmdOpen(false);
        else if (drawerTarget) setDrawerTarget(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cmdOpen, drawerTarget]);

  const profileId = dashboard?.active_profile?.id || 'vanilla-2-1';

  const handleOpenEntity = (type: EntityType, id: string) => {
    if (type === 'mod') {
      setSection('mods');
      return;
    }
    setDrawerTarget({ type, id });
  };

  const handleToggleOffline = async () => {
    const next = !offlineMode;
    setOfflineMode(next);
    await api.saveSettings({ offline_mode: String(next) });
    loadDashboard(profileId);
  };

  const handleToggleLang = async () => {
    const next: Lang = lang === 'ru' ? 'en' : 'ru';
    setLang(next);
    await api.saveSettings({ language: next });
  };

  if (error) {
    return (
      <div className="h-screen w-screen flex flex-col items-center justify-center bg-[#0c0f14] text-[#e6edf5] p-6 text-center">
        <div className="text-[18px] font-semibold text-rose-400">Ошибка подключения к локальному серверу знаний</div>
        <div className="text-[13px] text-[#8c9bb0] font-mono-tech mt-2">{error}</div>
        <button
          onClick={() => loadDashboard()}
          className="mt-4 px-4 py-2 rounded-md bg-[#e59a24] text-[#0c0f14] font-semibold text-[13px] cursor-pointer"
        >
          Повторить
        </button>
      </div>
    );
  }

  return (
    <Layout
      activeSection={section}
      onNavigate={setSection}
      activeProfile={dashboard?.active_profile || null}
      offlineMode={offlineMode}
      onToggleOffline={handleToggleOffline}
      lang={lang}
      onToggleLang={handleToggleLang}
      onOpenCommandPalette={() => setCmdOpen(true)}
    >
      {!dashboard ? (
        <div className="py-20 text-center text-[#7c8ca3] font-mono-tech">Инициализация SQLite FTS5 базы...</div>
      ) : (
        <>
          {section === 'dashboard' && (
            <DashboardPage
              data={dashboard}
              lang={lang}
              onNavigate={setSection}
              onOpenCommandPalette={() => setCmdOpen(true)}
              onOpenEntity={handleOpenEntity}
            />
          )}
          {section === 'search' && <SearchPage profileId={profileId} lang={lang} onOpenEntity={handleOpenEntity} />}
          {section === 'items' && <CatalogPage type="item" profileId={profileId} lang={lang} onOpenEntity={handleOpenEntity} />}
          {section === 'recipes' && <CatalogPage type="recipe" profileId={profileId} lang={lang} onOpenEntity={handleOpenEntity} />}
          {section === 'technologies' && <CatalogPage type="technology" profileId={profileId} lang={lang} onOpenEntity={handleOpenEntity} />}
          {section === 'buildings' && <CatalogPage type="building" profileId={profileId} lang={lang} onOpenEntity={handleOpenEntity} />}
          {section === 'fluids' && <CatalogPage type="fluid" profileId={profileId} lang={lang} onOpenEntity={handleOpenEntity} />}
          {section === 'explorer' && (
            <RecipeExplorerPage
              profileId={profileId}
              lang={lang}
              initialRoot={explorerRoot}
              onOpenEntity={handleOpenEntity}
            />
          )}
          {section === 'techtree' && (
            <TechTreePage profileId={profileId} lang={lang} onOpenEntity={handleOpenEntity} />
          )}
          {section === 'autofactory' && (
            <AutoFactoryPage
              profileId={profileId}
              lang={lang}
              initialItem={autoItem}
              onOpenEntity={handleOpenEntity}
            />
          )}
          {section === 'planner' && (
            <ProductionPlannerPage
              profileId={profileId}
              lang={lang}
              initialItem={plannerItem}
              onOpenEntity={handleOpenEntity}
              onOpenBlueprint={(recipe, rate) => {
                setBpSeed({ recipe, rate });
                setSection('blueprints');
              }}
              onOpenPowerGrid={(mw) => {
                setPowerMwSeed(mw);
                setSection('poweroil');
              }}
            />
          )}
          {section === 'plans' && (
            <SavedPlansPage
              profileId={profileId}
              lang={lang}
              onLoadInPlanner={(item) => {
                setPlannerItem(item);
                setSection('planner');
              }}
            />
          )}
          {section === 'poweroil' && (
            <PowerOilPage lang={lang} initialMw={powerMwSeed} />
          )}
          {section === 'optimizer' && (
            <ResourceOptimizerPage
              profileId={profileId}
              lang={lang}
              initialResource={optimizerItem}
              onOpenEntity={handleOpenEntity}
              onOpenInPlanner={(id) => {
                setPlannerItem(id);
                setSection('planner');
              }}
              onOpenInBlueprint={(recipe, rate, strategy) => {
                setBpSeed({ recipe, rate, strategy });
                setSection('blueprints');
              }}
            />
          )}
          {section === 'blueprints' && (
            <BlueprintGeneratorPage
              profileId={profileId}
              lang={lang}
              initialRecipe={bpSeed.recipe}
              initialRate={bpSeed.rate}
              initialStrategy={bpSeed.strategy}
            />
          )}
          {section === 'mods' && (
            <ModManagerPage
              profileId={profileId}
              lang={lang}
              offlineMode={offlineMode}
              onResynced={() => loadDashboard(profileId)}
            />
          )}
          {section === 'profiles' && (
            <ModProfilesPage
              profiles={dashboard.profiles}
              lang={lang}
              onChanged={(newId) => {
                setDrawerTarget(null);
                loadDashboard(newId);
              }}
            />
          )}
          {section === 'compare' && (
            <ModComparisonPage profiles={dashboard.profiles} lang={lang} onOpenEntity={handleOpenEntity} />
          )}
          {section === 'ai' && <AiAssistantPage profileId={profileId} lang={lang} onOpenEntity={handleOpenEntity} />}
          {section === 'settings' && (
            <SettingsPage profileId={profileId} lang={lang} onSettingsSaved={() => loadDashboard(profileId)} />
          )}
        </>
      )}

      <CommandPalette
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
        profileId={profileId}
        lang={lang}
        onSelectEntity={handleOpenEntity}
      />

      <DetailDrawer
        target={drawerTarget}
        profileId={profileId}
        lang={lang}
        onClose={() => setDrawerTarget(null)}
        onOpenEntity={handleOpenEntity}
        onOpenInExplorer={(id) => {
          setExplorerRoot(id);
          setDrawerTarget(null);
          setSection('explorer');
        }}
        onOpenInPlanner={(id) => {
          setPlannerItem(id);
          setDrawerTarget(null);
          setSection('planner');
        }}
        onOpenInOptimizer={(id) => {
          setOptimizerItem(id);
          setDrawerTarget(null);
          setSection('optimizer');
        }}
        onOpenInAutoFactory={(id) => {
          setAutoItem(id);
          setDrawerTarget(null);
          setSection('autofactory');
        }}
      />
    </Layout>
  );
}

export default App;
