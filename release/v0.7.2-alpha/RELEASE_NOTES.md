# Qeemat v0.7.2-alpha

This Android preview adds a safe way to move saved Qeemat data between the GitHub and Google Play installations.

## Move your data between app installs

Open **Settings → Move data between Qeemat apps** to export a local JSON backup from one installation and import it into the other. The backup includes tracked products and their price history, watched lists and saved list history, Activity, and discovery preferences. Import checks the backup format and asks before replacing data in the destination app. Backups stay in files you choose; Qeemat does not upload them to a server.

<img width="300" alt="Qeemat Settings showing export and import backup actions" src="screenshots/01-data-backup-settings.png" />

The GitHub APK and Google Play app remain separate Android installations. Import a backup to move your existing saved data. The backup file is not encrypted, so keep it private. Browser preview does not support backup and restore.

## Separate update paths

The Play build now uses the Play package and Play-managed update path. The GitHub APK keeps its in-app update flow. Both builds share the data transfer feature and use version name `0.7.2-alpha`; the next Play upload uses versionCode 9.

## Install on Android

Download the ARM64 APK from the release assets and open it on an ARM64 Android device. If Android prompts you, allow installation from the app you used to open the file. Installing an update over the same package preserves that installation’s local data.
