# LifeTabs

**Your digital life, beautifully understood.**

LifeTabs is a local-first, privacy-first Google Chrome Extension (Manifest V3) that transforms everyday browser history into a calm, searchable, visual personal knowledge base—stored 100% locally in your browser with zero mandatory accounts or remote servers.

## Core Features (v1.0.0)
- **Today Dashboard**: Daily overview metrics, local-timezone period comparisons (`Today`, `Yesterday`, `7D`, `30D`, `90D`, `All`, `Custom`), interactive Recharts hourly/daily activity timelines, 15-category distribution, top websites with detail drawers, paginated activity feed, and data-backed observations.
- **Local Intelligence & Smart Categorization**: 100% offline multi-signal classification across 15 categories, canonical topic extraction, synonym merging, recurring/emerging/declining interest analysis, exploration breadth metrics, and manual domain/topic overrides.
- **My Memory**: Deduplicated personal knowledge base (`&normalizedUrl`), pinning, rich personal notes, custom tags with rename/merge support, collections, weighted related memories, rediscovery shelves, and scoped JSON export/import.
- **My Universe**: Interactive 2D D3.js (`d3-force`, `d3-zoom`, `d3-drag`) visual knowledge graph linking categories, topics, domains, pages, and saved memories with Focus Mode isolation, search, threshold filters, and an accessible directory table view.
- **My Journey**: Non-manipulative exploration streaks, `0–4` monthly Exploration Calendar, 18 rule-driven achievements, personal milestones, timeline events, weekly/monthly summaries, and full reset/pause controls.
- **Discover**: Offline personalized discoveries (`Trending Topics`, `New Discoveries`, `Rediscover`, `Connected Interests`), expandable numeric evidence panels, inline feedback tuning, and navigable Weekly & Monthly Intelligence Reports.
- **LifeTabs AI**: Offline-first personal browsing assistant (`LocalAssistantProvider`) supporting 11 query intents, multi-turn follow-ups, verified citations, and data-grounded suggested questions—plus an explicit opt-in optional cloud mode with zero bundled API keys.
- **Extension Popup (`380×520`) & New Tab**: Quick active-tab capture/summary, pause/resume toggle, quiet New Tab mode toggle (`newTabEnabled`), live clock, and instant memory search.
- **Full Backup Export & Restore**: Zod-validated full JSON archive export and safe **Merge** or **Replace** restore with URL/domain privacy sanitization.

## Technology Stack
- Chrome Extension Manifest V3 · React 19 · TypeScript (strict) · Vite 8
- Tailwind CSS v4 · shadcn/ui-inspired primitives · Framer Motion (`motion`) · Lucide Icons
- Recharts · D3.js · Dexie.js (IndexedDB v9) · Zustand · Zod · Vitest

## Development & Preview
```bash
npm install
npm run dev
```
Outside Chrome, LifeTabs runs in **Preview Mode** (`PreviewBrowserDataProvider`) with deterministic sample data and a surface switcher (`Dashboard`, `Extension Popup`, `New Tab`, `Options`).

## Testing & Verification
```bash
npm test       # Vitest unit, Dexie integration, backup, security & 50k scaling tests
npm run lint   # TypeScript strict type-checking (tsc --noEmit)
npm run build  # Extension UI + standalone MV3 service worker build -> dist/
```

## Loading Unpacked in Google Chrome
1. Run `npm run build` to produce the self-contained `dist/` bundle.
2. Open `chrome://extensions` in Google Chrome.
3. Enable **Developer mode** in the top-right corner.
4. Click **Load unpacked** and select the `dist/` directory.

## Privacy & Permissions
All browsing history, topics, memories, notes, journey progress, discoveries, and conversations remain stored locally in IndexedDB and `chrome.storage.local`. History access uses Manifest V3 `optional_permissions` (`history`) requested only on explicit consent, alongside least-privilege `activeTab`, `storage`, `alarms`, and `idle`. See `docs/PRIVACY_AND_PERMISSIONS.md` and `docs/SECURITY_AUDIT.md` for details.
