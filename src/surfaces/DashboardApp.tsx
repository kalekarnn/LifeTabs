import { AlertTriangle, RefreshCw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { AssistantView } from '../components/assistant/AssistantView';
import { ClassificationReviewModal } from '../components/dashboard/ClassificationReviewModal';
import { Sidebar } from '../components/dashboard/Sidebar';
import { TodayView } from '../components/dashboard/TodayView';
import { TopBar } from '../components/dashboard/TopBar';
import { WebsiteDetailDrawer } from '../components/dashboard/WebsiteDetailDrawer';
import { DiscoverView } from '../components/discover/DiscoverView';
import { MemoryDetailDrawer } from '../components/memory/MemoryDetailDrawer';
import { MyMemoryView } from '../components/memory/MyMemoryView';
import { TagManagerModal } from '../components/memory/TagManagerModal';
import { MyJourneyView } from '../components/journey/MyJourneyView';
import { HistoryOnboarding } from '../components/onboarding/HistoryOnboarding';
import { SettingsView } from '../components/options/SettingsView';
import { UniversePage } from '../components/universe/UniversePage';
import { useAppStore } from '../store/useAppStore';

export function DashboardApp() {
  const {
    mode,
    activeRoute,
    dateFilter,
    searchQuery,
    selectedCategoryId,
    selectedDomainFilter,
    selectedTopicId,
    domainSortBy,
    selectedDomainDetail,
    loadingDomainDetail,
    activityPage,
    loadingActivity,
    snapshot,
    settings,
    collectionStatus,
    hasHistoryPermission,
    loading,
    syncing,
    importProgress,
    statusNotice,
    error,
    setRoute,
    setDateFilter,
    setSearchQuery,
    setSelectedCategoryId,
    setSelectedDomainFilter,
    setSelectedTopicId,
    setDomainSortBy,
    openDomainDetail,
    closeDomainDetail,
    updateDomainCategory,
    resetDomainOverride,
    setDomainIntelligenceExcluded,
    addCustomTopicForDomain,
    removeTopicForDomain,
    renameTopic,
    toggleTopicImportant,
    reprocessIntelligence,
    loadActivityPage,
    memoryQuery,
    memoryResult,
    loadingMemories,
    selectedMemoryDetail,
    loadingMemoryDetail,
    memoryRediscovery,
    memoryTags,
    memoryCollections,
    setMemoryQuery,
    resetMemoryFilters,
    loadMemoriesPage,
    loadMemorySupportData,
    openMemoryDetail,
    closeMemoryDetail,
    saveMemory,
    togglePinMemory,
    unsaveMemory,
    deleteMemoryPermanently,
    saveMemoryNote,
    deleteMemoryNote,
    addTagToMemory,
    removeTagFromMemory,
    renameMemoryTag,
    deleteUnusedMemoryTag,
    createMemoryCollection,
    toggleMemoryCollection,
    exportMemoriesJson,
    importMemoriesJson,
    universeFilter,
    universeGraph,
    loadingUniverse,
    selectedUniverseNodeId,
    selectedUniverseNodeDetail,
    loadingUniverseDetail,
    hoveredUniverseNodeId,
    universeFocusNodeId,
    universeViewMode,
    loadUniverseGraph,
    setUniverseFilter,
    resetUniverseFilters,
    selectUniverseNode,
    setUniverseFocusNode,
    setHoveredUniverseNode,
    setUniverseViewMode,
    journeyData,
    loadingJourney,
    selectedJourneyDayKey,
    loadJourneyDashboard,
    setJourneyPeriod,
    setSelectedJourneyDayKey,
    acknowledgeJourneyNotifications,
    resetJourneyStats,
    discoverData,
    loadingDiscover,
    selectedDiscoverWeekKey,
    selectedDiscoverMonthKey,
    loadDiscoverDashboard,
    submitDiscoveryFeedback,
    markDiscoveriesRead,
    updateDiscoveryPreferences,
    clearDiscoveryHistory,
    setSelectedDiscoverWeekKey,
    setSelectedDiscoverMonthKey,
    assistantWorkspace,
    loadingAssistant,
    askingAssistant,
    streamingAssistantText,
    streamingAssistantLabel,
    assistantError,
    loadAssistantWorkspace,
    selectAssistantConversation,
    createAssistantConversation,
    renameAssistantConversation,
    deleteAssistantConversation,
    clearAssistantConversations,
    askAssistant,
    cancelAssistantRequest,
    regenerateAssistantAnswer,
    updateAssistantSettings,
    dismissAssistantSuggestion,
    clearStatusNotice,
    hydrate,
    subscribeUpdates,
    requestHistoryPermission,
    startInitialImport,
    cancelImport,
    syncHistory,
    updateSettings,
    toggleTrackingPause,
    clearData,
    exportData,
    validateBackupImport,
    importData,
  } = useAppStore();

  const [manualOnboardingOpen, setManualOnboardingOpen] = useState(false);
  const [reviewModalOpen, setReviewModalOpen] = useState(false);
  const [tagManagerOpen, setTagManagerOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const firstSearchEffect = useRef(true);

  useEffect(() => {
    void hydrate();
    return subscribeUpdates();
  }, [hydrate, subscribeUpdates]);

  // Load My Memory workspace when navigating to 'memory'
  useEffect(() => {
    if (activeRoute === 'memory' && settings.consentGranted) {
      void Promise.all([loadMemoriesPage(true), loadMemorySupportData()]);
    }
  }, [activeRoute, settings.consentGranted, loadMemoriesPage, loadMemorySupportData]);

  // Load My Universe knowledge graph when navigating to 'universe'
  useEffect(() => {
    if (activeRoute === 'universe' && settings.consentGranted) {
      void loadUniverseGraph();
    }
  }, [activeRoute, settings.consentGranted, loadUniverseGraph]);

  // Load My Journey exploration growth dashboard when navigating to 'journey'
  useEffect(() => {
    if (activeRoute === 'journey' && settings.consentGranted) {
      void loadJourneyDashboard();
    }
  }, [activeRoute, settings.consentGranted, loadJourneyDashboard]);

  // Load Discover intelligence feed when navigating to 'discover' or 'settings'
  useEffect(() => {
    if ((activeRoute === 'discover' || activeRoute === 'settings') && settings.consentGranted) {
      void loadDiscoverDashboard();
    }
  }, [activeRoute, settings.consentGranted, loadDiscoverDashboard]);

  // Load LifeTabs AI workspace when navigating to 'assistant' or 'settings'
  useEffect(() => {
    if ((activeRoute === 'assistant' || activeRoute === 'settings') && settings.consentGranted) {
      void loadAssistantWorkspace();
    }
  }, [activeRoute, settings.consentGranted, loadAssistantWorkspace]);

  // Debounced activity query on search input changes
  useEffect(() => {
    if (firstSearchEffect.current) {
      firstSearchEffect.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      void loadActivityPage(true);
    }, 200);
    return () => window.clearTimeout(timer);
  }, [searchQuery, loadActivityPage]);

  const showOnboarding =
    manualOnboardingOpen || (!loading && !settings.consentGranted);

  if (showOnboarding) {
    return (
      <HistoryOnboarding
        mode={mode}
        hasPermission={hasHistoryPermission}
        defaultImportDays={settings.importRangeDays}
        syncing={syncing}
        importProgress={importProgress}
        error={error}
        onRequestPermission={requestHistoryPermission}
        onStartImport={async (days) => {
          const ok = await startInitialImport(days);
          if (ok) {
            setManualOnboardingOpen(false);
          }
          return ok;
        }}
        onCancelImport={cancelImport}
        onSkipToDashboard={
          settings.consentGranted || mode === 'preview'
            ? () => setManualOnboardingOpen(false)
            : undefined
        }
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#090A0F] text-zinc-100 flex">
      <Sidebar
        activeRoute={activeRoute}
        onSelectRoute={setRoute}
        mode={mode}
        collectionEnabled={settings.collectionEnabled}
        trackingPaused={settings.trackingPaused}
        onTogglePause={() => void toggleTrackingPause()}
        totalVisits={snapshot?.totalStoredVisitsCount ?? 0}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col relative">
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-72 opacity-40"
          style={{
            background:
              'radial-gradient(60% 100% at 50% 0%, rgba(99, 102, 241, 0.14) 0%, rgba(9, 10, 15, 0) 100%)',
          }}
          aria-hidden="true"
        />

        <TopBar
          activeRoute={activeRoute}
          dateFilter={dateFilter}
          onChangeDateFilter={(next) => void setDateFilter(next)}
          searchQuery={searchQuery}
          onChangeSearch={setSearchQuery}
          collectionStatus={collectionStatus}
          lastSyncedAt={snapshot?.syncState.lastSuccessfulSyncTimestamp ?? 0}
          syncing={syncing}
          onSync={() => void syncHistory()}
          onOpenSettings={() => setRoute('settings')}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
        />

        <main className="flex-1 px-6 lg:px-8 py-6 max-w-[1360px] w-full mx-auto relative z-10">
          {error && (
            <div className="mb-5 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-300 flex items-center justify-between gap-4">
              <span>{error}</span>
              <button
                type="button"
                onClick={() => void hydrate()}
                className="px-2.5 py-1 rounded bg-red-500/20 hover:bg-red-500/30 text-red-100 font-medium inline-flex items-center gap-1.5 shrink-0"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Retry</span>
              </button>
            </div>
          )}

          {statusNotice && (
            <div className="mb-5 rounded-lg border border-indigo-500/30 bg-indigo-500/10 px-4 py-2.5 text-xs text-indigo-200 flex items-center justify-between gap-4">
              <span>{statusNotice}</span>
              <button
                type="button"
                onClick={clearStatusNotice}
                className="text-indigo-300 hover:text-white text-[11px] font-medium"
              >
                Dismiss
              </button>
            </div>
          )}

          {loading && !snapshot ? (
            <div className="space-y-5 animate-pulse">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <div
                    key={i}
                    className="h-24 rounded-xl border border-white/[0.06] bg-[#0E1017]"
                  />
                ))}
              </div>
              <div className="h-72 rounded-xl border border-white/[0.06] bg-[#0E1017]" />
            </div>
          ) : !snapshot && error ? (
            <div className="rounded-xl border border-red-500/25 bg-[#0E1017] p-10 text-center max-w-lg mx-auto mt-8 space-y-4">
              <div className="w-10 h-10 rounded-lg bg-red-500/10 border border-red-500/25 flex items-center justify-center mx-auto">
                <AlertTriangle className="w-5 h-5 text-red-400" />
              </div>
              <h1 className="text-base font-semibold text-zinc-100">
                Unable to load local analytics
              </h1>
              <p className="text-xs text-zinc-400 leading-relaxed">{error}</p>
              <button
                type="button"
                onClick={() => void hydrate()}
                className="h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium inline-flex items-center gap-2 transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry Connection</span>
              </button>
            </div>
          ) : snapshot ? (
            <>
              {activeRoute === 'today' && (
                <TodayView
                  snapshot={snapshot}
                  searchQuery={searchQuery}
                  selectedCategoryId={selectedCategoryId}
                  selectedDomainFilter={selectedDomainFilter}
                  selectedTopicId={selectedTopicId}
                  domainSortBy={domainSortBy}
                  activityPage={activityPage}
                  loadingActivity={loadingActivity}
                  importProgress={importProgress}
                  reducedMotion={settings.reducedMotion}
                  syncing={syncing}
                  onSync={() => void syncHistory()}
                  onRequestPermission={requestHistoryPermission}
                  onOpenOnboarding={() => setManualOnboardingOpen(true)}
                  onChangeDateFilter={(next) => void setDateFilter(next)}
                  onSelectCategory={(catId) => void setSelectedCategoryId(catId)}
                  onSelectTopic={(topicId) => void setSelectedTopicId(topicId)}
                  onToggleTopicImportant={(tid, imp) => void toggleTopicImportant(tid, imp)}
                  onOpenClassificationReview={() => setReviewModalOpen(true)}
                  onClearDomainFilter={() => void setSelectedDomainFilter(null)}
                  onClearSearch={() => setSearchQuery('')}
                  onChangeDomainSort={setDomainSortBy}
                  onOpenDomainDetail={(dom) => void openDomainDetail(dom)}
                  onLoadMoreActivity={() => void loadActivityPage(false)}
                  onSaveToMemory={(visit) =>
                    void saveMemory({
                      normalizedUrl: visit.normalizedUrl,
                      url: visit.url,
                      title: visit.title,
                      domain: visit.domain,
                      categoryId: visit.categoryId,
                      topicIds: visit.topicIds,
                      firstVisitedAt: visit.visitTime,
                      lastVisitedAt: visit.visitTime,
                      visitKey: visit.visitKey,
                    })
                  }
                  onOpenMemoryDetail={(normUrl) => void openMemoryDetail(normUrl)}
                />
              )}
              {activeRoute === 'memory' && (
                <MyMemoryView
                  query={memoryQuery}
                  result={memoryResult}
                  loading={loadingMemories}
                  rediscovery={memoryRediscovery}
                  tags={memoryTags}
                  collections={memoryCollections}
                  intelligence={snapshot.intelligence}
                  topDomains={snapshot.topDomains}
                  onChangeQuery={setMemoryQuery}
                  onResetFilters={resetMemoryFilters}
                  onLoadMore={() => loadMemoriesPage(false)}
                  onOpenDetail={openMemoryDetail}
                  onSaveMemory={saveMemory}
                  onTogglePin={togglePinMemory}
                  onOpenTagManager={() => setTagManagerOpen(true)}
                  onGoToToday={() => setRoute('today')}
                />
              )}
              {activeRoute === 'universe' && (
                <UniversePage
                  graph={universeGraph}
                  loading={loadingUniverse}
                  filter={universeFilter}
                  selectedNodeId={selectedUniverseNodeId}
                  selectedNodeDetail={selectedUniverseNodeDetail}
                  loadingDetail={loadingUniverseDetail}
                  hoveredNodeId={hoveredUniverseNodeId}
                  focusNodeId={universeFocusNodeId}
                  viewMode={universeViewMode}
                  reducedMotion={settings.reducedMotion}
                  totalStoredVisitsCount={snapshot.totalStoredVisitsCount}
                  onChangeFilter={(partial) => void setUniverseFilter(partial, true)}
                  onResetFilters={() => void resetUniverseFilters()}
                  onSelectNode={(nodeId) => void selectUniverseNode(nodeId)}
                  onHoverNode={setHoveredUniverseNode}
                  onSetFocusNode={setUniverseFocusNode}
                  onChangeViewMode={setUniverseViewMode}
                  onOpenMemoryDetail={(normUrl) => void openMemoryDetail(normUrl)}
                  onOpenDomainDetail={(dom) => void openDomainDetail(dom)}
                  onGoToToday={() => setRoute('today')}
                />
              )}
              {activeRoute === 'journey' && (
                <MyJourneyView
                  data={journeyData}
                  loading={loadingJourney}
                  settings={settings}
                  selectedDayKey={selectedJourneyDayKey}
                  onSelectDay={setSelectedJourneyDayKey}
                  onChangePeriod={(p) => void setJourneyPeriod(p)}
                  onAcknowledgeNotifications={(ids) => void acknowledgeJourneyNotifications(ids)}
                  onUpdateSettings={updateSettings}
                  onResetJourneyStats={resetJourneyStats}
                  onOpenSettings={() => setRoute('settings')}
                  onGoToToday={() => setRoute('today')}
                />
              )}
              {activeRoute === 'discover' && (
                <DiscoverView
                  data={discoverData}
                  loading={loadingDiscover}
                  selectedWeekKey={selectedDiscoverWeekKey}
                  selectedMonthKey={selectedDiscoverMonthKey}
                  onSelectWeekKey={setSelectedDiscoverWeekKey}
                  onSelectMonthKey={setSelectedDiscoverMonthKey}
                  onRefresh={() => void loadDiscoverDashboard(true)}
                  onMarkRead={(ids) => void markDiscoveriesRead(ids)}
                  onFeedback={(id, fb) => void submitDiscoveryFeedback(id, fb)}
                  onUpdatePreferences={updateDiscoveryPreferences}
                  onClearDiscoveryHistory={clearDiscoveryHistory}
                  onSaveToMemory={saveMemory}
                  onOpenMemoryDetail={(normUrl) => void openMemoryDetail(normUrl)}
                  onExploreTopic={(topicId) => {
                    void setSelectedTopicId(topicId);
                    void setDateFilter({ preset: '30d' });
                    setRoute('today');
                  }}
                  onExploreCategory={(categoryId) => {
                    void setSelectedCategoryId(categoryId);
                    void setDateFilter({ preset: '30d' });
                    setRoute('today');
                  }}
                  onGoToToday={() => setRoute('today')}
                />
              )}
              {activeRoute === 'assistant' && (
                <AssistantView
                  workspace={assistantWorkspace}
                  loading={loadingAssistant}
                  asking={askingAssistant}
                  streamingText={streamingAssistantText}
                  streamingLabel={streamingAssistantLabel}
                  error={assistantError}
                  onSelectConversation={(cid) => void selectAssistantConversation(cid)}
                  onCreateConversation={() => void createAssistantConversation()}
                  onRenameConversation={(cid, title) =>
                    void renameAssistantConversation(cid, title)
                  }
                  onDeleteConversation={(cid) => void deleteAssistantConversation(cid)}
                  onClearConversations={clearAssistantConversations}
                  onAsk={askAssistant}
                  onCancel={cancelAssistantRequest}
                  onRegenerate={regenerateAssistantAnswer}
                  onUpdateSettings={updateAssistantSettings}
                  onDismissSuggestion={(sid) => void dismissAssistantSuggestion(sid)}
                  onOpenMemoryDetail={(normUrl) => void openMemoryDetail(normUrl)}
                  onSaveMemory={(inp) => void saveMemory(inp)}
                  onGoToToday={() => setRoute('today')}
                  reducedMotion={settings.reducedMotion}
                />
              )}
              {activeRoute === 'settings' && (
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
              )}
            </>
          ) : null}
        </main>
      </div>

      <WebsiteDetailDrawer
        detail={selectedDomainDetail}
        loading={loadingDomainDetail}
        onClose={closeDomainDetail}
        onUpdateCategory={updateDomainCategory}
        onResetOverride={resetDomainOverride}
        onToggleExclude={setDomainIntelligenceExcluded}
        onAddCustomTopic={addCustomTopicForDomain}
        onRemoveTopic={removeTopicForDomain}
        onToggleTopicImportant={toggleTopicImportant}
        onFilterActivityByDomain={(dom) => void setSelectedDomainFilter(dom)}
      />

      <MemoryDetailDrawer
        detail={selectedMemoryDetail}
        loading={loadingMemoryDetail}
        availableTags={memoryTags}
        collections={memoryCollections}
        onClose={closeMemoryDetail}
        onSaveMemory={saveMemory}
        onTogglePin={togglePinMemory}
        onUnsaveMemory={unsaveMemory}
        onDeleteMemoryPermanently={deleteMemoryPermanently}
        onSaveNote={saveMemoryNote}
        onDeleteNote={deleteMemoryNote}
        onAddTag={addTagToMemory}
        onRemoveTag={removeTagFromMemory}
        onToggleCollection={toggleMemoryCollection}
        onCreateCollection={createMemoryCollection}
        onOpenRelated={openMemoryDetail}
      />

      <TagManagerModal
        open={tagManagerOpen}
        tags={memoryTags}
        collections={memoryCollections}
        onClose={() => setTagManagerOpen(false)}
        onRenameTag={renameMemoryTag}
        onDeleteUnusedTag={deleteUnusedMemoryTag}
        onCreateCollection={createMemoryCollection}
        onExportMemories={exportMemoriesJson}
        onImportMemories={importMemoriesJson}
      />

      {snapshot && (
        <ClassificationReviewModal
          open={reviewModalOpen}
          intelligence={snapshot.intelligence}
          onClose={() => setReviewModalOpen(false)}
          onUpdateDomainCategory={updateDomainCategory}
          onResetDomainOverride={resetDomainOverride}
          onToggleExcludeDomain={setDomainIntelligenceExcluded}
          onAddCustomTopic={addCustomTopicForDomain}
          onRemoveTopic={removeTopicForDomain}
          onRenameTopic={renameTopic}
          onToggleTopicImportant={toggleTopicImportant}
          onReprocessAll={reprocessIntelligence}
        />
      )}
    </div>
  );
}
