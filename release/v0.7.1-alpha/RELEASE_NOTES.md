# Qeemat v0.7.1-alpha

This Android preview expands watched lists and makes it easier to inspect changes in store listings.

## Watch up to 50 lists

Save up to 50 distinct listing or search URLs, including multiple queries from the same retailer. **Track a list** shows how many slots are in use. At capacity, you can confirm removal of an existing list without losing your draft URL. Existing lists, baselines, and notification preferences carry over.

<img width="300" alt="Web preview of Track a list at capacity with the saved-list chooser open" src="screenshots/01-list-capacity.png" />

Android schedules watched-list checks about every two hours. Each run checks up to six due lists, including six from the same store. Lists become due after six hours and the oldest checks go first. Settings reports how many lists were checked successfully in the last 24 hours. Android scheduling, connectivity, and retailer rate limits affect actual coverage.

<img width="300" alt="Web preview of background check settings with 24-hour watched-list coverage" src="screenshots/02-background-coverage.png" />

## Browse and manage lists faster

- Swipe right on a tracked product to recheck its price or on a watched list to refresh the list. Swipe left to remove it, with a brief Undo window.
- Switch between list and photo grid views. Open a watched product to see its latest snapshot and price history. Use **Track** to start tracking it separately.
- Verified sources can scan additional pages. API stores scan up to two pages, supported HTML stores up to three, and every scan is capped at 150 products. Some stores still use the first page only.

## Store fixes and dependency updates

- Amazon mobile product pages have more reliable parsing and availability checks.
- AYM’s `/protector/` landing page resolves to the verified category.
- Brands For Less brand checks stop once the listing total is collected and distinguish empty listings from blocked, timed-out, and unreadable pages.
- Updated SVG selector and Metro dependencies. CodeQL and Dependabot reported zero open findings after the fixes reached `main`.

## Install on Android

Download the ARM64 APK from the release assets and open it on an ARM64 Android device. If Android prompts you, allow installation from the app you used to open the file. The app stays local-first and requires no account.
