import {
  Compass,
  History,
  Pause,
  Play,
  RotateCcw,
  Settings,
} from 'lucide-react';
import { useState } from 'react';
import type {
  ExtensionSettings,
  JourneyDashboardData,
  JourneyProgressPeriod,
} from '../../types/lifetabs';
import { Button } from '../ui/Button';
import { Card, CardContent } from '../ui/Card';
import { Switch } from '../ui/Switch';
import { AchievementGallery } from './AchievementGallery';
import { AchievementUnlockBanner } from './AchievementUnlockBanner';
import { ExplorationCalendar } from './ExplorationCalendar';
import { JourneyOverviewCards } from './JourneyOverviewCards';
import { JourneyProgressAndSummaries } from './JourneyProgressAndSummaries';
import { JourneyTimeline } from './JourneyTimeline';
import { MilestonesPanel } from './MilestonesPanel';

interface MyJourneyViewProps {
  data: JourneyDashboardData | null;
  loading: boolean;
  settings: ExtensionSettings;
  selectedDayKey: string | null;
  onSelectDay: (dateKey: string | null) => void;
  onChangePeriod: (period: JourneyProgressPeriod) => void;
  onAcknowledgeNotifications: (ids: string[]) => void;
  onUpdateSettings: (partial: Partial<ExtensionSettings>) => Promise<void>;
  onResetJourneyStats: () => Promise<void>;
  onOpenSettings: () => void;
  onGoToToday: () => void;
}

