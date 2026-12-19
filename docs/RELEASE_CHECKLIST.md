# LifeTabs v1.0.0 — Chrome Web Store Release Checklist

## 1. Version & Manifest V3 Compliance
- [x] `package.json` version matches `public/manifest.json` version (`1.0.0`)
- [x] `manifest_version: 3` with `minimum_chrome_version: "116"`
- [x] Least-privilege permissions: `storage`, `alarms`, `activeTab`, `idle`; `history` moved to `optional_permissions`
- [x] Broad `tabs`, `webNavigation`, `<all_urls>`, and `host_permissions` omitted
- [x] Strict MV3 `content_security_policy` (`script-src 'self'; object-src 'self'`)
- [x] All HTML entry points (`popup.html`, `options.html`, `newtab.html`, `dashboard.html`, `index.html`) include `<meta name="description">`
- [x] Extension icons present (`icons/icon-16.png`, `icons/icon-32.png`, `icons/icon-48.png`, `icons/icon-128.png`)

## 2. Security, Privacy & Data Integrity
- [x] All external `<a href>` links across UI surfaces validate strictly via `isSafeHttpUrl()` (`http:` / `https:`) with `rel="noopener noreferrer"`
- [x] URL processing strips embedded credentials, URL fragments, tracking parameters, and expanded sensitive tokens/credentials (`bearer`, `oauth_token`, `client_secret`, `private_key`, `otp`, `pin`, `ssn`, `csrf`, `magic_link`, etc.)
- [x] MV3 service worker registers both `onInstalled` and `onStartup`, uses idempotent alarm creation, dynamically binds `chrome.history` listeners when optional permission is granted, and rejects runtime IPC messages where `sender?.id !== chrome.runtime.id`
- [x] Zero hardcoded API keys, zero automatic cloud uploads, zero remote scripts, and `build.sourcemap: false` enabled across Vite configs
- [x] Full JSON backup export & validated import (`merge` and `replace` modes) implemented with `PreviewBrowserDataProvider` parity

## 3. Automated Quality Verification
- [x] `npm test` (`vitest run --fileParallelism=false`) — verified passing across all unit, Dexie v9 integration, migration, service worker, backup, URL security, and 50,000-visit scale suites
- [x] `npm run lint` (`tsc --noEmit`) — verified zero TypeScript errors
- [x] `npm run build` (`vite build && vite build --config vite.extension.config.ts`) — verified self-contained `dist/` bundle with zero `.map` files

## 4. Manual Browser Verification (`NOT TESTED` in Build Sandbox — Required Before Publishing)
- [ ] **Load Unpacked in Chrome**: Open `chrome://extensions` -> Enable Developer Mode -> Load `dist/` -> Verify zero manifest warnings or service worker startup errors
- [ ] **Optional Permission & Onboarding Flow**: Grant optional `history` permission in Onboarding, verify initial import completes, reload browser, and verify `onStartup` alarms and incremental `onVisited` capture remain active
- [ ] **Popup & New Tab Surface Checks**: Verify `380×520` popup renders cleanly without horizontal overflow, `activeTab` reads active site context, and New Tab quiet toggle hides summary cards cleanly when disabled
- [ ] **Backup Export & Restore Roundtrip**: Export a full JSON backup from Options, inspect validation counts, test `Merge` and `Replace` restores, and verify Dashboard/Memory/Universe/Journey/Discover/AI update cleanly
- [ ] **Chrome Web Store Packaging & Assets**: Capture live 1280×800 screenshots from Chrome unpacked build, host final Privacy Policy & Support URLs, and upload zipped `dist/` contents to Chrome Web Store Developer Dashboard
