# Security & Privacy Audit Report (v1.0.0)

This report documents the security, privacy, and Manifest V3 compliance review conducted for LifeTabs `v1.0.0`, along with implemented mitigations and automated verification evidence.

## 1. Threat Model & Scope
- **Local Data Assets**: Stored browsing history (`visits`), normalized domains, extracted topics, saved memories, personal notes, tag/collection mappings, exploration metrics, discoveries, assistant conversations, and extension preferences (`LifeTabsDB` IndexedDB + `chrome.storage.local`).
- **Untrusted Inputs**: Visited webpage URLs & titles from `chrome.history`, imported JSON backup archives, optional cloud-mode payloads, and background `chrome.runtime` messages.
- **Non-Goals**: No remote backend accounts, zero telemetry endpoints, and zero extension-bundled cloud API credentials.

## 2. Hardening Findings & Mitigations Implemented
| Area | Finding Prior to Hardening | Implemented Mitigation |
|---|---|---|
| **Least-Privilege MV3 Permissions** | Manifest requested broad `tabs`, `webNavigation`, and mandatory `history` upfront. | Replaced `tabs` and `webNavigation` with `activeTab`; moved `history` to `optional_permissions`; added dynamic `permissions.onAdded` / `onRemoved` binding and `minimum_chrome_version: "116"`. |
| **External Link Rendering** | UI components (`RecentActivityPanel`, `WebsiteDetailDrawer`, `MemoryDetailDrawer`, `NewTabApp`) rendered raw URLs directly in `<a href>` without centralized scheme validation. | Centralized `isSafeHttpUrl()` (`http:` / `https:` whitelist) in `src/utils/url.ts` and gated all external `<a href>` attributes across UI components alongside `rel="noopener noreferrer"`. |
| **Sensitive URL Parameter Stripping** | Parameter scrubbing covered core auth tokens (`token`, `auth`, `password`, `api_key`, `jwt`) but omitted additional token/recovery query names. | Expanded `SENSITIVE_PARAM_PATTERNS` in `src/services/privacy/urlProcessor.ts` to scrub `bearer`, `oauth_token`, `client_secret`, `private_key`, `otp`, `pin`, `ssn`, `csrf`, `xsrf`, `nonce`, `recovery_token`, `reset_token`, `magic_link`, and `auth_token`. |
| **Service Worker Lifecycle & IPC** | `serviceWorker.ts` lacked `onStartup` registration, called `alarms.create` unconditionally without idempotency checks, and checked `sender.id !== undefined` loosely on `onMessage`. | Added both `onInstalled` and `onStartup`, switched to idempotent alarm scheduling (`alarms.get`), enforced `sender?.id !== chrome.runtime.id` rejection on `onMessage`, and added safe `import.meta.env.VITEST` test isolation. |
| **Backup Archive Sanitization** | Full archive restore did not exist, risking unsafe or corrupt imports if added without schema enforcement. | Built `src/services/backup/backup.service.ts` with Zod schema validation (`LifeTabsBackupArchiveSchema`), non-HTTP(S) URL rejection, sensitive param stripping, exclusion filtering, and isolated `merge` / `replace` IndexedDB transactions. |
| **MV3 CSP & Production Artifacts** | Manifest relied on default CSP and Vite configs lacked explicit `sourcemap: false`. | Set explicit MV3 CSP (`script-src 'self'; object-src 'self'`), added `<meta name="description">` to all HTML entries, and enforced `build.sourcemap: false` across `vite.config.ts` and `vite.extension.config.ts`. |
| **Privacy Setting Consistency** | `SettingsView` exposed duplicate AI toggles, `NewTabApp` ignored `newTabEnabled`, and `ChromeBrowserDataProvider` had an unsubscribed update listener and side-effectful tab fallback. | Unified `settings.aiEnabled` and `assistantSettings.cloudAiEnabled`, enforced `newTabEnabled` quiet mode in `NewTabApp`, wired `chrome.runtime.onMessage` subscriptions cleanly, and removed unused mutating fallback behavior. |

## 3. Verification Boundaries
- **Automated Coverage**: Verified via `url.test.ts`, `urlProcessor.test.ts`, `backup.service.test.ts`, `serviceWorker.test.ts`, `migration.test.ts`, and `ai-provider.interface.test.ts`, plus production bundle checks confirming zero `.map` files and zero bundled API keys.
- **Manual Browser Verification (`NOT TESTED` in Sandbox)**: Live Chrome `chrome://extensions` unpacked loading, interactive `chrome.permissions.request`, and post-restart service worker wake behavior require desktop Chrome verification before CWS submission.