export function MyJourneyView({
  data,
  loading,
  settings,
  selectedDayKey,
  onSelectDay,
  onChangePeriod,
  onAcknowledgeNotifications,
  onUpdateSettings,
  onResetJourneyStats,
  onOpenSettings,
  onGoToToday,
}: MyJourneyViewProps) {
  const [confirmReset, setConfirmReset] = useState(false);

  if (loading && !data) {
    return (
      <div className="space-y-5 animate-pulse" aria-label="Loading My Journey">
        <div className="h-20 rounded-xl border border-white/[0.06] bg-[#0E1017]" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
            <div key={i} className="h-24 rounded-xl border border-white/[0.06] bg-[#0E1017]" />
          ))}
        </div>
        <div className="h-72 rounded-xl border border-white/[0.06] bg-[#0E1017]" />
      </div>
    );
  }

  if (!data) {
    return (
      <Card>
        <CardContent className="p-10 text-center space-y-3">
          <Compass className="w-7 h-7 text-indigo-400 mx-auto" />
          <h1 className="text-base font-semibold text-zinc-100">My Journey Unavailable</h1>
          <p className="text-xs text-zinc-400">
            Unable to compute your local exploration journey right now.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Non-Shaming Streak Status */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-xl font-semibold tracking-tight text-zinc-100">My Journey</h1>
          <p className="text-xs text-zinc-400 leading-relaxed">{data.streak.statusMessage}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            onClick={() =>
              void onUpdateSettings({ journeyPaused: !settings.journeyPaused })
            }
          >
            {settings.journeyPaused ? (
              <>
                <Play className="w-3.5 h-3.5 text-emerald-400" />
                <span>Resume Journey</span>
              </>
            ) : (
              <>
                <Pause className="w-3.5 h-3.5 text-amber-300" />
                <span>Pause Journey</span>
              </>
            )}
          </Button>

          <Button variant="ghost" onClick={onOpenSettings}>
            <Settings className="w-3.5 h-3.5" />
            <span>Journey Preferences</span>
          </Button>
        </div>
      </div>

      {/* Achievement Celebration Banner */}
      <AchievementUnlockBanner
        achievements={data.newlyUnlockedAchievements}
        onAcknowledge={onAcknowledgeNotifications}
      />

      {/* Paused Journey Notice */}
      {data.isPaused && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200 flex items-center justify-between gap-4">
          <span>
            Journey tracking is paused. New achievements and streak updates are frozen without erasing your past progress.
          </span>
          <button
            type="button"
            onClick={() => void onUpdateSettings({ journeyPaused: false })}
            className="text-amber-100 font-medium hover:underline shrink-0"
          >
            Resume
          </button>
        </div>
      )}

      {/* Historical Import Exclusion Notice when only imported visits exist */}
      {data.hasImportedOnlyExcluded && (
        <Card>
          <CardContent className="p-6 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1 max-w-2xl">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-sky-400" />
                <h2 className="text-sm font-semibold text-zinc-100">
                  Imported History Excluded by Default
                </h2>
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed">
                {data.importedVisitsExcludedCount} imported historical visits are kept out of streaks and achievements so past browsing never creates artificial milestones. Continue browsing live or opt in to include historical imports below.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="primary"
                onClick={() =>
                  void onUpdateSettings({
                    includeImportedHistoryInJourney: true,
                    includeImportedHistoryInStreaks: true,
                  })
                }
              >
                Include Imported History
              </Button>
              <Button variant="secondary" onClick={onGoToToday}>
                View Today
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Empty State when zero visits & zero memories exist */}
      {!data.hasAnyHistory && !data.hasImportedOnlyExcluded ? (
        <Card>
          <CardContent className="p-10 text-center space-y-3 max-w-lg mx-auto">
            <Compass className="w-8 h-8 text-indigo-400 mx-auto" />
            <h2 className="text-base font-semibold text-zinc-100">
              Your Exploration Journey Starts Here
            </h2>
            <p className="text-xs text-zinc-400 leading-relaxed">
              As you browse topics across different websites or save pages into My Memory, LifeTabs privately builds your streak calendar, achievements, and personal milestones on this device.
            </p>
            <div className="pt-2">
              <Button variant="secondary" onClick={onGoToToday}>
                Go to Today Overview
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Overview Cards */}
          <JourneyOverviewCards overview={data.overview} streak={data.streak} />

          {/* Contribution Exploration Calendar */}
          <ExplorationCalendar
            days={data.calendarDays}
            earliestCapturedDateKey={data.earliestCapturedDateKey}
            selectedDayKey={selectedDayKey}
            onSelectDay={onSelectDay}
          />

          {/* Discovery Progress, Weekly/Monthly Summaries & Grounded Insights */}
          <JourneyProgressAndSummaries
            progressPeriod={data.progressPeriod}
            progressTrend={data.progressTrend}
            weeklySummaries={data.weeklySummaries}
            monthlySummaries={data.monthlySummaries}
            insights={data.insights}
            reducedMotion={settings.reducedMotion}
            onChangePeriod={onChangePeriod}
          />

          {/* Achievement Gallery */}
          <AchievementGallery achievements={data.achievements} />

          {/* Personal Milestones & Exploration Timeline */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            <div className="xl:col-span-5">
              <MilestonesPanel milestones={data.milestones} />
            </div>
            <div className="xl:col-span-7">
              <JourneyTimeline events={data.timelineEvents} />
            </div>
          </div>
        </>
      )}

      {/* Journey Privacy & Data Controls */}
      <Card>
        <CardContent className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">Journey Controls</h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Configure how historical imports, notifications, and journey resets behave locally
              </p>
            </div>

            {!confirmReset ? (
              <Button variant="secondary" onClick={() => setConfirmReset(true)}>
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Journey Statistics</span>
              </Button>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-zinc-300">
                  Reset streaks, milestones & badges? (History & memories stay intact)
                </span>
                <Button
                  variant="danger"
                  onClick={async () => {
                    await onResetJourneyStats();
                    setConfirmReset(false);
                  }}
                >
                  Confirm Reset
                </Button>
                <Button variant="ghost" onClick={() => setConfirmReset(false)}>
                  Cancel
                </Button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-white/[0.06]">
            <div className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.05] bg-[#11131B] p-3">
              <div>
                <p className="text-xs font-medium text-zinc-200">Achievement Banners</p>
                <p className="text-[11px] text-zinc-500">Show non-blocking unlock alerts</p>
              </div>
              <Switch
                checked={settings.journeyNotificationsEnabled}
                onCheckedChange={(v) =>
                  void onUpdateSettings({ journeyNotificationsEnabled: v })
                }
                ariaLabel="Toggle achievement unlock notifications"
              />
            </div>

            <div className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.05] bg-[#11131B] p-3">
              <div>
                <p className="text-xs font-medium text-zinc-200">Imported History in Journey</p>
                <p className="text-[11px] text-zinc-500">Include pre-import topics & badges</p>
              </div>
              <Switch
                checked={settings.includeImportedHistoryInJourney}
                onCheckedChange={(v) =>
                  void onUpdateSettings({ includeImportedHistoryInJourney: v })
                }
                ariaLabel="Include imported history in journey achievements"
              />
            </div>

            <div className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.05] bg-[#11131B] p-3">
              <div>
                <p className="text-xs font-medium text-zinc-200">Imported History in Streaks</p>
                <p className="text-[11px] text-zinc-500">Count imported days toward streaks</p>
              </div>
              <Switch
                checked={settings.includeImportedHistoryInStreaks}
                onCheckedChange={(v) =>
                  void onUpdateSettings({ includeImportedHistoryInStreaks: v })
                }
                ariaLabel="Include imported history in streaks"
              />
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
