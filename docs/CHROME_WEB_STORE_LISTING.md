# Chrome Web Store Listing & Store Submission Guide

## Listing Metadata
- **Extension Name**: LifeTabs
- **Short Description (<= 132 chars)**:
  `Your digital life, beautifully understood. Local-first browsing analytics, personal memory library, knowledge graph & offline AI.`
- **Category**: Productivity
- **Primary Language**: English

## Detailed Store Description
LifeTabs turns everyday browser activity into a calm, private, deeply understandable personal knowledge hub—stored 100% locally inside your browser with zero mandatory accounts, servers, or cloud tracking.

**What You Can Do With LifeTabs**
- **Today Command Center**: Explore daily visits, unique sites, hourly & daily activity timelines, 15-category breakdowns, website detail drawers, and data-backed observations across customizable date ranges.
- **Local Intelligence & Smart Categorization**: Understand your evolving themes (`Artificial Intelligence`, `Programming`, `Finance`, `Education`, and more) with offline rule-based categorization, canonical topic extraction, exploration breadth metrics, and one-click manual overrides.
- **My Memory**: Save, pin, tag, annotate, and organize important pages into custom collections with instant local search, related memory links, and forgotten-gem rediscovery shelves.
- **My Universe**: Visualize connections between your interests, topics, domains, and saved memories in an interactive 2D force-directed knowledge graph with Focus Mode and an accessible directory table.
- **My Journey**: Track calm, non-manipulative exploration streaks, monthly activity calendars, personal milestones, and achievements without raw screen-time pressure.
- **Discover**: Surface weekly & monthly intelligence reports, rising themes, rediscovery suggestions, and connected interests—fully tuned by your local feedback.
- **LifeTabs AI**: Ask natural-language questions about your browsing history and saved memories offline inside your browser, with verified clickable sources.
- **Complete Portability & Control**: Pause capture anytime, exclude sensitive domains, configure local retention windows, and export or restore full validated JSON backups (`Merge` or `Replace`).

**Privacy by Architecture**
- Zero external analytics, crash beacons, or background history uploads.
- Sensitive tokens, credentials, fragments, and login/checkout paths are stripped automatically before storage.
- Works offline by default—including LifeTabs AI. Optional cloud synthesis stays disabled unless explicitly enabled by you.

## Chrome Web Store Permission Justifications
| Field | Justification for CWS Reviewer Form |
|---|---|
| **Single Purpose Description** | LifeTabs helps users locally organize, search, and visualize their browsing history, saved memories, and topic interests entirely within the browser. |
| `history` *(Optional Permission)* | Requested only after explicit user consent in Onboarding to import chosen days of local browser history, synchronize newly visited pages while collection is active, and remove deleted URLs locally. |
| `activeTab` | Reads the current tab's URL and title strictly when the user clicks the LifeTabs toolbar popup so they can see its category or save it to My Memory without broad tab-tracking permissions. |
| `storage` | Persists user extension preferences, excluded domains, consent status, and local runtime flags using Chrome's local/session storage APIs. |
| `alarms` | Schedules periodic local maintenance (automatic history retention pruning and Discover cache refreshes) across service worker restarts. |
| `idle` | Detects browser idle/locked state so live capture status indicators accurately reflect inactive periods. |

## Data Safety & Privacy Disclosure Summary
- **Does LifeTabs collect browsing history?** Only locally inside the user's browser (`IndexedDB`) after explicit user consent and optional `history` permission approval. Zero browsing history is collected or transmitted to developer servers.
- **Does LifeTabs sell or transfer user data to third parties?** No.
- **Account required?** No.
- **Privacy Policy URL *(Replace before upload)***: `https://example.com/lifetabs/privacy-policy`
- **Support URL *(Replace before upload)***: `https://example.com/lifetabs/support`

## Store Visual Asset Checklist (`Pending Capture in Live Chrome`)
> Note: Capture these screenshots from the unpacked `dist/` build running in desktop Chrome prior to CWS upload:
1. `1280×800` — **Today Dashboard** (dark theme, overview cards, hourly activity chart, category breakdown)
2. `1280×800` — **My Universe** (interactive D3 knowledge graph with node detail inspector open)
3. `1280×800` — **My Memory & Detail Drawer** (saved cards, tags, personal notes, rediscovery shelf)
4. `1280×800` — **LifeTabs AI** (offline natural-language query with verified source cards)
5. `1280×800` — **My Journey & Discover** (exploration calendar heatmap & weekly intelligence report)
6. `440×280` & `1400×560` — **Promotional Tiles** matching `#0B0E14` / `#6366F1` palette
