# LifeTabs — Product Requirements Summary

**Tagline:** Your digital life, beautifully understood.

## Core Pillars (v1.0.0)
1. **Daily Digital Dashboard (`Today`)**: Personal command center displaying daily visits, unique domains, top websites, 15-category distribution, Recharts hourly/daily timelines, grounded insights, and local intelligence interest trends.
2. **Searchable Browsing Memory (`My Memory`)**: Deduplicated saved pages, personal notes, custom tags, collections, weighted related memories, rediscovery shelves, and New Tab memory search.
3. **Visual Knowledge Universe (`My Universe`)**: Interactive 2D D3 force-directed graph connecting categories, topics, domains, pages, and saved memories with Focus Mode, filters, and an accessible directory table.
4. **Digital Growth (`My Journey`)**: Non-manipulative qualifying exploration streaks, monthly calendar heatmap, 18 achievements, personal milestones, and weekly/monthly summaries without raw screen-time pressure.
5. **Weekly Intelligence (`Discover`)**: Evidence-backed trending topics, new discoveries, rediscovery prompts, connected interests, feedback-weighted ranking, and Weekly/Monthly Intelligence Reports.
6. **Personal Browsing Assistant (`LifeTabs AI`)**: Offline-first conversational recall across 11 intents with verified source citations and explicit opt-in optional cloud synthesis.
7. **Privacy, Backup & Recovery (`Settings & Options`)**: Optional `history` permission consent, domain exclusions, retention controls, full validated JSON backup export & restore (`merge` or `replace`), and complete local deletion.

## Guiding Principles
- **Local-First**: Zero mandatory accounts, backends, or cloud databases. IndexedDB (`LifeTabsDB` v9) is the primary store.
- **Privacy-First**: Least-privilege MV3 permissions (`optional_permissions: ["history"]`, `activeTab`, `storage`, `alarms`, `idle`), URL credential/token stripping, domain exclusions, and full transparency.
- **AI Optional**: Works 100% offline with deterministic local rules and NLP retrieval; optional cloud synthesis is disabled by default with zero bundled API keys.
