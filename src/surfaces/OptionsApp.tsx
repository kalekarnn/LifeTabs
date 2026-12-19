import { LayoutDashboard } from 'lucide-react';
import { useEffect } from 'react';
import { SettingsView } from '../components/options/SettingsView';
import { BrandMark } from '../components/shared/BrandMark';
import { getBrowserDataProvider } from '../services/browser';
import { useAppStore } from '../store/useAppStore';

export function OptionsApp() {
  const {
    mode,
    settings,
    discoverData,
    assistantWorkspace,
    hydrate,
    loadDiscoverDashboard,
    loadAssistantWorkspace,
    updateSettings,
    updateDiscoveryPreferences,
    clearDiscoveryHistory,
    updateAssistantSettings,
    clearAssistantConversations,
    exportData,
    validateBackupImport,
    importData,
    clearData,
  } = useAppStore();

  useEffect(() => {
    void hydrate();
    void loadDiscoverDashboard();
    void loadAssistantWorkspace();
  }, [hydrate, loadDiscoverDashboard, loadAssistantWorkspace]);

  const provider = getBrowserDataProvider();

  return (
    <div className="min-h-screen bg-[#090A0F] text-zinc-100">
      <header className="h-16 px-8 border-b border-white/[0.07] flex items-center justify-between">
        <div className="flex items-center gap-3">
          <BrandMark size={24} />
          <span className="text-sm font-semibold text-zinc-100">LifeTabs Options</span>
        </div>

        <button
          type="button"
          onClick={() => void provider.openExtensionPage('dashboard')}
          className="h-9 px-3.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.11] border border-white/[0.08] text-xs font-medium text-zinc-100 inline-flex items-center gap-2 transition-colors"
        >
          <LayoutDashboard className="w-3.5 h-3.5 text-indigo-400" />
          <span>Open Dashboard</span>
        </button>
      </header>

      <main className="max-w-4xl mx-auto px-6 py-8">
        <SettingsView
          mode={mode}
          settings={settings}
          discoveryPreferences={discoverData?.preferences}
          assistantSettings={assistantWorkspace?.settings}
          onUpdateSettings={updateSettings}
          onUpdateDiscoveryPreferences={updateDiscoveryPreferences}
          onClearDiscoveryHistory={clearDiscoveryHistory}
          onUpdateAssistantSettings={updateAssistantSettings}
          onClearAssistantConversations={clearAssistantConversations}
          onExportData={exportData}
          onValidateBackup={validateBackupImport}
          onImportData={importData}
          onClearData={clearData}
        />
      </main>
    </div>
  );
}
