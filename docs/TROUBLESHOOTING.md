# LifeTabs Troubleshooting Guide

## 1. History Isn't Appearing After Installing in Chrome
- **Cause**: LifeTabs requests `history` as an optional permission and never collects data until you approve collection in Onboarding.
- **Resolution**:
  1. Open the LifeTabs Dashboard (click the extension icon -> **Full Dashboard**).
  2. Complete Onboarding, select your initial import window (`7` to `365` days), check the consent confirmation, and approve Chrome's **Read browsing history** prompt.
  3. Check the Top Bar pill—if it reads **Paused**, click **Resume Capture** or enable collection in **Options -> Settings & Privacy**.

## 2. Only Some Domains or Pages Are Missing
- **Check Exclusions**: Open **Options -> Settings & Privacy -> Excluded Domains** to ensure the domain isn't listed.
- **Privacy Filters**: Incognito tabs, `chrome://` / `file://` URLs, and sensitive paths (`/login`, `/oauth`, `/checkout`, `/reset-password`) are automatically ignored by design.
- **Date Range Filter**: Verify the Top Bar date preset (`Today`, `7D`, `30D`, `All`) covers the visit timestamps.

## 3. Backup Import Skips Some Entries or Fails Validation
- **Malformed or Unsupported JSON**: Ensure you selected a file exported from LifeTabs Options (`version: "1.0.0"` or `"0.9.0"`). Scoped **My Memory** exports must be imported inside **My Memory -> Import Memories**, whereas full archives are restored from **Options -> Backup & Data Management**.
- **Skipped Unsafe Entries**: Any record using non-HTTP(S) links (`javascript:`, `data:`, `chrome:`, `file:`) or matching your domain exclusions is automatically omitted during import for safety (`skippedUnsafeCount` is displayed before and after confirmation).

## 4. Service Worker / Popup Shows Empty Tab Context
- **Active Tab Permission Scope**: Under MV3 `activeTab`, LifeTabs reads the active page URL/title only when you open the extension popup on a regular `http://` or `https://` tab. Browser system pages (`chrome://extensions`, Chrome Web Store pages, empty tabs) intentionally report unavailable tab context.

## 5. Large History Dataset Performance
- LifeTabs uses indexed Dexie range queries, keyset aggregate reconstruction, and bounded lazy intelligence catch-up (`1,000` visits per snapshot read) so dashboards remain responsive even above `50,000` visits. If counts look stale right after a large import or restore, refresh or run retention/rebuild via Options.

## 6. Resetting Data Safely
- **Reset Journey Only**: Available inside **My Journey** or **Options**—clears achievements/streaks/calendar while keeping browsing history and saved memories intact.
- **Reset Discover Only**: Available inside **Discover Settings**—clears discovery cards and feedback history while keeping history and memories intact.
- **Delete All Local Data**: Available in **Options -> Danger Zone**—permanently clears all IndexedDB tables and preferences. Export a JSON backup first if you wish to keep a copy.
