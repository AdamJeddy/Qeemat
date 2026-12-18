# In-app updates

Qeemat can download and install a newer GitHub release without leaving the app. The flow shipped in [v0.6.5-alpha](https://github.com/AdamJeddy/Qeemat/releases/tag/v0.6.5-alpha); this document records the shipped flow, its constraints and the device verification for issue #83, plus the background notification copy.

**Status for v0.7.0-alpha (18 December 2026):** the updater flow is unchanged; the live verification below is dated 16 December 2026 (before the v0.7.0-alpha build) and is kept as evidence. Publish the v0.7.0-alpha APK asset so this flow can offer it over v0.6.5-alpha.

## Flow

1. On launch Qeemat asks the GitHub releases API for a newer version. For the chosen release it selects an APK asset compatible with the device ABIs reported by Android (`Build.SUPPORTED_ABIS`): a build for the primary ABI wins, then a universal build, then another supported ABI. If the release has no compatible asset, the update is still offered with a link to the GitHub release page instead of downloading the wrong APK.
2. If a newer version exists, an **update popup** opens over the app: the version, **Download and install**, **Release notes** and a close button. It opens once per release; closing it remembers that version.
3. Closing the popup adds red badges to the Watchlist bell and the Activity tab. Activity also keeps a pinned **Qeemat update available** item that opens the popup again. The badges stay until the installed version is the latest, when the popup, badges and pinned item all disappear.
4. Pressing **Download and install** downloads the APK inside the app to the app cache, over HTTPS only. GitHub hosts are allowlisted (`github.com` and `*.githubusercontent.com`); redirects are followed manually and each hop is re-checked.
5. After the download, Qeemat verifies the byte count against GitHub's asset size and, when the API publishes a digest, the SHA-256 against the downloaded bytes. A mismatch deletes the file and reports an error instead of opening the installer.
6. If Android has not been allowed to install apps from Qeemat, the popup explains this and opens **Settings → Install unknown apps → Qeemat**; the downloaded file is retained so **Install update** continues without downloading again.
7. Qeemat opens the standard Android install prompt from a `FileProvider` content URI. Android verifies the signing certificate before applying the update; a differently signed APK is rejected by the platform. If the user cancels that prompt or the install fails, Qeemat comes back to the install-ready popup so the user can retry or dismiss it.

Progress is polled from the native module every 400 ms and shown in the popup as a percentage, transferred size and progress bar. The download can be cancelled, and closing the popup during a download cancels it. Each download attempt has its own generation token, so cancelling and restarting never revives an older polling loop.

A separate WorkManager job checks for a newer release approximately every 48 hours. When one is found it posts one notification per version on the **App updates** channel (`qeemat-app-updates`), titled **“New Qeemat just dropped 🎉”** with the body **“A new version is ready. Open the app to install it.”** The notification omits the version number, auto-cancels when tapped, and opens Qeemat; the in-app popup/badges remain the place where the release can be installed. The notification is posted only when Android notification permission and the channel are enabled, and the last notified version is remembered so relaunches do not repeat it.

## Implementation

- `src/domain/updates.ts` — release/version comparison and APK asset selection (URL, name, size, SHA-256 digest).
- `src/domain/updatePrompt.ts` — the dismissed-release memory used to badge the bell instead of reopening the popup on every launch.
- `src/domain/appUpdate.ts` — typed bridge to the native module, with safe fallbacks when the module is missing (the popup then falls back to the GitHub release page link).
- `src/components/UpdateNotice.tsx` — the modal popup and its idle, downloading, verifying, ready, installing and failed states, the permission hand-off, retry and cancellation.
- `App.tsx` — the release check, popup visibility, bell badge and the pinned Activity item.
- `android/app/src/main/java/com/qeemat/QeematAppUpdaterModule.kt` — streamed download, digest/size verification, cache file management and install intent.
- `android/app/src/main/res/xml/qeemat_file_paths.xml` and the `com.qeemat.fileprovider` provider in `AndroidManifest.xml` — expose only the update cache directory.
- `REQUEST_INSTALL_PACKAGES` permission in `AndroidManifest.xml`.

Both the background update notification and the in-app popup refer to the same in-app action; the notification still opens Qeemat.

## Verification (14 November 2026)

The verification below used temporary test builds with `versionName` `0.5.5-alpha` and `versionCode` 4 so a real `0.6.0-alpha` release was offered while the signing key and version code stayed compatible. It was run on the Samsung SM-S928B (Android 17 / API 37, 1440 × 3120). The flow itself shipped to users in v0.6.5-alpha; the notification copy was later refreshed to the wording above.

- The update popup appeared over the Watchlist for `0.6.0-alpha` with **Download and install** and **Release notes**. [screenshot](assets/app-update-2026-11-14/update-available.png)
- Closing the popup added red badges to the bell and the Activity tab. [Watchlist](assets/app-update-2026-11-14/update-bell-badge.png)
- Activity showed the pinned update item; the Activity badge stayed visible while the update was pending. [pinned item](assets/app-update-2026-11-14/activity-pinned-update.png)
- The pinned item reopened the popup. Downloading from it streamed the 25,621,040-byte release APK with live progress, size and percentage. [screenshot](assets/app-update-2026-11-14/download-progress.png)
- Windows Android settings: **Install unknown apps → Qeemat → Allow permission** was reached from the popup's permission hand-off. [screenshot](assets/app-update-2026-11-14/install-permission.png)
- The standard Android install prompt opened; Google Play Protect offered its usual pre-install scan for a sideloaded APK. [screenshot](assets/app-update-2026-11-14/install-prompt.png)
- Cancelling that installer returned to the **Ready to install** popup instead of leaving it stuck on *Installing update*; the download stayed verified so it could be installed again or dismissed. [screenshot](assets/app-update-2026-11-14/installer-dismissed-recovery.png)
- After the install, `dumpsys package com.qeemat` reported `versionName=0.6.0-alpha` and a fresh `lastUpdateTime`; Qeemat relaunched on the new version with no popup, no bell or Activity badges and no pinned Activity item. [screenshot](assets/app-update-2026-11-14/badges-after-update.png)

The download's SHA-256 digest matched GitHub's published `sha256:ff8f90db…`, and the same debug signing certificate as the installed build let Android apply the update. The device is arm64; the ABI selection and the installer-dismissal recovery are covered by automated tests in addition to the arm64 device pass. Automated coverage: `src/domain/__tests__/updates.test.ts`, `src/domain/__tests__/appUpdate.test.ts`, `src/domain/__tests__/updatePrompt.test.ts`, `src/components/UpdateNotice.test.tsx`.

## Re-verification (16 December 2026)

The live updater was exercised again on the SM-S928B after the all-store watched-list rollout. The latest public release was still `v0.6.5-alpha` (the installed version), so a **temporary QA prerelease** `v0.6.6-alpha` was published with an arm64-only QA APK (`versionCode 6`, built from the same `dev` tree) and deleted, with its tag, immediately after the test.

- A cold launch showed the **Update available** popup: “Qeemat 0.6.6-alpha is ready to install.” with **Download and install** and **Release notes**.
- Tapping **Download and install** downloaded the ~26.9 MB APK, verified its byte size and GitHub's published SHA-256 digest (matched the local APK's SHA-256 `0a5f1e57…`), and automatically opened Android's **“Update this app?”** installer prompt; the popup behind it showed **Installing update**.
- Tapping **Update** completed the install; Android reported **App updated**. `dumpsys package com.qeemat` showed `versionCode=6`, `versionName=0.6.6-alpha`. Tapping **Open** launched the updated app on the same Watchlist (`4 lists · 38 items`, all four watched lists intact) with no update popup.
- The temporary release and tag were removed; `gh release list` shows `v0.6.5-alpha` as the latest public release again. The final dev build was reinstalled over the QA build with the same app data intact (phone now reports `0.6.5-alpha`, `versionCode 6`; the QA update required bumping the installed version code to reinstall final code over it).
- Local evidence (not committed): `.tmp/update-1-available.png`, `.tmp/update-2-progress.png` (Android installer over “Installing update”), `.tmp/update-3-installed.png`, `.tmp/update-4-app-open.png`, `.tmp/update-final-restored.xml`.

No code changes were needed: the current in-app update download, digest verification, automatic installer hand-off and post-install relaunch all work end to end.

## Limitations

- The download runs while Qeemat's process is alive; there is no foreground service and no resume after the process dies. If the app is killed, pressing the action again downloads the APK again.
- Closing the popup during a download cancels it; completed downloads are not persisted across app restarts.
- A dismissed release stays dismissed until the update is installed; the bell and Activity badges and the pinned item keep the update reachable in the meantime.
- Play Protect or device-vendor install screens may add their own prompts for sideloaded APKs; Qeemat cannot bypass them and should not try to.
- The GitHub release must include an APK asset compatible with the device ABIs; releases without one are ignored by the update check, and a release with only incompatible APKs is offered through the GitHub link, as before.
