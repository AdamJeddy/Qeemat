# Move Qeemat data between Android apps

The GitHub APK (`com.qeemat`) and Google Play app (`app.qeemat`) install as separate Android apps and keep separate local data. Qeemat now has a portable JSON backup flow in **Settings → Move data between Qeemat apps** so users can transfer data between them without an account or cloud service.

## Move data

1. Open the Qeemat installation that has the data and tap **Export backup**.
2. Choose a folder and save the `qeemat-backup-YYYY-MM-DD.json` file.
3. Make that file available on the device to the other Qeemat installation. For example, save it to shared Downloads or transfer it using a trusted local method.
4. Open the other installation, tap **Import backup**, confirm replacement, and select the JSON file.

The backup contains tracked products, price snapshots and Activity, watched lists and their saved history, watched-list Activity, and discovery preferences and durable history. Product/discovery result caches and other rebuildable cache data are left on the destination device. The file is not encrypted; keep it private because it contains the user’s saved product and shopping data.

Import validates the format and supported schema version before writing. It replaces portable data in the destination app, so export the destination first if its current data may be needed. Cancelling the picker makes no changes. Backups are currently limited to 20 MB. The feature uses Android’s system document picker and is available in both Android package variants; it is not available in the browser preview.

## Release and migration notes

This is a manual one-time transfer, not ongoing synchronization. Installing the Play app does not alter the GitHub app or its data. After transferring, the two installations can diverge again. The backup format is versioned so later releases can validate and migrate older files deliberately.
