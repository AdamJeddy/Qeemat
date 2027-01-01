# Qeemat Android updates · #181

[Issue #181](https://github.com/AdamJeddy/Qeemat/issues/181) asks for updates without a manual APK download. For the GitHub build, the first milestone is **Qeemat downloads the update in the background, then the user taps Install when it’s ready**. The update still transfers bytes over the network. The user can complete the flow inside Qeemat and Android’s installer.

## What v0.7.1-alpha already does

- The foreground check reads GitHub releases and selects an APK for the device. A scheduled Android worker separately checks for updates and can send a notification.
- When the user starts an update, the app downloads the APK to private cache, checks its expected size and GitHub’s SHA-256 digest when supplied, and opens Android’s installer once it’s ready. Android may ask the user to allow installations from Qeemat and confirm the installation.
- Download progress and the ready file reference are held by the native updater module. A process restart loses that state. The background worker announces new releases without downloading them.
- The published `qeemat-v0_7_1_alpha.apk` is ARM64, and its filename has no ABI token. The current picker treats unlabeled APKs as candidates for any device. Publish future assets with explicit ABI names and teach the picker to require a declared match for unattended downloads.

See [the current release](https://github.com/AdamJeddy/Qeemat/releases/tag/v0.7.1-alpha), [UpdateNotice](../src/components/UpdateNotice.tsx), [the native updater](../android/app/src/main/java/com/qeemat/QeematAppUpdaterModule.kt), and [the background check](../src/domain/updateBackground.ts).

## GitHub build implementation

1. Add **Automatically download updates on unmetered networks** in Settings, off by default. Keep the existing manual update flow available on demand. Show the target version, download size and status in the existing update panel.
2. Use unique, network-constrained WorkManager work for the selected release asset. Persist its release version, asset identity, digest and verified-file state. On interruption, retry with backoff from a clean partial file. Reuse a completed file after an app restart only after revalidating it. Keep a single staged update, discard superseded or invalid files, and cancel queued work when the preference is disabled. Android can defer background work. [WorkManager constraints and retries](https://developer.android.com/develop/background-work/background-tasks/persistent/getting-started/define-work)
3. Require an asset from the expected GitHub release, a compatible ABI, a published digest and matching size. Before staging the APK, verify the package is `com.qeemat`, its version code is newer than the installed one and Android recognizes its signing certificate. Use the native installer for the final signature and install checks. Show a specific error for validation or installation failure.
4. Notify once when the verified update is ready. Tapping the notification opens Qeemat’s update panel. **Install update** opens the system installer. If permission is required, retain the verified file while the user visits Settings. Preserve the ready state if the user cancels. Confirm success on the next launch by reading the installed version code before clearing the staged file.

### Signing prerequisite

The current alpha uses a debug signing key tracked in the public repository. Matching that certificate preserves upgrade compatibility, but provides no exclusive proof that Qeemat’s maintainer signed a new APK. Before enabling unattended downloads for public builds, move to a privately held release key and plan how existing alpha users preserve their data. A normal in-place Android update needs a signing identity Android accepts for the installed package. Test the migration explicitly and provide an export/import path if a reinstall is necessary. A GitHub asset digest checks integrity against GitHub’s metadata and cannot replace release signing. [Android app signing](https://developer.android.com/studio/publish/app-signing)

## Installation options

| Path | User experience | Scope |
| --- | --- | --- |
| GitHub APK with background download | User taps Install when ready and follows any Android prompts. | First milestone for #181. Reuse the current installer handoff. |
| Android `PackageInstaller` session | A self-update may finish without a confirmation on eligible devices. Android can still return `STATUS_PENDING_USER_ACTION`. | Evaluate separately after the first milestone. API 31+ offers this request subject to permission, target SDK and installer conditions. Qeemat currently targets API 36. Always handle confirmation, cancellation and failure. |
| Google Play distribution | Play can manage automatic updates according to device settings. A flexible Play in-app update can let people keep using Qeemat while Play downloads an available update. | Use Play’s update mechanism for Play-distributed builds and omit the GitHub self-updater and install-packages permission from those builds. |

[Android PackageInstaller session rules](https://developer.android.com/reference/android/content/pm/PackageInstaller.SessionParams#setRequireUserAction(int)). [Google Play in-app updates](https://developer.android.com/guide/playcore/in-app-updates). [Google Play install-packages permission policy](https://support.google.com/googleplay/android-developer/answer/12085295).

## Acceptance checks

- From an older release with saved products, lists, history and settings, download and install a newer compatible test APK without visiting GitHub or the Downloads folder. Verify the saved data survives.
- Test opt-in and opt-out, metered networks, offline recovery, process death, notification denial, low storage, retries and duplicates. Confirm a staged download remains available after reopening Qeemat.
- Reject a missing or mismatched digest, truncated APK, wrong ABI, wrong package, unexpected signer and same or older version code. Verify a newer release or cancellation cleans up the superseded file.
- Test first-time install permission, denied permission, installer cancellation and successful install on physical Android hardware. For a later session-based path, test both Android’s unattended result and its confirmation fallback on representative Android versions.
