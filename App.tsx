import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  AppState,
  BackHandler,
  Easing,
  Image,
  Keyboard,
  Linking,
  Modal,
  NativeEventEmitter,
  NativeModules,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StatusBar,
  StyleSheet,
  Switch,
  useWindowDimensions,
  View
} from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import {
  Archive,
  ArrowLeft,
  Bell,
  Bookmark,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  CircleAlert,
  Clock,
  Compass,
  Copy,
  Download,
  EllipsisVertical,
  ExternalLink,
  FolderInput,
  ImageOff,
  LayoutGrid,
  Link2,
  List,
  Pause,
  Plus,
  RefreshCcw,
  Search,
  Share2,
  Settings as SettingsIcon,
  SlidersHorizontal,
  Trash2,
  X
} from 'lucide-react-native';

import { AppText } from './src/components/AppText';
import { AppTextInput } from './src/components/AppTextInput';
import { ActivityList } from './src/components/ActivityList';
import { Surface } from './src/components/Surface';
import { FontScaleContext } from './src/theme/FontScaleContext';
import { OptionGroup } from './src/components/OptionGroup';
import { SiteIcon } from './src/components/SiteIcon';
import { PriceChart } from './src/components/PriceChart';
import { PriceDirectionBadge } from './src/components/PriceDirectionBadge';
import { PrimaryButton } from './src/components/PrimaryButton';
import { ProductCard } from './src/components/ProductCard';
import { SwipeGestureContext, SwipeableProductRow } from './src/components/SwipeableProductRow';
import { WatchlistItemActionsSheet } from './src/components/WatchlistItemActionsSheet';
import { WatchedListItemActionsSheet } from './src/components/WatchedListItemActionsSheet';
import { ProductCategoryPicker } from './src/components/ProductCategoryPicker';
import { OtherStoresSection } from './src/components/OtherStoresSection';
import { SearchCompareSheet } from './src/components/SearchCompareSheet';
import { SearchFilterSheet, SearchFilters } from './src/components/SearchFilterSheet';
import { SearchProductRow } from './src/components/SearchProductRow';
import { SearchProgress } from './src/components/SearchProgress';
import { ExploreRequestLease, useExploreRequests } from './src/components/useExploreRequests';
import { useDiscoverySeen } from './src/components/useDiscoverySeen';
import { SourceLabel } from './src/components/SourceLabel';
import { DISCOVERY_CATEGORY_LABELS as SHOPPING_CATEGORY_LABELS, ShoppingCategory } from './src/domain/discoveryCategories';
import { inferWatchlistCategory, watchlistCategories } from './src/domain/watchlistDiscovery';
import { saveTracking, TrackingSaveState } from './src/domain/tracking';
import { StatusPill } from './src/components/StatusPill';
import { VariantSelector } from './src/components/VariantSelector';
import { UpdateNotice } from './src/components/UpdateNotice';
import { clearUpdateNotificationHistory } from './src/domain/updateBackground';
import { AvailableUpdate } from './src/domain/updates';
import { checkForUpdateForDevice } from './src/domain/appUpdate';
import { clearDismissedUpdateVersion, dismissUpdateVersion, getDismissedUpdateVersion, shouldBadgeUpdate } from './src/domain/updatePrompt';
import {
  getBackgroundStatus,
  BackgroundStatus,
  markBackgroundSchedule
} from './src/domain/backgroundStatus';
import {
  deleteAllLocalData,
  deleteTrackedProduct,
  deleteTrackedProducts,
  deleteTrackedProductWithRecovery,
  getProductWithSnapshots,
  getTrackedProduct,
  initializeDatabase,
  listActivityEvents,
  listTrackedProducts,
  restoreDeletedTrackedProduct,
  updateTrackedProducts,
  updateTrackingSettings
} from './src/data/database';
import type { DeletedTrackedProduct } from './src/data/database';
import {
  advanceDiscoveryOffset,
  clearDiscoveryData,
  DISCOVERY_PARSER_VERSION,
  dismissDiscoveryProduct,
  getDiscoveryPreferences,
  markDiscoveryProductsSeen
} from './src/data/discovery';
import {
  getDiscoveryFeedSnapshot,
  isDiscoveryFeedSnapshotStale,
  isDiscoveryFeedSnapshotUsable,
  saveDiscoveryFeedSnapshot
} from './src/data/discoveryFeedSnapshot';
import { addWatchedLink, getWatchedLink, ignoreWatchedLinkProduct, listWatchedLinks, markWatchedLinkSeen, removeWatchedLink, restoreWatchedLinkProduct, restoreWatchedLinkProductWithRecovery, setWatchedLinkNotifications } from './src/data/watchedLinks';
import { getWatchedListViewMode, saveWatchedListViewMode, WatchedListViewMode } from './src/data/watchedListView';
import { getWatchedProductHistory, WatchedProductHistoryMap, WatchedProductPricePoint } from './src/data/watchedProductHistory';
import { listWatchedListActivity } from './src/data/watchedActivity';
import { exportLocalBackup, importLocalBackup } from './src/data/localBackup';
import type { WatchedListActivityEvent } from './src/domain/watchedActivity';
import { recordDefaultExploreSources, recordSeenExploreSources } from './src/data/discoveryWatch';
import { runBackgroundCheckOnce, runWatchedListCheckOnce, scheduleBackgroundChecks, scheduleWatchedListChecks, scheduleUpdateChecks, scheduleDiscoveryChecks, checkBatteryOptimizationExempt, requestBatteryOptimizationExemption, openAppSystemSettings } from './src/domain/backgroundScheduler';
import { checkAllActiveProducts, checkProductById, hasDueBackgroundChecks } from './src/domain/checker';
import { availableCheckPreferences, formatRelativeTime, formatSnapshotTime } from './src/domain/dates';
import { getOnboardingState, markOnboardingCompleted } from './src/domain/onboarding';
import { addWatchedListTargetListener, consumeWatchedListTarget, ensureNotificationPermission, getInitialWatchedListTarget, openNotificationSettings } from './src/domain/notifications';
import { fetchAndParseProduct } from './src/domain/parser';
import { calculatePriceInsights } from './src/domain/priceInsights';
import { formatPrice, parseTargetPriceInput } from './src/domain/price';
import { priceBasisSuffix, verifyDiscoveryTrackingBasis } from './src/domain/priceBasis';
import { cleanUrl, detectSharedUrl, detectSupportedSite, getSiteByKey, normalizeUrl, SUPPORTED_SITES } from './src/domain/sites';
import { ActivityEvent, AlertMode, CheckPreference, DiscoveryCategory, DiscoveryOffer, DiscoveryPreferences, DiscoveryProduct, DiscoveryProductGroup, ParsedProduct, PriceSnapshot, ProductWithSnapshots, SiteKey, TrackedProduct } from './src/domain/types';
import { colors, layoutMetrics, radius, shadow, typography } from './src/theme/theme';
import { isCompactLayout } from './src/theme/layout';
import {
  filterWatchlistProducts,
  getWatchlistFolders,
  getWatchlistSites,
  searchWatchlistProducts,
  sortWatchlistProducts,
  WatchlistSort
} from './src/domain/watchlist';
import { findTrackingMatches, trackingOptionLabel, TrackingMatch } from './src/domain/duplicates';
import { canTrackOutOfStockVariants, resolveSelectedVariant, toVariantSelection, updateSelectedVariantAttributes, VariantAttributes } from './src/domain/variants';
import {
  DISCOVERY_CATEGORY_LABELS,
  discoveryFeedbackId,
  discoveryVariantChoices,
  uniqueDiscoveryBrands,
  filterDiscoveryProducts,
  isDiscoveryProductDismissed
} from './src/domain/discovery';
import { groupDiscoveryProducts } from './src/domain/discoveryGroups';
import { discoveryListingKey } from './src/domain/discoveryChanges';
import { discoveryGroupDisplayProduct, filterTrackedFeedGroups } from './src/domain/discoveryFeed';
import { setDiscoveryForegroundActive } from './src/domain/discoveryForeground';
import { subscribeDiscoveryDataCleared } from './src/data/discoveryDataEvents';
import { rankSearchGroups } from './src/domain/discoverySearchRanking';
import {
  buildDiscoveryTasteProfile,
  discoveryTasteSummary,
  hasDiscoveryTasteProfile,
  rankDiscoveryGroups
} from './src/domain/discoveryRanking';
import { DiscoveryCatalogResult, loadDiscoveryCatalog } from './src/domain/discoveryCatalog';
import { DiscoveryBrowseSheet } from './src/components/DiscoveryBrowseSheet';
import { DiscoveryDepartments } from './src/components/DiscoveryDepartments';
import { DiscoverySearch } from './src/components/DiscoverySearch';
import { loadProductSearch, ProductSearchResult } from './src/domain/discoverySearchCatalog';
import { buildSearchRequests, normalizeSearchQuery } from './src/domain/discoverySearch';
import { DISCOVERY_SOURCE_MAPS, selectDiscoveryCollections } from './src/domain/discoverySources';
import {
  getWatchedListSource,
  captureWatchedProductRemovalRecovery,
  isWatchedLinkUnread,
  MAX_WATCHED_LINKS,
  normalizeWatchedLinkUrl,
  sortWatchedLinkProducts,
  sortWatchedListsForDisplay,
  totalUnreadWatchedProducts,
  visibleWatchedLinkProducts,
  WatchedLink,
  WatchedLinkProduct,
  WatchedProductRemovalRecovery,
  WatchedListExampleKind,
  WatchedProductSort,
  WATCHED_LIST_SOURCES
} from './src/domain/watchedLinks';
import { checkAllWatchedLinksInForeground, checkWatchedLinkNow, hasDueWatchedListChecks, watchedListCoverage } from './src/domain/watchedLinksChecker';
import { productImageSource } from './src/domain/imageRequests';
import { getWatchedListBackgroundStatus, markWatchedListSchedule, WatchedListBackgroundStatus } from './src/domain/watchedListBackgroundStatus';
import { findTrackedProductForWatchedProduct } from './src/domain/watchedProductTracking';
import { watchedListPaginationActive } from './src/domain/watchedListScan';

type TabKey = 'watchlist' | 'opportunities' | 'activity' | 'settings';
type Route =
  | { name: 'tabs'; tab: TabKey }
  | { name: 'add'; initialUrl?: string; shareEventId?: number; autoParse?: boolean; returnTab?: TabKey }
  | { name: 'detail'; id: number }
  | { name: 'trackingSettings'; id: number }
  | { name: 'addList'; initialUrl?: string }
  | { name: 'watchedList'; id: string }
  | { name: 'watchedProduct'; linkId: string; productId: string };

const CHECK_OPTIONS: { value: CheckPreference; label: string; description: string }[] = [
  { value: 'daily', label: 'Daily', description: 'Once a day' },
  { value: 'every_3_days', label: 'Every 3 days', description: 'Once every 3 days' },
  { value: 'weekly', label: 'Weekly', description: 'Once a week' }
];

const ALERT_OPTIONS: { value: AlertMode; label: string; description: string }[] = [
  { value: 'price_drop', label: 'Price drops', description: 'Default' },
  { value: 'any_change', label: 'Any change', description: 'More alerts' },
  { value: 'target_price', label: 'Target', description: 'Below price' }
];

const WATCHLIST_SORT_OPTIONS: { value: WatchlistSort; label: string }[] = [
  { value: 'recently_updated', label: 'Recent' },
  { value: 'lowest_price', label: 'Lowest price' },
  { value: 'largest_drop', label: 'Biggest drop' },
  { value: 'closest_to_target', label: 'Closest target' },
  { value: 'name', label: 'Name' }
];

type WatchlistItemType = 'all' | 'products' | 'watched_lists';

const WATCHLIST_ITEM_TYPE_OPTIONS: { value: WatchlistItemType; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'products', label: 'Products' },
  { value: 'watched_lists', label: 'Watched lists' }
];

const WATCHED_PRODUCT_SORT_OPTIONS: { value: WatchedProductSort; label: string }[] = [
  { value: 'new_first', label: 'New first' },
  { value: 'price_asc', label: 'Price: low to high' },
  { value: 'price_desc', label: 'Price: high to low' },
  { value: 'added_newest', label: 'Newest added' },
  { value: 'added_oldest', label: 'Oldest added' }
];

/** Departments offered when no watchlist history narrows the feed. */
const SEARCH_DEPARTMENTS: DiscoveryCategory[] = ['footwear', 'phones', 'skincare', 'fragrance', 'clothing', 'fresh_food'];
const SEARCH_STORE_COUNT = new Set(buildSearchRequests('products').map((request) => request.siteKey)).size;
/** In-memory discovery scope cache; mirrors the 24-hour retailer cache. */
const DISCOVERY_SCOPE_TTL_MS = 24 * 60 * 60 * 1000;
/** Automatic short-list continuation is capped; explicit scroll/refresh can continue. */
const DISCOVERY_AUTO_MORE_BATCHES = 2;
/** Coalesce per-source catalogue snapshots into a bounded number of feed commits. */
const DISCOVERY_PUBLISH_INTERVAL_MS = 300;

export default function App() {
  const { fontScale } = useWindowDimensions();
  const [route, setRoute] = useState<Route>({ name: 'tabs', tab: 'watchlist' });
  const [discoveryOffset, setDiscoveryOffset] = useState(0);
  const [lastTab, setLastTab] = useState<TabKey>('watchlist');
  const [tabsRefreshKey, setTabsRefreshKey] = useState(0);
  const previousRouteName = useRef(route.name);
  const [ready, setReady] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const shareEventId = useRef(0);
  const [availableUpdate, setAvailableUpdate] = useState<AvailableUpdate>();
  const [dismissedUpdateVersion, setDismissedUpdateVersion] = useState<string>();
  const [updatePopupVisible, setUpdatePopupVisible] = useState(false);

  useEffect(() => {
    let active = true;

    (async () => {
      await initializeDatabase();
      const offset = await advanceDiscoveryOffset().catch(() => 0);
      if (active) { setDiscoveryOffset(offset); }
      const onboarding = await getOnboardingState();

      if (!onboarding.completed) {
        if (active) {
          setShowOnboarding(true);
        }
      }

      await scheduleUpdateChecks().catch(() => false);
      await scheduleDiscoveryChecks().catch(() => false);
      if (await scheduleWatchedListChecks().catch(() => false)) {
        await markWatchedListSchedule().catch(() => undefined);
      }
      const scheduled = await scheduleBackgroundChecks().catch(() => false);
      if (scheduled) {
        await markBackgroundSchedule();
      }
      // WorkManager is best effort; catch up due trackers whenever the app is
      // opened so a delayed or skipped background run does not lose a day.
      if (await hasDueBackgroundChecks().catch(() => false)) {
        await runBackgroundCheckOnce().catch(() => false);
      }
      // Dedicated watched-list task is separate from discovery; catch up any
      // due lists immediately when the app opens.
      if (await hasDueWatchedListChecks().catch(() => false)) {
        await runWatchedListCheckOnce().catch(() => false);
      }
    })().finally(() => {
      if (active) {
        setReady(true);
      }
    });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    let appState = AppState.currentState;
    const queueCatchUpIfDue = async () => {
      if (!active) { return; }
      const due = await hasDueBackgroundChecks().catch(() => false);
      if (active && due) {
        await runBackgroundCheckOnce().catch(() => false);
      }
      const listsDue = await hasDueWatchedListChecks().catch(() => false);
      if (active && listsDue) {
        await runWatchedListCheckOnce().catch(() => false);
      }
    };
    const subscription = AppState.addEventListener('change', (nextState) => {
      const returningToForeground = appState !== 'active' && nextState === 'active';
      appState = nextState;
      if (returningToForeground) {
        queueCatchUpIfDue();
      }
    });
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    let active = true;
    const installedVersion = Platform.OS === 'android' ? NativeModules.QeematBackgroundCheck?.getConstants?.()?.appVersion : undefined;
    (async () => {
      const [dismissedVersion, update] = await Promise.all([
        getDismissedUpdateVersion(),
        typeof installedVersion === 'string' ? checkForUpdateForDevice(installedVersion) : Promise.resolve(undefined)
      ]);
      if (!active) {
        return;
      }
      setDismissedUpdateVersion(dismissedVersion);
      if (update) {
        setAvailableUpdate(update);
        setUpdatePopupVisible(dismissedVersion !== update.version);
      }
    })().catch(() => undefined);
    return () => { active = false; };
  }, []);

  const dismissUpdate = useCallback((version: string) => {
    setUpdatePopupVisible(false);
    setDismissedUpdateVersion(version);
    dismissUpdateVersion(version).catch(() => undefined);
  }, []);

  const openUpdatePopup = useCallback(() => {
    if (availableUpdate) {
      setUpdatePopupVisible(true);
    }
  }, [availableUpdate]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      const backRoute = getBackRoute(route);
      if (!backRoute) {
        return false;
      }

      setRoute(backRoute);
      return true;
    });

    return () => subscription.remove();
  }, [route]);

  useEffect(() => {
    if (route.name === 'tabs') {
      setLastTab(route.tab);
    }
  }, [route]);

  // The tab stack stays mounted so lists keep their state. When a flow (Add,
  // product detail, tracking settings) returns to the tabs, bump a refresh key
  // so the visible tab reloads its stored data instead of showing stale rows.
  useEffect(() => {
    if (previousRouteName.current !== 'tabs' && route.name === 'tabs') {
      setTabsRefreshKey((value) => value + 1);
    }
    previousRouteName.current = route.name;
  }, [route]);

  useEffect(() => {
    const shareModule = NativeModules.QeematShare;
    if (!shareModule) {
      return;
    }

    const openSharedProduct = (sharedText: string) => {
      const sharedUrl = detectSharedUrl(sharedText);
      if (sharedUrl) {
        setRoute({ name: 'add', initialUrl: sharedUrl, shareEventId: ++shareEventId.current });
      }
    };

    shareModule.getInitialSharedText().then(openSharedProduct).catch(() => undefined);
    const subscription = new NativeEventEmitter(shareModule).addListener('qeematShareReceived', openSharedProduct);

    return () => subscription.remove();
  }, []);

  // Watched-list notifications open that exact list. Cold starts read the
  // launch-intent extra; warm taps arrive as an event (or are consumed when
  // the app returns to the foreground if the event was missed).
  useEffect(() => {
    const openWatchedListTarget = (watchedListId: string) => {
      setRoute({ name: 'watchedList', id: watchedListId });
    };
    getInitialWatchedListTarget()
      .then((watchedListId) => { if (watchedListId) { openWatchedListTarget(watchedListId); } })
      .catch(() => undefined);
    const subscription = addWatchedListTargetListener((watchedListId) => {
      openWatchedListTarget(watchedListId);
      consumeWatchedListTarget().catch(() => undefined);
    });
    let appState = AppState.currentState;
    const appStateSubscription = AppState.addEventListener('change', (nextState) => {
      const returningToForeground = appState !== 'active' && nextState === 'active';
      appState = nextState;
      if (returningToForeground) {
        consumeWatchedListTarget()
          .then((watchedListId) => { if (watchedListId) { openWatchedListTarget(watchedListId); } })
          .catch(() => undefined);
      }
    });
    return () => {
      subscription.remove();
      appStateSubscription.remove();
    };
  }, []);

  if (!ready) {
    return (
      <SafeAreaProvider>
        <SafeAreaView style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }

  const blueStatusBar = ((route.name === 'tabs' && (route.tab === 'watchlist' || route.tab === 'opportunities')) || route.name === 'detail' || route.name === 'watchedProduct') && !showOnboarding;
  const activeTab: TabKey = route.name === 'tabs' ? route.tab : lastTab;
  const tabsFocused = route.name === 'tabs' && !showOnboarding;

  return (
    <FontScaleContext.Provider value={fontScale}>
    <SafeAreaProvider>
      <StatusBar barStyle={blueStatusBar ? 'light-content' : 'dark-content'} backgroundColor={blueStatusBar ? colors.primary : colors.background} />
      <SafeAreaView edges={['top']} style={[styles.app, blueStatusBar && styles.watchlistSystemBar]}>
      <SafeAreaView edges={['bottom', 'left', 'right']} style={styles.app}>
        <UpdateNotice update={availableUpdate} visible={updatePopupVisible && !showOnboarding} onDismiss={dismissUpdate} />
        <View style={route.name === 'tabs' ? styles.flex : styles.hiddenTab}>
          <TabsScreen
            tab={activeTab}
            focused={tabsFocused}
            navigate={setRoute}
            discoveryOffset={discoveryOffset}
            refreshKey={tabsRefreshKey}
            availableUpdate={availableUpdate}
            showUpdateDot={shouldBadgeUpdate(availableUpdate, dismissedUpdateVersion)}
            onOpenUpdate={openUpdatePopup}
          />
        </View>
        {route.name === 'add' ? <AddScreen initialUrl={route.initialUrl} shareEventId={route.shareEventId} autoParse={route.autoParse} returnTab={route.returnTab} navigate={setRoute} /> : null}
        {route.name === 'detail' ? <DetailScreen productId={route.id} navigate={setRoute} /> : null}
        {route.name === 'trackingSettings' ? <TrackingSettingsScreen productId={route.id} navigate={setRoute} /> : null}
        {route.name === 'addList' ? <AddListScreen initialUrl={route.initialUrl} navigate={setRoute} /> : null}
        {route.name === 'watchedList' ? <WatchedListDetailScreen linkId={route.id} navigate={setRoute} /> : null}
        {route.name === 'watchedProduct' ? <WatchedProductDetailScreen linkId={route.linkId} productId={route.productId} navigate={setRoute} /> : null}
        {showOnboarding ? <OnboardingOverlay onClose={() => setShowOnboarding(false)} /> : null}
      </SafeAreaView>
      </SafeAreaView>
    </SafeAreaProvider>
    </FontScaleContext.Provider>
  );
}

function OnboardingOverlay({ onClose }: { onClose: () => void }) {
  const [step, setStep] = useState(0);
  const [loading, setLoading] = useState(false);

  async function handleNotifications() {
    setLoading(true);
    await ensureNotificationPermission(true).catch(() => false);
    setLoading(false);
    setStep(1);
  }

  async function skipNotifications() {
    setStep(1);
  }

  async function handleBattery() {
    setLoading(true);
    const exempt = await checkBatteryOptimizationExempt().catch(() => false);
    if (exempt) {
      setLoading(false);
      await markOnboardingCompleted();
      onClose();
      return;
    }
    await openAppSystemSettings().catch(() => false);
    setLoading(false);
    Alert.alert(
      'Battery optimization',
      'Find Qeemat in the list and set it to "Don\'t optimize".\n\nThen tap "Done" below.',
      [{ text: 'Done', onPress: async () => {
        await markOnboardingCompleted();
        onClose();
      }}]
    );
  }

  async function skipBattery() {
    await markOnboardingCompleted();
    onClose();
  }

  return (
    <View style={onboardingStyles.overlay}>
      <View testID="onboarding-card" style={onboardingStyles.card}>
        <View style={onboardingStyles.iconCircle}>
          {step === 0 ? <Bell size={28} color={colors.primary} /> : <SettingsIcon size={28} color={colors.primary} />}
        </View>
        <AppText weight="bold" accessibilityRole="header" style={onboardingStyles.title}>
          {step === 0 ? 'Stay on top of prices' : 'Run checks in background'}
        </AppText>
        <AppText muted style={onboardingStyles.body}>
          {step === 0
            ? 'Get notified when a tracked product drops in price or hits your target, or when a watched list adds products.'
            : 'Android can block checks when the app is closed. Disable battery restrictions so Qeemat can keep checking daily.'}
        </AppText>
        <View style={onboardingStyles.dots}>
          <View style={[onboardingStyles.dot, step === 0 && onboardingStyles.dotActive]} />
          <View style={[onboardingStyles.dot, step === 1 && onboardingStyles.dotActive]} />
        </View>
        {step === 0 ? (
          <View style={onboardingStyles.actions}>
            <PrimaryButton label="Enable notifications" onPress={handleNotifications} loading={loading} />
            <Pressable onPress={skipNotifications} disabled={loading} style={({ pressed }) => [onboardingStyles.skipBtn, pressed && { opacity: 0.6 }]}>
              <AppText style={onboardingStyles.skipLabel}>Skip</AppText>
            </Pressable>
          </View>
        ) : (
          <View style={onboardingStyles.actions}>
            <PrimaryButton label="Open system settings" onPress={handleBattery} loading={loading} />
            <Pressable onPress={skipBattery} disabled={loading} style={({ pressed }) => [onboardingStyles.skipBtn, pressed && { opacity: 0.6 }]}>
              <AppText style={onboardingStyles.skipLabel}>Skip</AppText>
            </Pressable>
          </View>
        )}
      </View>
    </View>
  );
}

function getBackRoute(route: Route): Route | undefined {
  if (route.name === 'add') {
    return { name: 'tabs', tab: route.returnTab ?? 'watchlist' };
  }


  if (route.name === 'detail') {
    return { name: 'tabs', tab: 'watchlist' };
  }

  if (route.name === 'trackingSettings') {
    return { name: 'detail', id: route.id };
  }

  if (route.name === 'addList' || route.name === 'watchedList') {
    return { name: 'tabs', tab: 'watchlist' };
  }

  if (route.name === 'watchedProduct') {
    return { name: 'watchedList', id: route.linkId };
  }

  return undefined;
}

export function TabsScreen({
  tab,
  focused = true,
  navigate,
  discoveryOffset,
  refreshKey = 0,
  availableUpdate,
  showUpdateDot = false,
  onOpenUpdate
}: {
  tab: TabKey;
  focused?: boolean;
  navigate: (route: Route) => void;
  discoveryOffset?: number;
  refreshKey?: number;
  availableUpdate?: AvailableUpdate;
  showUpdateDot?: boolean;
  onOpenUpdate?: () => void;
}) {
  const [searchOpened, setSearchOpened] = useState(tab === 'opportunities');
  const [watchedUnreadCount, setWatchedUnreadCount] = useState(0);
  useEffect(() => { if (tab === 'opportunities') { setSearchOpened(true); } }, [tab]);
  useEffect(() => {
    let active = true;
    listWatchedLinks()
      .then((links) => { if (active) { setWatchedUnreadCount(totalUnreadWatchedProducts(links)); } })
      .catch(() => undefined);
    return () => { active = false; };
  }, [refreshKey, tab, focused]);
  return (
    <View testID="tabs-screen" style={styles.app}>
      {tab === 'watchlist' ? <WatchlistScreen navigate={navigate} refreshKey={refreshKey} showUpdateDot={showUpdateDot} /> : null}
      {searchOpened || tab === 'opportunities' ? <View style={tab === 'opportunities' ? styles.flex : styles.hiddenTab}><OpportunityScreen navigate={navigate} active={focused && tab === 'opportunities'} sessionOffset={discoveryOffset} /></View> : null}
      {tab === 'activity' ? <ActivityScreen navigate={navigate} refreshKey={refreshKey} availableUpdate={availableUpdate} onOpenUpdate={onOpenUpdate} /> : null}
      {tab === 'settings' ? <SettingsScreen refreshKey={refreshKey} /> : null}
      <View testID="tab-bar" style={styles.tabBar}>
        <TabButton active={tab === 'watchlist'} label="Watchlist" icon={<Bookmark fill={tab === 'watchlist' ? colors.primary : 'none'} />} onPress={() => navigate({ name: 'tabs', tab: 'watchlist' })} showDot={watchedUnreadCount > 0} dotTestID="watched-list-dot" />
        <TabButton active={tab === 'opportunities'} label="Explore" icon={<Compass />} onPress={() => navigate({ name: 'tabs', tab: 'opportunities' })} />
        <TabButton active={tab === 'activity'} label="Activity" icon={<Clock />} onPress={() => navigate({ name: 'tabs', tab: 'activity' })} showDot={showUpdateDot} />
        <TabButton active={tab === 'settings'} label="Settings" icon={<SettingsIcon />} onPress={() => navigate({ name: 'tabs', tab: 'settings' })} />
      </View>
    </View>
  );
}

function TabButton({ active, label, icon, onPress, showDot = false, dotTestID }: { active: boolean; label: string; icon: React.ReactElement; onPress: () => void; showDot?: boolean; dotTestID?: string }) {
  return (
    <Pressable accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected: active }} style={styles.tabButton} onPress={onPress}>
      <View style={[styles.tabButtonContent, active && styles.tabButtonActive]}>
      <View style={styles.tabIconWrap}>
        {React.cloneElement(icon as React.ReactElement<{ size: number; color: string }>, {
          size: 22,
          color: active ? colors.primary : colors.textMuted
        })}
        {showDot ? <View testID={dotTestID} style={styles.tabUpdateDot} /> : null}
      </View>
      <AppText weight="semibold" style={[styles.tabLabel, active && styles.tabLabelActive]}>
        {label}
      </AppText>
      </View>
    </Pressable>
  );
}

function Header({ title, onBack, right }: { title: string; onBack?: () => void; right?: React.ReactNode }) {
  return (
    <View style={styles.headerBar}>
      {onBack ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={onBack} style={styles.headerButton}>
          <ArrowLeft size={22} color={colors.text} />
        </Pressable>
      ) : (
        <View style={styles.headerButton} />
      )}
      <AppText weight="bold" accessibilityRole="header" style={styles.headerTitle} numberOfLines={1}>
        {title}
      </AppText>
      {right ?? <View style={styles.headerButton} />}
    </View>
  );
}

function WatchlistFilterRail({
  label,
  options,
  selected,
  onSelect
}: {
  label: string;
  options: { value?: string; label: string }[];
  selected?: string;
  onSelect: (value?: string) => void;
}) {
  return (
    <View style={styles.filterSection}>
      <AppText weight="semibold" style={styles.filterLabel}>{label}</AppText>
      <View style={styles.textFilterRail}>
        {options.map((option) => {
          const active = selected === option.value;
          return (
            <Pressable
              key={option.value ?? 'all'}
              accessibilityRole="button"
              accessibilityLabel={`${label} ${option.label}`}
              accessibilityState={{ selected: active }}
              onPress={() => onSelect(option.value)}
              style={({ pressed }) => [styles.textFilterButton, active && styles.textFilterButtonSelected, pressed && styles.storeFilterButtonPressed]}
            >
              <AppText weight="semibold" style={[styles.textFilterText, active && styles.textFilterTextSelected]}>{option.label}</AppText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function WatchlistControlsSheet({
  visible,
  onClose,
  sites,
  folders,
  storeFilters,
  folderFilter,
  sort,
  itemTypeFilter,
  allowWatchedLists,
  onStoreFilters,
  onFolderFilter,
  onSort,
  onItemTypeFilter,
  onClear
}: {
  visible: boolean;
  onClose: () => void;
  sites: SiteKey[];
  folders: string[];
  storeFilters: SiteKey[];
  folderFilter?: string;
  sort: WatchlistSort;
  itemTypeFilter: WatchlistItemType;
  allowWatchedLists: boolean;
  onStoreFilters: (value: SiteKey[]) => void;
  onFolderFilter: (value?: string) => void;
  onSort: (value: WatchlistSort) => void;
  onItemTypeFilter: (value: WatchlistItemType) => void;
  onClear: () => void;
}) {
  const { height } = useWindowDimensions();
  const [mounted, setMounted] = useState(visible);
  const transition = useRef(new Animated.Value(0)).current;
  const sheetTranslateY = transition.interpolate({
    inputRange: [0, 1],
    outputRange: [height, 0]
  });
  const backdropOpacity = transition.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 0.34]
  });

  useEffect(() => {
    if (visible) {
      setMounted(true);
    }

    const animation = Animated.timing(transition, {
      toValue: visible ? 1 : 0,
      duration: visible ? 260 : 180,
      easing: visible ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
      useNativeDriver: true
    });

    animation.start(({ finished }) => {
      if (finished && !visible) {
        setMounted(false);
      }
    });

    return () => animation.stop();
  }, [transition, visible]);

  if (!mounted) {
    return null;
  }

  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.controlSheetOverlay}>
        <Animated.View pointerEvents="none" style={[styles.controlSheetScrim, { opacity: backdropOpacity }]} />
        <Pressable accessible={false} importantForAccessibility="no" style={styles.controlSheetBackdrop} onPress={onClose} />
        <Animated.View testID="watchlist-controls-sheet" style={[styles.controlSheet, styles.watchlistControlsSheet, { transform: [{ translateY: sheetTranslateY }] }]}>
          <View style={styles.controlSheetHeader}>
            <View>
              <AppText weight="bold" accessibilityRole="header" style={styles.controlSheetTitle}>Filter & sort</AppText>
              <AppText muted style={styles.fieldHint}>Choose what you want to see.</AppText>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Close filters" onPress={onClose} style={styles.controlSheetClose}>
              <X size={20} color={colors.text} />
            </Pressable>
          </View>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[styles.controlSheetContent, styles.watchlistControlsContent]}>
            <View style={styles.filterSection}>
              <AppText weight="semibold" style={styles.filterLabel}>Show</AppText>
              <View style={styles.textFilterRail}>
                {(allowWatchedLists ? WATCHLIST_ITEM_TYPE_OPTIONS : WATCHLIST_ITEM_TYPE_OPTIONS.filter((option) => option.value !== 'watched_lists')).map((option) => {
                  const active = itemTypeFilter === option.value;
                  return (
                    <Pressable
                      key={option.value}
                      testID={`watchlist-type-${option.value}`}
                      accessibilityRole="button"
                      accessibilityLabel={`Show ${option.label}`}
                      accessibilityState={{ selected: active }}
                      onPress={() => onItemTypeFilter(option.value)}
                      style={({ pressed }) => [styles.textFilterButton, active && styles.textFilterButtonSelected, pressed && styles.storeFilterButtonPressed]}
                    >
                      <AppText weight="semibold" style={[styles.textFilterText, active && styles.textFilterTextSelected]}>{option.label}</AppText>
                    </Pressable>
                  );
                })}
              </View>
            </View>
            <WatchlistFilterRail
              label="Sort by"
              options={WATCHLIST_SORT_OPTIONS}
              selected={sort}
              onSelect={(value) => onSort((value as WatchlistSort | undefined) ?? 'recently_updated')}
            />
            {sites.length > 1 ? (
              <View style={styles.filterSection}>
                <AppText weight="semibold" style={styles.filterLabel}>Stores</AppText>
                <AppText muted style={styles.fieldHint}>Select any number of stores; watched lists match by their store.</AppText>
                <View style={styles.textFilterRail}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: storeFilters.length === 0 }}
                    onPress={() => onStoreFilters([])}
                    style={({ pressed }) => [styles.textFilterButton, storeFilters.length === 0 && styles.textFilterButtonSelected, pressed && styles.storeFilterButtonPressed]}
                  >
                    <AppText weight="semibold" style={[styles.textFilterText, storeFilters.length === 0 && styles.textFilterTextSelected]}>All stores</AppText>
                  </Pressable>
                  {sites.map((site) => {
                    const active = storeFilters.includes(site);
                    return (
                      <Pressable
                        key={site}
                        accessibilityRole="button"
                        accessibilityLabel={`Filter by ${getSiteByKey(site).shortName}`}
                        accessibilityState={{ selected: active }}
                        onPress={() => onStoreFilters(active ? storeFilters.filter((value) => value !== site) : [...storeFilters, site])}
                        style={({ pressed }) => [styles.textFilterButton, active && styles.textFilterButtonSelected, pressed && styles.storeFilterButtonPressed]}
                      >
                        <SiteIcon siteKey={site} size={16} />
                        <AppText weight="semibold" style={[styles.textFilterText, active && styles.textFilterTextSelected]}>{getSiteByKey(site).shortName}</AppText>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ) : null}
            {folders.length > 0 ? (
              <WatchlistFilterRail
                label="Folder"
                options={[{ label: 'All folders' }, ...folders.map((folder) => ({ value: folder, label: folder }))]}
                selected={folderFilter}
                onSelect={onFolderFilter}
              />
            ) : null}
            <PrimaryButton label="Clear filters" variant="outline" onPress={onClear} />
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}

function BulkEditSheet({ visible, folders, selectedCount, onClose, onApply }: {
  visible: boolean;
  folders: string[];
  selectedCount: number;
  onClose: () => void;
  onApply: (update: Parameters<typeof updateTrackedProducts>[1]) => Promise<void>;
}) {
  const [folder, setFolder] = useState('');

  useEffect(() => {
    if (visible) {
      setFolder('');
    }
  }, [visible]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.controlSheetOverlay}>
        <Pressable accessible={false} importantForAccessibility="no" style={styles.controlSheetBackdrop} onPress={onClose} />
        <View testID="bulk-sheet" style={styles.controlSheet}>
          <View style={styles.controlSheetHeader}>
            <View><AppText weight="bold" accessibilityRole="header" style={styles.controlSheetTitle}>Move products</AppText><AppText muted style={styles.fieldHint}>{selectedCount} selected</AppText></View>
            <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={styles.controlSheetClose}><X size={20} color={colors.text} /></Pressable>
          </View>
          <FolderPicker value={folder} folders={folders} onChange={setFolder} />
          <Pressable onPress={() => onApply({ clearFolder: true })} style={styles.bulkClearFolder}><AppText weight="semibold" style={styles.clearControlsText}>Remove from folder</AppText></Pressable>
          <PrimaryButton label="Move products" onPress={() => onApply({ folder })} disabled={!folder.trim()} />
        </View>
      </View>
    </Modal>
  );
}

type WatchlistDisplayItem =
  | { kind: 'product'; product: TrackedProduct }
  | { kind: 'watched_list'; link: WatchedLink };

function watchedLinkActivityTime(link: WatchedLink): number {
  const value = link.newDetectedAt ?? link.lastCheckedAt ?? link.createdAt;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

const UNDO_WINDOW_MS = 6000;

type UndoNotice =
  | { kind: 'undo'; record: DeletedTrackedProduct; title: string; error?: string }
  | { kind: 'error'; message: string };

function WatchlistScreen({ navigate, refreshKey = 0, showUpdateDot = false }: { navigate: (route: Route) => void; refreshKey?: number; showUpdateDot?: boolean }) {
  const [products, setProducts] = useState<TrackedProduct[]>([]);
  const [watchedLinks, setWatchedLinks] = useState<WatchedLink[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [checkingAll, setCheckingAll] = useState(false);
  const [checkProgress, setCheckProgress] = useState<{ phase: 'prices' | 'lists'; done: number; total: number }>();
  const [checkNotice, setCheckNotice] = useState<string>();
  const [storeFilters, setStoreFilters] = useState<SiteKey[]>([]);
  const [folderFilter, setFolderFilter] = useState<string | undefined>();
  const [sort, setSort] = useState<WatchlistSort>('recently_updated');
  const [itemTypeFilter, setItemTypeFilter] = useState<WatchlistItemType>('all');
  const [showControls, setShowControls] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [selectedProductIds, setSelectedProductIds] = useState<Set<number>>(new Set());
  const [showBulkFolderPicker, setShowBulkFolderPicker] = useState(false);
  const [searchExpanded, setSearchExpanded] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showAddChooser, setShowAddChooser] = useState(false);
  const [checkingProductIds, setCheckingProductIds] = useState<Set<number>>(new Set());
  const [checkErrors, setCheckErrors] = useState<Record<number, string>>({});
  const [actionProductId, setActionProductId] = useState<number>();
  const [undoNotice, setUndoNotice] = useState<UndoNotice>();
  const [undoing, setUndoing] = useState(false);
  const mounted = useRef(true);
  const checkingIdsRef = useRef<Set<number>>(new Set());
  const loadSequenceRef = useRef(0);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const undoingRef = useRef(false);
  const undoRecordRef = useRef<DeletedTrackedProduct | undefined>(undefined);
  const pendingUndoRef = useRef<{ record: DeletedTrackedProduct; title: string } | undefined>(undefined);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (undoTimerRef.current !== undefined) {
        clearTimeout(undoTimerRef.current);
        undoTimerRef.current = undefined;
      }
      undoRecordRef.current = undefined;
      pendingUndoRef.current = undefined;
    };
  }, []);

  const loadProducts = useCallback(async () => {
    const sequence = ++loadSequenceRef.current;
    const [items, links] = await Promise.all([
      listTrackedProducts(),
      listWatchedLinks().catch(() => [])
    ]);
    if (!mounted.current || sequence !== loadSequenceRef.current) {
      return;
    }
    setProducts(items);
    setWatchedLinks(sortWatchedListsForDisplay(links));
    setLoading(false);
  }, []);

  useEffect(() => {
    loadProducts();
  }, [loadProducts, refreshKey]);

  async function refresh() {
    setRefreshing(true);
    await loadProducts();
    setRefreshing(false);
  }

  /**
   * One action for the whole Watchlist: recheck every active tracked product
   * and every watched list. Prices run first, then lists show per-list
   * progress; the final notice reports both phases honestly.
   */
  async function checkAll() {
    if (checkingAll || loading || checkingIdsRef.current.size > 0) { return; }
    const productCount = products.length;
    const listCount = watchedLinks.length;
    if (!productCount && !listCount) { return; }
    setCheckingAll(true);
    setCheckNotice(undefined);
    setCheckErrors({});
    let priceFailed = false;
    let listResult: { total: number; checked: number; failed: number; newProducts: number } | undefined;
    try {
      if (productCount) {
        setCheckProgress({ phase: 'prices', done: 0, total: productCount });
        try {
          await checkAllActiveProducts(productCount);
        } catch {
          priceFailed = true;
        }
        await loadProducts();
      }
      if (listCount) {
        setCheckProgress({ phase: 'lists', done: 0, total: listCount });
        try {
          listResult = await checkAllWatchedLinksInForeground({
            onProgress: (done, total) => {
              if (mounted.current) { setCheckProgress({ phase: 'lists', done, total }); }
            }
          });
        } catch {
          listResult = undefined;
        }
        await loadProducts();
      }
      if (!mounted.current) { return; }
      const parts: string[] = [];
      if (productCount) {
        parts.push(priceFailed
          ? `Could not finish all ${productCount} ${productCount === 1 ? 'price check' : 'price checks'}.`
          : `Checked ${productCount} ${productCount === 1 ? 'price' : 'prices'}.`);
      }
      if (listCount) {
        if (!listResult) {
          parts.push('Could not check watched lists.');
        } else if (listResult.failed) {
          parts.push(`Checked ${listResult.total} ${listResult.total === 1 ? 'list' : 'lists'}; ${listResult.failed} could not be read.`);
        } else {
          parts.push(`Checked ${listResult.checked} ${listResult.checked === 1 ? 'list' : 'lists'} with no errors.`);
        }
        if (listResult?.newProducts) {
          parts.push(`${listResult.newProducts} new ${listResult.newProducts === 1 ? 'product' : 'products'} found.`);
        }
      }
      setCheckNotice(parts.join(' '));
    } finally {
      if (mounted.current) {
        setCheckingAll(false);
        setCheckProgress(undefined);
      }
    }
  }

  function clearUndoTimer() {
    if (undoTimerRef.current !== undefined) {
      clearTimeout(undoTimerRef.current);
      undoTimerRef.current = undefined;
    }
  }

  function showUndoNotice(next: UndoNotice) {
    clearUndoTimer();
    undoRecordRef.current = next.kind === 'undo' ? next.record : undefined;
    setUndoNotice(next);
    undoTimerRef.current = setTimeout(() => {
      undoTimerRef.current = undefined;
      if (mounted.current) {
        undoRecordRef.current = undefined;
        if (pendingUndoRef.current) {
          const pending = pendingUndoRef.current;
          pendingUndoRef.current = undefined;
          showUndoNotice({ kind: 'undo', record: pending.record, title: pending.title });
        } else {
          setUndoNotice(undefined);
        }
      }
    }, UNDO_WINDOW_MS);
  }

  function dismissUndoNotice() {
    clearUndoTimer();
    undoRecordRef.current = undefined;
    setUndoNotice(undefined);
    if (pendingUndoRef.current) {
      const pending = pendingUndoRef.current;
      pendingUndoRef.current = undefined;
      showUndoNotice({ kind: 'undo', record: pending.record, title: pending.title });
    }
  }

  async function checkOne(product: TrackedProduct) {
    if (checkingAll || loading || checkingIdsRef.current.has(product.id)) {
      return;
    }
    checkingIdsRef.current.add(product.id);
    setCheckingProductIds(new Set(checkingIdsRef.current));
    setCheckErrors((current) => {
      if (!(product.id in current)) { return current; }
      const next = { ...current };
      delete next[product.id];
      return next;
    });
    let checkFailed = false;
    try {
      await checkProductById(product.id);
    } catch {
      checkFailed = true;
    }
    let reloadFailed = false;
    try {
      await loadProducts();
    } catch {
      reloadFailed = true;
    }
    if (!mounted.current) {
      return;
    }
    checkingIdsRef.current.delete(product.id);
    setCheckingProductIds(new Set(checkingIdsRef.current));
    if (checkFailed || reloadFailed) {
      setCheckErrors((current) => ({
        ...current,
        [product.id]: reloadFailed && !checkFailed
          ? "Couldn't refresh this product. Try again."
          : "Couldn't check price. Try again."
      }));
    }
  }

  async function removeProductWithUndo(product: TrackedProduct) {
    if (undoingRef.current) {
      return;
    }
    let record: DeletedTrackedProduct | undefined;
    try {
      record = await deleteTrackedProductWithRecovery(product.id);
    } catch {
      if (mounted.current) {
        if (undoRecordRef.current) {
          // Report the failed removal without discarding the active Undo
          // recovery and its remaining countdown.
          setCheckNotice('Could not remove the product. Try again.');
        } else {
          showUndoNotice({ kind: 'error', message: 'Could not remove the product. Try again.' });
        }
      }
      return;
    }
    if (!mounted.current) {
      return;
    }
    if (!record) {
      await loadProducts().catch(() => undefined);
      return;
    }
    if (undoingRef.current) {
      // An Undo started while this delete was in flight. Roll this removal
      // back rather than replacing the active recovery notice; if the
      // rollback fails, surface it once the active Undo has settled.
      const rolledBack = await restoreDeletedTrackedProduct(record).catch(() => false);
      if (rolledBack) {
        await loadProducts().catch(() => undefined);
        return;
      }
      pendingUndoRef.current = { record, title: product.title };
    }
    setProducts((current) => current.filter((entry) => entry.id !== product.id));
    setCheckErrors((current) => {
      if (!(product.id in current)) { return current; }
      const next = { ...current };
      delete next[product.id];
      return next;
    });
    setSelectedProductIds((current) => {
      if (!current.has(product.id)) { return current; }
      const next = new Set(current);
      next.delete(product.id);
      return next;
    });
    setActionProductId(undefined);
    if (!pendingUndoRef.current) {
      showUndoNotice({ kind: 'undo', record, title: product.title });
    }
    await loadProducts().catch(() => undefined);
  }

  async function undoLastRemoval() {
    const currentNotice = undoNotice;
    if (!currentNotice || currentNotice.kind !== 'undo' || undoingRef.current) {
      return;
    }
    undoingRef.current = true;
    setUndoing(true);
    clearUndoTimer();
    const { record, title } = currentNotice;
    try {
      const restored = await restoreDeletedTrackedProduct(record);
      if (!mounted.current) { return; }
      let reloadFailed = false;
      try {
        await loadProducts();
      } catch {
        reloadFailed = true;
      }
      if (!mounted.current) { return; }
      if (undoRecordRef.current !== record) {
        return;
      }
      if (restored) {
        if (reloadFailed) {
          showUndoNotice({ kind: 'error', message: "Product restored, but the list couldn't refresh. Pull to refresh." });
        } else {
          undoRecordRef.current = undefined;
          setUndoNotice(undefined);
        }
      } else {
        // restoreDeletedTrackedProduct returns false for any occupant of the
        // ID, so only treat it as recovered if the exact product is back.
        if (reloadFailed) {
          if (undoRecordRef.current === record) {
            showUndoNotice({ kind: 'undo', record, title, error: "Couldn't refresh. Tap Retry." });
          }
        } else {
          const existing = await getTrackedProduct(record.product.id).catch(() => undefined);
          if (!mounted.current) { return; }
          if (undoRecordRef.current === record) {
            if (existing && existing.createdAt === record.product.createdAt) {
              undoRecordRef.current = undefined;
              setUndoNotice(undefined);
            } else {
              showUndoNotice({ kind: 'undo', record, title, error: "Couldn't restore: that product ID is already in use." });
            }
          }
        }
      }
    } catch {
      if (mounted.current && undoRecordRef.current === record) {
        showUndoNotice({ kind: 'undo', record, title, error: "Couldn't restore. Tap Retry." });
      }
    } finally {
      if (pendingUndoRef.current && mounted.current) {
        const pending = pendingUndoRef.current;
        if (undoRecordRef.current) {
          // The active Undo still needs its Retry notice; roll back the
          // queued removal so it is not silently lost. Keep the queued
          // record if that rollback fails, and retry on the next attempt.
          const rolledBack = await restoreDeletedTrackedProduct(pending.record).catch(() => false);
          if (rolledBack) {
            pendingUndoRef.current = undefined;
            await loadProducts().catch(() => undefined);
          }
        } else {
          pendingUndoRef.current = undefined;
          showUndoNotice({ kind: 'undo', record: pending.record, title: pending.title });
        }
      }
      undoingRef.current = false;
      if (mounted.current) {
        setUndoing(false);
      }
    }
  }

  const [oosExpanded, setOosExpanded] = useState(false);

  const visibleProducts = useMemo(() => products.filter((product) => Boolean(product.isArchived) === showArchived), [products, showArchived]);
  const trackedSites = useMemo(() => {
    const sites = new Set<SiteKey>(getWatchlistSites(visibleProducts));
    if (!showArchived) {
      for (const link of watchedLinks) { sites.add(link.siteKey); }
    }
    return [...sites];
  }, [visibleProducts, watchedLinks, showArchived]);
  const folders = useMemo(() => getWatchlistFolders(products), [products]);
  const filteredProducts = useMemo(() => {
    if (itemTypeFilter === 'watched_lists') { return []; }
    return searchWatchlistProducts(
      sortWatchlistProducts(filterWatchlistProducts(visibleProducts, storeFilters, { folder: folderFilter }), sort),
      searchQuery
    );
  }, [visibleProducts, storeFilters, folderFilter, sort, searchQuery, itemTypeFilter]);
  const filteredWatchedLinks = useMemo(() => {
    if (showArchived || selectedProductIds.size > 0 || itemTypeFilter === 'products' || folderFilter) {
      return [] as WatchedLink[];
    }
    const query = searchQuery.trim().toLowerCase();
    const matching = watchedLinks.filter((link) => {
      if (storeFilters.length > 0 && !storeFilters.includes(link.siteKey)) { return false; }
      if (!query) { return true; }
      const source = getWatchedListSource(link.siteKey);
      return [link.label, source?.displayName, source?.shortName]
        .filter((value): value is string => Boolean(value))
        .some((value) => value.toLowerCase().includes(query));
    });
    if (sort === 'recently_updated') {
      return [...matching].sort((left, right) => watchedLinkActivityTime(right) - watchedLinkActivityTime(left) || right.createdAt.localeCompare(left.createdAt));
    }
    if (sort === 'name') {
      return [...matching].sort((left, right) => left.label.localeCompare(right.label));
    }
    // Watched lists have no single price/drop/target; keep them grouped in a
    // stable unread/new/recent order while products use the chosen sort.
    return sortWatchedListsForDisplay(matching);
  }, [watchedLinks, showArchived, selectedProductIds, itemTypeFilter, folderFilter, storeFilters, searchQuery, sort]);
  const selectedProducts = useMemo(
    () => products.filter((product) => selectedProductIds.has(product.id)),
    [products, selectedProductIds]
  );
  const shouldPauseSelected = selectedProducts.length > 0 && selectedProducts.every((product) => product.isActive);
  const inStock = filteredProducts.filter((p) => p.lastAvailability !== 'out_of_stock');
  const oos = filteredProducts.filter((p) => p.lastAvailability === 'out_of_stock');
  const displayItems = useMemo<WatchlistDisplayItem[]>(() => {
    const listItems = filteredWatchedLinks.map((link) => ({
      kind: 'watched_list' as const,
      link,
      title: link.label,
      time: watchedLinkActivityTime(link)
    }));
    const productItems = inStock.map((product) => ({
      kind: 'product' as const,
      product,
      title: product.title,
      time: Date.parse(product.updatedAt) || 0
    }));
    if (!listItems.length) { return productItems; }
    if (!productItems.length) { return listItems; }
    if (sort === 'recently_updated' || sort === 'name') {
      return [...listItems, ...productItems].sort((left, right) => (
        sort === 'name'
          ? left.title.localeCompare(right.title)
          : (right.time - left.time) || left.title.localeCompare(right.title)
      ));
    }
    return [...listItems, ...productItems];
  }, [filteredWatchedLinks, inStock, sort]);
  const activeControlCount = (itemTypeFilter !== 'all' ? 1 : 0) + (storeFilters.length > 0 ? 1 : 0) + (folderFilter ? 1 : 0) + (sort !== 'recently_updated' ? 1 : 0) + (searchQuery.trim() ? 1 : 0);
  const activeControlSummary = [
    itemTypeFilter === 'all' ? undefined : WATCHLIST_ITEM_TYPE_OPTIONS.find((option) => option.value === itemTypeFilter)?.label,
    storeFilters.length > 0 ? storeFilters.map((site) => getSiteByKey(site).shortName).join(', ') : undefined,
    folderFilter,
    sort === 'recently_updated' ? undefined : WATCHLIST_SORT_OPTIONS.find((option) => option.value === sort)?.label,
    searchQuery.trim() ? `“${searchQuery.trim()}”` : undefined
  ].filter(Boolean).join(' · ');
  const visibleListCount = filteredWatchedLinks.length;
  const visibleProductCount = filteredProducts.length;
  const countLabel = showArchived
    ? 'Archived'
    : itemTypeFilter === 'watched_lists'
      ? `${visibleListCount} ${visibleListCount === 1 ? 'list' : 'lists'}`
      : itemTypeFilter === 'products'
        ? `${visibleProductCount} ${visibleProductCount === 1 ? 'item' : 'items'}`
        : visibleListCount
          ? `${visibleListCount} ${visibleListCount === 1 ? 'list' : 'lists'} · ${visibleProductCount} ${visibleProductCount === 1 ? 'item' : 'items'}`
          : `${visibleProductCount} ${visibleProductCount === 1 ? 'item' : 'items'}`;
  const hasAnyItems = products.length > 0 || watchedLinks.length > 0;
  const hasVisibleItems = filteredProducts.length > 0 || filteredWatchedLinks.length > 0;
  const watchingListOnly = itemTypeFilter === 'watched_lists';
  const checkAllDisabled = loading || checkingAll || checkingProductIds.size > 0 || !hasAnyItems;
  const checkingAllLabel = checkProgress?.phase === 'lists'
    ? `Checking lists ${checkProgress.done}/${checkProgress.total}…`
    : checkProgress?.phase === 'prices' ? 'Checking prices…' : 'Checking…';
  const actionProduct = actionProductId === undefined ? undefined : products.find((product) => product.id === actionProductId);

  function clearControls() {
    setItemTypeFilter('all');
    setStoreFilters([]);
    setFolderFilter(undefined);
    setSort('recently_updated');
    setSearchQuery('');
  }

  function toggleSelection(id: number) {
    setSelectedProductIds((selected) => {
      const next = new Set(selected);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  function startSelection(id: number) {
    setSelectedProductIds((selected) => new Set(selected).add(id));
  }

  function renderProductRow(product: TrackedProduct) {
    const selecting = selectedProductIds.size > 0;
    const isChecking = checkingProductIds.has(product.id);
    const canRecheck = !selecting && !isChecking && !checkingAll && !loading;
    return (
      <SwipeableProductRow
        key={`product-${product.id}`}
        productId={product.id}
        disabled={selecting}
        checking={isChecking}
        recheckBlocked={checkingAll || loading}
        onRecheck={() => { checkOne(product).catch(() => undefined); }}
        onDelete={() => { removeProductWithUndo(product).catch(() => undefined); }}
      >
        <ProductCard
          product={product}
          onPress={() => selecting ? toggleSelection(product.id) : navigate({ name: 'detail', id: product.id })}
          onLongPress={() => startSelection(product.id)}
          selected={selectedProductIds.has(product.id)}
          checking={isChecking}
          checkError={checkErrors[product.id]}
          onRecheck={canRecheck ? () => { checkOne(product).catch(() => undefined); } : undefined}
          onRemove={selecting ? undefined : () => { removeProductWithUndo(product).catch(() => undefined); }}
          onMore={selecting ? undefined : () => setActionProductId(product.id)}
        />
      </SwipeableProductRow>
    );
  }

  async function applyBulk(update: Parameters<typeof updateTrackedProducts>[1]) {
    await updateTrackedProducts([...selectedProductIds], update);
    setSelectedProductIds(new Set());
    setShowBulkFolderPicker(false);
    await loadProducts();
  }

  function confirmBulkDelete() {
    const count = selectedProductIds.size;
    Alert.alert(`Delete ${count} ${count === 1 ? 'product' : 'products'}?`, 'Their saved price history will be removed.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => {
        await deleteTrackedProducts([...selectedProductIds]);
        setSelectedProductIds(new Set());
        await loadProducts();
      } }
    ]);
  }

  useEffect(() => {
    setStoreFilters((current) => {
      const next = current.filter((site) => trackedSites.includes(site));
      return next.length === current.length ? current : next;
    });
  }, [trackedSites]);

  useEffect(() => {
    if (folderFilter && !folders.includes(folderFilter)) {
      setFolderFilter(undefined);
    }
  }, [folderFilter, folders]);

  return (
    <View style={styles.app}>
      <ScrollView
        testID="watchlist-scroll"
        style={styles.flex}
        contentContainerStyle={[styles.screenContent, styles.watchlistContent]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.watchlistBanner}>
          <View testID="screen-brand-row" style={styles.watchlistBrandRow}>
            <View testID="screen-brand-lockup" style={styles.watchlistBrandLockup}>
              <Image source={require('./assets/app-icon/qeemat-q-tag.png')} style={styles.watchlistBrandIcon} />
              <AppText weight="bold" style={styles.watchlistBrand}>Qeemat</AppText>
            </View>
            <View style={styles.watchlistHeaderActions}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={searchExpanded ? 'Close watchlist search' : 'Search watchlist'}
                accessibilityState={{ expanded: searchExpanded }}
                onPress={() => {
                  setSearchExpanded((value) => !value);
                  if (searchExpanded) {
                    setSearchQuery('');
                  }
                }}
                style={styles.watchlistSearchButton}
              >
                <Search size={23} color={colors.surface} />
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={showUpdateDot ? 'Open recent activity, update available' : 'Open recent activity'} onPress={() => navigate({ name: 'tabs', tab: 'activity' })} style={styles.watchlistSearchButton}>
                <Bell size={22} color={colors.surface} />
                {showUpdateDot ? <View style={styles.watchlistUpdateDot} /> : null}
              </Pressable>
            </View>
          </View>
        <View style={styles.titleRow}>
          <View style={styles.flex}>
            <AppText weight="bold" accessibilityRole="header" style={styles.watchlistBannerTitle}>
              Watchlist
            </AppText>
          </View>
          <View style={styles.watchlistBannerCount}>
            <Bookmark size={14} color={colors.surface} />
            <AppText weight="semibold" style={styles.watchlistBannerCountText}>
            {countLabel}
            </AppText>
          </View>
        </View>
        {searchExpanded ? (
          <View style={styles.watchlistBannerSearch}>
            <Search size={18} color={colors.textMuted} />
            <AppTextInput
              bare
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Search watchlist by product, list, store or folder"
              autoFocus
              autoCorrect={false}
              accessibilityLabel="Search watchlist items"
              returnKeyType="search"
              inputStyle={styles.watchlistSearchInput}
            />
            {searchQuery ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Clear watchlist search" hitSlop={8} onPress={() => setSearchQuery('')}>
                <X size={18} color={colors.textMuted} />
              </Pressable>
            ) : null}
          </View>
        ) : null}
        </View>
        <View style={styles.watchlistToolbar}>
        <Pressable accessibilityRole="button" accessibilityLabel={activeControlCount > 0 ? `Filter and sort, ${activeControlCount} active` : 'Filter and sort'} onPress={() => setShowControls(true)} style={({ pressed }) => [styles.controlsButton, pressed && styles.storeFilterButtonPressed]}>
          <SlidersHorizontal size={18} color={colors.surface} />
          <AppText weight="semibold" style={styles.watchlistFilterText}>Filter & sort</AppText>
          {activeControlCount > 0 ? <View style={styles.controlsCount}><AppText weight="bold" style={styles.controlsCountText}>{activeControlCount}</AppText></View> : null}
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={showArchived ? 'Show active products' : 'Show archived products'}
          accessibilityState={{ selected: showArchived }}
          onPress={() => { setShowArchived((value) => { if (!value) { setItemTypeFilter('all'); } return !value; }); setSelectedProductIds(new Set()); }}
          style={[styles.toolbarIconButton, showArchived && styles.toolbarIconButtonActive]}
        >
          <Archive size={18} color={showArchived ? colors.surface : colors.primary} />
        </Pressable>
        <View style={styles.flex} />
        {selectedProductIds.size === 0 ? (
          <Pressable
            testID="watchlist-check-all"
            accessibilityRole="button"
            accessibilityLabel={checkingAll
              ? (checkProgress?.phase === 'prices'
                ? 'Checking all prices'
                : checkProgress?.phase === 'lists'
                  ? `Checking watched lists, ${checkProgress.done} of ${checkProgress.total}`
                  : 'Checking all prices and watched lists')
              : 'Check all prices and watched lists'}
            accessibilityState={{ disabled: checkAllDisabled, busy: checkingAll }}
            disabled={checkAllDisabled}
            onPress={checkAll}
            style={({ pressed }) => [styles.watchlistRecheck, checkAllDisabled && styles.watchlistRecheckDisabled, pressed && styles.storeFilterButtonPressed]}
          >
            {checkingAll ? <ActivityIndicator size="small" color={colors.primary} /> : <RefreshCcw size={18} color={colors.primary} />}
            <AppText weight="semibold" style={styles.controlsButtonText}>{checkingAll ? checkingAllLabel : 'Check all'}</AppText>
          </Pressable>
        ) : null}
        </View>
        {checkNotice ? (
          <Surface variant="accent" padding="sm" style={styles.watchedLinksNotice}>
            <AppText testID="watchlist-check-notice" accessibilityLiveRegion="polite">{checkNotice}</AppText>
          </Surface>
        ) : null}
        {activeControlSummary ? (
          <View style={styles.activeControlsRow}>
            <AppText muted numberOfLines={1} style={styles.activeControlsSummary}>{activeControlSummary}</AppText>
            <Pressable accessibilityRole="button" onPress={clearControls}><AppText weight="semibold" style={styles.clearControlsText}>Clear</AppText></Pressable>
          </View>
        ) : null}
        {selectedProductIds.size > 0 ? <View style={styles.selectionHeader}><AppText weight="bold">{selectedProductIds.size} selected</AppText><Pressable accessibilityRole="button" onPress={() => setSelectedProductIds(new Set())}><AppText weight="semibold" style={styles.clearControlsText}>Cancel</AppText></Pressable></View> : null}

        <WatchlistControlsSheet
          visible={showControls}
          onClose={() => setShowControls(false)}
          sites={trackedSites}
          folders={folders}
          storeFilters={storeFilters}
          folderFilter={folderFilter}
          sort={sort}
          itemTypeFilter={itemTypeFilter}
          allowWatchedLists={!showArchived}
          onStoreFilters={setStoreFilters}
          onFolderFilter={setFolderFilter}
          onSort={setSort}
          onItemTypeFilter={setItemTypeFilter}
          onClear={clearControls}
        />

        {loading ? <ActivityIndicator color={colors.primary} /> : null}
        {!loading && !hasAnyItems ? <EmptyWatchlist onAddProduct={() => navigate({ name: 'add' })} onAddList={() => navigate({ name: 'addList' })} /> : null}
        {!loading && showArchived && visibleProducts.length === 0 ? (
          <Surface padding="lg" style={styles.emptyCard}>
            <View style={styles.emptyIcon}>
              <Archive size={24} color={colors.primary} />
            </View>
            <AppText weight="bold" style={styles.emptyTitle}>Nothing archived yet</AppText>
            <AppText muted style={styles.emptyCopy}>Archived products keep their price history and appear here.</AppText>
            <PrimaryButton label="Show active products" variant="outline" onPress={() => setShowArchived(false)} style={styles.emptyButton} />
          </Surface>
        ) : null}
        {!loading && hasAnyItems && !hasVisibleItems && !(showArchived && visibleProducts.length === 0) ? (
          <Surface padding="lg" style={styles.emptyCard}>
            <View style={styles.emptyIcon}>
              {watchingListOnly && watchedLinks.length === 0
                ? <Bookmark size={24} color={colors.primary} />
                : searchQuery.trim() ? <Search size={24} color={colors.primary} /> : <SlidersHorizontal size={24} color={colors.primary} />}
            </View>
            <AppText weight="bold" style={styles.emptyTitle}>
              {watchingListOnly && watchedLinks.length === 0
                ? 'No watched lists yet'
                : searchQuery.trim() ? 'No items match your search' : 'No items match these filters'}
            </AppText>
            <AppText muted style={styles.emptyCopy}>
              {watchingListOnly && watchedLinks.length === 0
                ? 'Track a category, brand, sale, search or filtered listing page as a watched list. New products will appear as a preview on its card.'
                : searchQuery.trim()
                  ? `Nothing matches “${searchQuery.trim()}”. Try a product name, list name, store or folder.`
                  : 'Change or clear the show, store, folder and sort controls to see your items.'}
            </AppText>
            {watchingListOnly && watchedLinks.length === 0 ? (
              <PrimaryButton label="Track a list" variant="outline" onPress={() => navigate({ name: 'addList' })} style={styles.emptyButton} />
            ) : (
              <PrimaryButton
                label={searchQuery.trim() ? 'Clear search' : 'Clear filters'}
                variant="outline"
                onPress={searchQuery.trim() ? () => setSearchQuery('') : clearControls}
                style={styles.emptyButton}
              />
            )}
          </Surface>
        ) : null}

        {!watchingListOnly && oos.length > 0 ? (
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: oosExpanded }} style={styles.oosSection} onPress={() => setOosExpanded((v) => !v)}>
            <View style={styles.oosHeader}>
              <View style={styles.oosDot} />
              <AppText weight="semibold" style={styles.oosLabel}>
                Out of Stock
              </AppText>
              <AppText style={styles.oosCount}>
                {oos.length} {oos.length === 1 ? 'item' : 'items'}
              </AppText>
              <View style={styles.oosThumbnails}>
                {oos.slice(0, 4).map((p, i) => (
                  p.imageUrl ? (
                    <Image
                      key={p.id}
                      source={{ uri: p.imageUrl }}
                      style={[styles.oosThumb, i > 0 && { marginLeft: -8 }]}
                      resizeMode="cover"
                    />
                  ) : null
                ))}
              </View>
              {oosExpanded ? (
                <ChevronUp size={16} color={colors.textMuted} />
              ) : (
                <ChevronDown size={16} color={colors.textMuted} />
              )}
            </View>
          </Pressable>
        ) : null}

        {!watchingListOnly && oos.length > 0 && oosExpanded ? (
          <View testID="watchlist-list" style={styles.watchlistCardList}>
            {oos.map(renderProductRow)}
          </View>
        ) : null}

        <View testID="watchlist-list" style={styles.watchlistCardList}>
          {displayItems.map((item) => (
            item.kind === 'watched_list'
              ? <WatchedListTile key={`list-${item.link.id}`} link={item.link} onOpen={() => navigate({ name: 'watchedList', id: item.link.id })} />
              : renderProductRow(item.product)
          ))}
        </View>
      </ScrollView>
      {undoNotice ? (
        <View pointerEvents="box-none" style={styles.undoSnackbarWrap}>
          <View testID="watchlist-undo-bar" accessibilityLiveRegion="polite" style={styles.undoSnackbar}>
            {undoNotice.kind === 'undo' ? (
              <>
                <Trash2 size={17} color={colors.red} />
                <View style={styles.undoSnackbarCopy}>
                  <AppText weight="semibold" numberOfLines={1} style={styles.undoSnackbarTitle}>{undoNotice.title}</AppText>
                  <AppText muted style={[styles.undoSnackbarSubtitle, undoNotice.error && styles.undoSnackbarSubtitleError]}>
                    {undoNotice.error ?? 'Removed from watchlist'}
                  </AppText>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={undoNotice.error ? `Retry restoring ${undoNotice.title}` : `Undo removing ${undoNotice.title}`}
                  accessibilityState={{ disabled: undoing, busy: undoing }}
                  disabled={undoing}
                  onPress={() => { undoLastRemoval().catch(() => undefined); }}
                  style={({ pressed }) => [styles.undoButton, pressed && styles.storeFilterButtonPressed]}
                >
                  {undoing ? <ActivityIndicator size="small" color={colors.primary} /> : <AppText weight="bold" style={styles.undoButtonText}>{undoNotice.error ? 'Retry' : 'Undo'}</AppText>}
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="Dismiss removal notice" onPress={dismissUndoNotice} hitSlop={8} style={styles.undoDismiss}>
                  <X size={16} color={colors.textMuted} />
                </Pressable>
              </>
            ) : (
              <>
                <CircleAlert size={17} color={colors.red} />
                <AppText style={styles.undoSnackbarError}>{undoNotice.message}</AppText>
                <Pressable accessibilityRole="button" accessibilityLabel="Dismiss error" onPress={dismissUndoNotice} hitSlop={8} style={styles.undoDismiss}>
                  <X size={16} color={colors.textMuted} />
                </Pressable>
              </>
            )}
          </View>
        </View>
      ) : null}
      {selectedProductIds.size > 0 ? <View style={styles.bulkActionBar}>
        <BulkActionButton label="Move" icon={<FolderInput size={20} color={colors.primary} />} onPress={() => setShowBulkFolderPicker(true)} />
        <BulkActionButton label={shouldPauseSelected ? 'Pause' : 'Resume'} icon={<Pause size={20} color={colors.primary} />} onPress={() => applyBulk({ isActive: !shouldPauseSelected })} />
        <BulkActionButton label={showArchived ? 'Restore' : 'Archive'} icon={<Archive size={20} color={colors.primary} />} onPress={() => applyBulk({ isArchived: !showArchived })} />
        <BulkActionButton label="Delete" icon={<Trash2 size={20} color={colors.red} />} destructive onPress={confirmBulkDelete} />
      </View> : <Pressable accessibilityRole="button" accessibilityLabel="Add a product or list" style={styles.fab} onPress={() => setShowAddChooser(true)}>
        <Plus size={30} color={colors.surface} />
      </Pressable>}
      <TrackChooserSheet
        visible={showAddChooser}
        onClose={() => setShowAddChooser(false)}
        onTrackProduct={() => { setShowAddChooser(false); navigate({ name: 'add' }); }}
        onTrackList={() => { setShowAddChooser(false); navigate({ name: 'addList' }); }}
      />
      <WatchlistItemActionsSheet
        visible={Boolean(actionProduct)}
        title={actionProduct?.title ?? ''}
        checking={actionProduct ? checkingProductIds.has(actionProduct.id) : false}
        recheckDisabled={checkingAll || loading}
        onClose={() => setActionProductId(undefined)}
        onRecheck={() => {
          if (actionProduct) {
            setActionProductId(undefined);
            checkOne(actionProduct).catch(() => undefined);
          }
        }}
        onRemove={() => {
          if (actionProduct) {
            setActionProductId(undefined);
            removeProductWithUndo(actionProduct).catch(() => undefined);
          }
        }}
      />
      <BulkEditSheet visible={showBulkFolderPicker} folders={folders} selectedCount={selectedProductIds.size} onClose={() => setShowBulkFolderPicker(false)} onApply={applyBulk} />
    </View>
  );
}

function BulkActionButton({ label, icon, destructive, onPress }: { label: string; icon: React.ReactNode; destructive?: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label} selected products`} onPress={onPress} style={({ pressed }) => [styles.bulkActionButton, pressed && styles.bulkActionButtonPressed]}>
      {icon}
      <AppText weight="semibold" style={destructive ? styles.bulkDeleteText : styles.bulkActionText}>{label}</AppText>
    </Pressable>
  );
}

function WatchedListTile({ link, onOpen }: { link: WatchedLink; onOpen: () => void }) {
  const { width, fontScale } = useWindowDimensions();
  const compact = isCompactLayout(width, fontScale);
  const source = getWatchedListSource(link.siteKey);
  const unread = isWatchedLinkUnread(link);
  const newIds = new Set(link.newProductIds);
  const ordered = sortWatchedLinkProducts(link, 'new_first');
  const newProducts = ordered.filter((product) => newIds.has(product.id));
  // Up to four new-product images; the last tile carries a +N badge when
  // there are more. Opening/acknowledging the list keeps these images until
  // the next successful check replaces or clears newProductIds.
  const previewProducts = newProducts.slice(0, 4);
  const moreCount = Math.max(0, newProducts.length - previewProducts.length);
  const visibleCount = visibleWatchedLinkProducts(link).length;
  const checkedLabel = link.lastCheckedAt
    ? link.lastSuccessAt
      ? `Last checked: ${formatRelativeTime(link.lastCheckedAt)}`
      : `Last attempt: ${formatRelativeTime(link.lastCheckedAt)}`
    : 'Not checked yet';
  const countLabel = `${visibleCount} ${visibleCount === 1 ? 'product' : 'products'}`;
  const accessibilityLabel = [
    `Watched list ${link.label}`,
    source?.shortName ?? 'Store',
    countLabel,
    newProducts.length ? `${newProducts.length} new` : undefined,
    checkedLabel
  ].filter(Boolean).join(', ');
  return (
    <Pressable
      testID={`watched-list-tile-${link.id}`}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onOpen}
      style={({ pressed }) => [styles.watchedListCard, compact && styles.watchedListCardCompact, pressed && styles.watchedListCardPressed]}
    >
      <View testID={`watched-list-logo-${link.id}`} style={[styles.watchedListBrand, compact && styles.watchedListBrandCompact]}>
        <SiteIcon siteKey={link.siteKey} size={compact ? 28 : 32} />
      </View>
      <View style={styles.watchedListCardContent}>
        <View style={styles.watchedListCardTitleRow}>
          <AppText weight="semibold" numberOfLines={2} style={styles.watchedListCardTitle}>{link.label}</AppText>
          {newProducts.length ? (
            <View style={[styles.watchedLinkNewBadge, !unread && styles.watchedListTileBadgeRead]}>
              {unread ? <View testID={`watched-list-tile-dot-${link.id}`} style={styles.watchedListUnreadDot} /> : null}
              <AppText weight="bold" style={styles.watchedLinkNewBadgeText}>{newProducts.length} new</AppText>
            </View>
          ) : null}
        </View>
        {previewProducts.length > 0 ? (
          <View style={[styles.watchedListNewImagesRow, compact && styles.watchedListNewImagesRowCompact]}>
            {previewProducts.map((product, index) => {
              const showMore = moreCount > 0 && index === previewProducts.length - 1;
              return (
                <View
                  key={product.id}
                  testID={`watched-list-new-image-${link.id}-${product.id}`}
                  style={[styles.watchedListNewImageTile, compact && styles.watchedListNewImageTileCompact]}
                >
                  {product.imageUrl ? (
                    <Image source={productImageSource(product.imageUrl, link.siteKey)} style={styles.watchedListNewImage} resizeMode="contain" accessibilityLabel="" />
                  ) : (
                    <ImageOff size={18} color={colors.textMuted} />
                  )}
                  {showMore ? (
                    <View testID={`watched-list-new-more-${link.id}`} style={styles.watchedListNewMore}>
                      <AppText weight="bold" style={styles.watchedListNewMoreText}>+{moreCount}</AppText>
                    </View>
                  ) : null}
                </View>
              );
            })}
            <View style={styles.watchedListCardChevron}>
              <ChevronRight size={18} color={colors.textMuted} />
            </View>
          </View>
        ) : (
          <>
            <View style={styles.watchedListCardMetaRow}>
              <Bookmark size={13} color={colors.primary} />
              <AppText muted style={styles.watchedListCardMeta}>{source?.shortName ?? 'List'} · {countLabel}</AppText>
            </View>
            <View style={styles.watchedListCardFooter}>
              <AppText muted style={styles.watchedListCardMeta}>{checkedLabel}</AppText>
              <ChevronRight size={16} color={colors.textMuted} />
            </View>
          </>
        )}
        {link.lastError ? (
          <View style={styles.watchedLinkErrorRow}>
            <CircleAlert size={14} color={colors.red} />
            <AppText style={styles.watchedLinkErrorText} numberOfLines={2}>{link.lastError}</AppText>
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

function TrackChooserSheet({
  visible,
  onClose,
  onTrackProduct,
  onTrackList
}: {
  visible: boolean;
  onClose: () => void;
  onTrackProduct: () => void;
  onTrackList: () => void;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.controlSheetOverlay}>
        <Pressable accessible={false} importantForAccessibility="no" style={styles.controlSheetBackdrop} onPress={onClose} />
        <View testID="track-chooser-sheet" style={styles.controlSheet}>
          <View style={styles.controlSheetHeader}>
            <View style={styles.flex}>
              <AppText weight="bold" accessibilityRole="header" style={styles.controlSheetTitle}>Track something</AppText>
              <AppText muted style={styles.fieldHint}>Choose what Qeemat should watch for you.</AppText>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={styles.controlSheetClose}>
              <X size={20} color={colors.text} />
            </Pressable>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Track a product"
            onPress={onTrackProduct}
            style={({ pressed }) => [styles.trackChooserOption, pressed && styles.watchedListTilePressed]}
          >
            <View style={styles.trackChooserIcon}><Bell size={20} color={colors.primary} /></View>
            <View style={styles.flex}>
              <AppText weight="semibold" style={styles.trackChooserTitle}>Track a product</AppText>
              <AppText muted style={styles.trackChooserCopy}>A single item — price, target and stock alerts.</AppText>
            </View>
            <ChevronRight size={18} color={colors.textMuted} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Track a list"
            onPress={onTrackList}
            style={({ pressed }) => [styles.trackChooserOption, pressed && styles.watchedListTilePressed]}
          >
            <View style={styles.trackChooserIcon}><Bookmark size={20} color={colors.primary} /></View>
            <View style={styles.flex}>
              <AppText weight="semibold" style={styles.trackChooserTitle}>Track a list</AppText>
              <AppText muted style={styles.trackChooserCopy}>A category, brand, sale, search or filtered listing page — new products appear at the top.</AppText>
            </View>
            <ChevronRight size={18} color={colors.textMuted} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Not now" onPress={onClose} style={styles.trackChooserCancel}>
            <AppText weight="semibold" style={styles.clearControlsText}>Not now</AppText>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

function EmptyWatchlist({ onAddProduct, onAddList }: { onAddProduct: () => void; onAddList: () => void }) {
  return (
    <Surface testID="empty-watchlist" padding="lg" style={styles.emptyCard}>
      <View style={styles.emptyIcon}>
        <Bell size={24} color={colors.primary} />
      </View>
      <AppText weight="bold" style={styles.emptyTitle}>
        Track a product or a list
      </AppText>
      <AppText muted style={styles.emptyCopy}>
        Track a single product for price history, or a store listing or search page for new-product alerts.
      </AppText>
      <View style={styles.emptyActions}>
        <PrimaryButton label="Track a product" onPress={onAddProduct} style={styles.emptyButton} />
        <PrimaryButton label="Track a list" variant="outline" onPress={onAddList} style={styles.emptyButton} />
      </View>
    </Surface>
  );
}

function useOrganizationOptions() {
  const [products, setProducts] = useState<TrackedProduct[]>([]);

  useEffect(() => {
    let active = true;
    listTrackedProducts().then((items) => {
      if (active && items.length > 0) {
        setProducts(items);
      }
    });

    return () => {
      active = false;
    };
  }, []);

  return useMemo(() => ({
    folders: getWatchlistFolders(products)
  }), [products]);
}

function FolderPicker({ value, folders, onChange }: { value: string; folders: string[]; onChange: (value: string) => void }) {
  return (
    <View style={styles.fieldGroup}>
      <AppText weight="semibold">Folder</AppText>
      <AppText muted style={styles.fieldHint}>Choose an existing folder or name a new one.</AppText>
      {folders.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.collectionPickerRail}>
          {folders.map((folder) => {
            const selected = folder.localeCompare(value, undefined, { sensitivity: 'accent' }) === 0;
            return (
              <Pressable
                key={folder}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => onChange(folder)}
                style={({ pressed }) => [styles.collectionPickerChip, selected && styles.collectionPickerChipSelected, pressed && styles.storeFilterButtonPressed]}
              >
                <AppText weight="semibold" style={[styles.collectionPickerChipText, selected && styles.collectionPickerChipTextSelected]}>{folder}</AppText>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}
      <AppTextInput value={value} onChangeText={onChange} placeholder="e.g. Running" accessibilityLabel="Folder name" />
    </View>
  );
}

export function AddScreen({ initialUrl, shareEventId, autoParse, returnTab, navigate }: { initialUrl?: string; shareEventId?: number; autoParse?: boolean; returnTab?: TabKey; navigate: (route: Route) => void }) {
  const [url, setUrl] = useState(initialUrl ?? '');
  const [parsedProduct, setParsedProduct] = useState<ParsedProduct | undefined>();
  const [loading, setLoading] = useState(false);
  const [saveState, setSaveState] = useState<TrackingSaveState>({ phase: 'idle' });
  const saving = saveState.phase === 'verifying' || saveState.phase === 'saving';
  const [error, setError] = useState<string | undefined>();
  const [checkPreference, setCheckPreference] = useState<CheckPreference>('daily');
  const [alertMode, setAlertMode] = useState<AlertMode>('price_drop');
  const [targetPrice, setTargetPrice] = useState('');
  const [minimumPriceDrop, setMinimumPriceDrop] = useState('');
  const [restockAlertEnabled, setRestockAlertEnabled] = useState(true);
  const [folder, setFolder] = useState('');
  const [productCategory, setProductCategory] = useState<ShoppingCategory>();
  const [categoryExcluded, setCategoryExcluded] = useState(false);
  const [categoryEdited, setCategoryEdited] = useState(false);
  const organizationOptions = useOrganizationOptions();
  const [selectedVariantAttributes, setSelectedVariantAttributes] = useState<VariantAttributes>({});
  const [trackingMatches, setTrackingMatches] = useState<TrackingMatch | undefined>();
  const scrollRef = useRef<ScrollView>(null);
  const shouldFocusParsedResult = useRef(false);
  const parseRequestId = useRef(0);

  const parseUrl = useCallback(async (sourceUrl: string) => {
    Keyboard.dismiss();
    setError(undefined);
    setParsedProduct(undefined);
    setProductCategory(undefined);
    setCategoryExcluded(false);
    setCategoryEdited(false);
    setSelectedVariantAttributes({});
    shouldFocusParsedResult.current = true;
    setLoading(true);
    const requestId = ++parseRequestId.current;
    const result = await fetchAndParseProduct(sourceUrl);
    if (requestId !== parseRequestId.current) {
      return;
    }
    if (result.ok) {
      setParsedProduct(result.product);
      setProductCategory(inferWatchlistCategory({ ...result.product, url: sourceUrl }));
    } else {
      shouldFocusParsedResult.current = false;
      setError(result.message);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (!initialUrl) {
      return;
    }

    parseRequestId.current += 1;
    setUrl(initialUrl);
    setParsedProduct(undefined);
    setSelectedVariantAttributes({});
    shouldFocusParsedResult.current = false;
    setError(undefined);
    setLoading(false);

    if (shareEventId !== undefined || autoParse) {
      parseUrl(initialUrl);
    }
  }, [initialUrl, shareEventId, autoParse, parseUrl]);

  const normalizedUrl = cleanUrl(normalizeUrl(url));
  const detectedSite = useMemo(() => detectSupportedSite(normalizedUrl), [normalizedUrl]);
  const targetPriceMinor = parseTargetPriceInput(targetPrice);
  const variants = useMemo(() => parsedProduct?.variants ?? [], [parsedProduct]);
  const allowOutOfStock = canTrackOutOfStockVariants(parsedProduct?.siteKey);
  const selectedVariant = useMemo(
    () => resolveSelectedVariant(variants, selectedVariantAttributes, allowOutOfStock),
    [variants, selectedVariantAttributes, allowOutOfStock]
  );
  const selectedCurrency = selectedVariant?.currency ?? parsedProduct?.currency ?? 'AED';
  const previewProduct = useMemo(() => {
    if (!parsedProduct || !selectedVariant) {
      return parsedProduct;
    }

    return {
      ...parsedProduct,
      imageUrl: selectedVariant.imageUrl ?? parsedProduct.imageUrl,
      priceMinor: selectedVariant.availability === 'out_of_stock' ? undefined : selectedVariant.priceMinor,
      rawPriceText: selectedVariant.availability === 'out_of_stock' ? undefined : parsedProduct.rawPriceText,
      currency: selectedVariant.currency ?? parsedProduct.currency,
      availability: selectedVariant.availability,
      sku: selectedVariant.sku ?? parsedProduct.sku,
      selectedVariant: toVariantSelection(selectedVariant)
    };
  }, [parsedProduct, selectedVariant]);

  useEffect(() => {
    let active = true;
    if (!parsedProduct) {
      setTrackingMatches(undefined);
      return () => { active = false; };
    }

    const selection = selectedVariant ? toVariantSelection(selectedVariant) : undefined;
    listTrackedProducts()
      .then((tracked) => {
        if (active) {
          setTrackingMatches(findTrackingMatches({ ...parsedProduct, selectedVariant: selection }, tracked));
        }
      })
      .catch(() => {
        if (active) {
          setTrackingMatches(undefined);
        }
      });

    return () => { active = false; };
  }, [parsedProduct, selectedVariant]);

  const siteKeyForPrefs = parsedProduct?.siteKey ?? detectedSite?.key;
  const checkOptions = useMemo(
    () => CHECK_OPTIONS.filter((opt) => availableCheckPreferences(siteKeyForPrefs).includes(opt.value)),
    [siteKeyForPrefs]
  );

  // Reset check preference if the current one is no longer valid for the site
  useEffect(() => {
    const valid = availableCheckPreferences(siteKeyForPrefs);
    if (valid.length > 0 && !valid.includes(checkPreference)) {
      setCheckPreference(valid[0]);
    }
  }, [siteKeyForPrefs]); // eslint-disable-line react-hooks/exhaustive-deps

  const focusParsedResult = useCallback((top: number) => {
    if (!shouldFocusParsedResult.current) {
      return;
    }

    shouldFocusParsedResult.current = false;
    requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({ y: Math.max(0, top - 12), animated: true });
    });
  }, []);

  function showTrackedProduct(id: number) {
    if (returnTab === 'opportunities') {
      Alert.alert(
        'Now tracking',
        'Qeemat will keep an eye on this option and let you know about meaningful price or stock changes.',
        [
          { text: 'Keep browsing', onPress: () => navigate({ name: 'tabs', tab: 'opportunities' }) },
          { text: 'Set target price', onPress: () => navigate({ name: 'trackingSettings', id }) }
        ]
      );
      return;
    }
    navigate({ name: 'detail', id });
  }

  function showDuplicate(product: TrackedProduct) {
    Alert.alert('Duplicate product',
      '"' + product.title + '" is already in your watchlist' + (product.variant?.label ? ' (' + product.variant.label + ')' : '') + '.',
      [
        { text: 'Open product', onPress: () => navigate({ name: 'detail', id: product.id }) },
        { text: 'Cancel', style: 'cancel' }
      ]);
  }

  async function saveProduct() {
    if (!parsedProduct || saving) { return; }
    if (trackingMatches?.exact) { showDuplicate(trackingMatches.exact); return; }
    setError(undefined);
    const productToSave = previewProduct ?? parsedProduct;
    const result = await saveTracking({
      parsed: productToSave, sourceUrl: normalizedUrl, checkPreference, alertMode,
      targetPriceMinor: alertMode === 'target_price' ? targetPriceMinor : undefined,
      minimumPriceDropMinor: alertMode === 'price_drop' ? parseTargetPriceInput(minimumPriceDrop) : undefined,
      restockAlertEnabled, folder, category: categoryEdited ? productCategory : undefined,
      categoryExcluded, variant: productToSave.selectedVariant
    }, (phase) => setSaveState({ phase }));
    setSaveState({ phase: 'settled', result });
    if (result.kind === 'error') { setError(result.message); }
    else if (result.kind === 'existing') { showDuplicate(result.product); }
    else { showTrackedProduct(result.id); }
  }

  return (
    <View style={styles.app}>
      <Header title="Track a product" onBack={() => navigate({ name: 'tabs', tab: returnTab ?? 'watchlist' })} />
      <ScrollView
        testID="add-scroll"
        ref={scrollRef}
        contentContainerStyle={[styles.screenContent, styles.addScreenContent]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <AppText muted style={styles.addIntroText}>
          Paste a supported product URL to start tracking locally.
        </AppText>
        <View style={styles.formSection}>
          <AppText weight="semibold" style={styles.formLabel}>
            Product URL
          </AppText>
          <AppTextInput
            leading={<Link2 size={18} color={colors.textMuted} />}
            value={url}
            onChangeText={(value) => {
              parseRequestId.current += 1;
              setUrl(value);
              setParsedProduct(undefined);
              setSelectedVariantAttributes({});
              shouldFocusParsedResult.current = false;
              setError(undefined);
              setLoading(false);
            }}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            placeholder="https://www.noon.com/..."
            containerStyle={detectedSite ? styles.inputDetected : undefined}
          />
          {detectedSite ? (
            <View style={styles.detectedSource}>
              <View style={styles.detectedSourceIcon}>
                <SiteIcon siteKey={detectedSite.key} size={18} />
                <Check size={14} color={colors.green} />
              </View>
              <View style={styles.detectedSourceCopy}>
                <AppText weight="semibold" style={styles.detectedText}>
                  {detectedSite.displayName} link detected
                </AppText>
                <AppText muted style={styles.detectedHint}>
                  Find the product to set your alerts. Select an option when the page provides one.
                </AppText>
              </View>
            </View>
          ) : null}
        </View>
        <PrimaryButton label="Find product" onPress={() => parseUrl(url)} disabled={!url.trim() || loading} loading={loading} />
        {!detectedSite ? <AddSupportedStores /> : null}
        {error ? (
          <View style={styles.errorBox}>
            <CircleAlert size={18} color={colors.red} />
            <AppText style={styles.errorBoxText}>{error}</AppText>
          </View>
        ) : null}
        {parsedProduct ? (
          <View style={styles.previewSection} onLayout={({ nativeEvent }) => focusParsedResult(nativeEvent.layout.y)}>
            <ProductPreview
              product={previewProduct ?? parsedProduct}
              storeName={detectedSite?.shortName ?? 'Store'}
              siteKey={parsedProduct.siteKey}
              awaitingVariantSelection={variants.length > 0 && !selectedVariant}
            />
            {trackingMatches?.exact ? (
              <View style={styles.trackingNoticeWarning}>
                <CircleAlert size={20} color={colors.amber} />
                <View style={styles.flex}>
                  <AppText weight="bold">Duplicate product</AppText>
                  <AppText style={styles.trackingWarningCopy}>
                    This product is already in your watchlist{trackingMatches.exact.variant?.label ? ` (${trackingMatches.exact.variant.label})` : ' at page level'}. Adding it again would create a duplicate.
                  </AppText>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Open tracked product"
                  hitSlop={6}
                  onPress={() => navigate({ name: 'detail', id: trackingMatches.exact!.id })}
                  style={({ pressed }) => [styles.noticeActionButton, pressed && styles.storeFilterButtonPressed]}
                >
                  <AppText weight="semibold" style={styles.noticeActionText}>Open product</AppText>
                </Pressable>
              </View>
            ) : trackingMatches?.sameProduct.length ? (
              <View style={styles.trackingNoticeInfo}>
                <Check size={18} color={colors.primary} />
                <View style={styles.flex}>
                  <AppText weight="semibold">Adding another option</AppText>
                  <AppText muted style={styles.fieldHint}>
                    You already track {trackingMatches.sameProduct.map((item) => trackingOptionLabel(item)).join(', ')}. Each option is tracked as a separate item.
                  </AppText>
                </View>
              </View>
            ) : null}
            {variants.length > 0 ? (
              <View style={styles.variantSection}>
                <AppText weight="semibold" style={styles.formLabel}>
                  Choose variant
                </AppText>
                <VariantSelector
                  variants={variants}
                  allowOutOfStock={allowOutOfStock}
                  selectedAttributes={selectedVariantAttributes}
                  onSelect={(name, value) =>
                    setSelectedVariantAttributes((current) => updateSelectedVariantAttributes(variants, current, name, value, allowOutOfStock))
                  }
                />
                {!selectedVariant ? <AppText muted style={styles.variantHint}>{allowOutOfStock ? 'Select an option to continue.' : 'Select an available option to continue.'}</AppText> : null}
                {selectedVariant?.availability === 'out_of_stock' ? <AppText muted style={styles.variantHint}>This option is out of stock. Enable back-in-stock alerts below to be notified when it returns.</AppText> : null}
              </View>
            ) : (
              <AppText muted style={styles.variantHint}>No selectable options found. This product will be tracked at page level.</AppText>
            )}
            <AppText weight="semibold" style={styles.formLabel}>
              Check preference
            </AppText>
            <OptionGroup value={checkPreference} options={checkOptions} onChange={setCheckPreference} />
            <AppText weight="semibold" style={styles.formLabel}>
              Alert mode
            </AppText>
            <OptionGroup value={alertMode} options={ALERT_OPTIONS} onChange={setAlertMode} />
            {alertMode === 'target_price' ? (
              <AppTextInput
                leading={
                  <AppText weight="semibold" muted>
                    {selectedCurrency}{priceBasisSuffix(previewProduct?.priceBasis)}
                  </AppText>
                }
                value={targetPrice}
                onChangeText={setTargetPrice}
                keyboardType="decimal-pad"
                placeholder="250"
              />
            ) : null}
            {alertMode === 'price_drop' ? (
              <View style={styles.fieldGroup}>
                <AppText weight="semibold">Minimum price drop alert</AppText>
                <AppText muted style={styles.fieldHint}>Only notify when the price drops by at least this amount.</AppText>
                <AppTextInput
                  leading={<AppText weight="semibold" muted>{selectedCurrency}</AppText>}
                  value={minimumPriceDrop}
                  onChangeText={setMinimumPriceDrop}
                  keyboardType="decimal-pad"
                  placeholder="Any drop"
                />
              </View>
            ) : null}
            <View style={styles.settingToggleRow}>
              <View style={styles.flex}>
                <AppText weight="semibold">Back-in-stock alerts</AppText>
                <AppText muted style={styles.fieldHint}>Let me know when an unavailable item returns.</AppText>
              </View>
              <Switch value={restockAlertEnabled} onValueChange={setRestockAlertEnabled} trackColor={{ true: colors.primary }} />
            </View>
            <FolderPicker value={folder} folders={organizationOptions.folders} onChange={setFolder} />
            <ProductCategoryPicker value={productCategory} onChange={(value) => { setProductCategory(value); setCategoryExcluded(value === undefined); setCategoryEdited(true); }} />
            <PrimaryButton
              label="Confirm Tracking"
              onPress={saveProduct}
              loading={saving}
              disabled={(alertMode === 'target_price' && !targetPriceMinor) || (variants.length > 0 && !selectedVariant) || Boolean(trackingMatches?.exact)}
            />
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

function AddSupportedStores() {
  const [expanded, setExpanded] = useState(false);
  const stores = SUPPORTED_SITES.filter((site) => site.status === 'supported');

  return (
    <View style={styles.supportedStoresSection}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        onPress={() => setExpanded((value) => !value)}
        style={styles.disclosureRow}
      >
        <AppText weight="semibold" style={styles.flex}>
          Supported stores
        </AppText>
        <AppText muted style={styles.caption}>
          {stores.length} stores
        </AppText>
        {expanded ? <ChevronUp size={16} color={colors.textMuted} /> : <ChevronDown size={16} color={colors.textMuted} />}
      </Pressable>
      {expanded ? (
        <View style={styles.chips}>
          {stores.map((site) => (
            <View key={site.key} style={styles.chip}>
              <SiteIcon siteKey={site.key} size={14} />
              <AppText weight="medium" style={styles.chipText}>
                {site.shortName}
              </AppText>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function ProductPreview({
  product,
  storeName,
  siteKey,
  awaitingVariantSelection = false
}: {
  product: ParsedProduct;
  storeName: string;
  siteKey: string;
  awaitingVariantSelection?: boolean;
}) {
  const { width, fontScale } = useWindowDimensions();
  const compact = isCompactLayout(width, fontScale);
  const [imageFailed, setImageFailed] = useState(false);
  useEffect(() => {
    setImageFailed(false);
  }, [product.imageUrl]);

  return (
    <View style={[styles.previewCard, compact && styles.previewCardCompact]}>
      <View style={[styles.previewImageWrap, compact && styles.previewImageWrapCompact]}>
        {product.imageUrl && !imageFailed ? (
          <Image source={{ uri: product.imageUrl }} style={styles.previewImage} resizeMode="contain" onError={() => setImageFailed(true)} />
        ) : (
          <View accessible accessibilityLabel="Product image unavailable">
            <ImageOff size={28} color={colors.textMuted} />
          </View>
        )}
      </View>
      <View style={styles.previewCopy}>
        <AppText weight="bold" numberOfLines={2} style={styles.previewTitle}>
          {product.title}
        </AppText>
        <View style={styles.storePill}>
          <SiteIcon siteKey={siteKey as import('./src/domain/types').SiteKey} size={14} />
          <AppText style={styles.storePillText}>{storeName}</AppText>
        </View>
        <AppText muted style={styles.caption}>
          Current price
        </AppText>
        <AppText weight="bold" style={styles.previewPrice}>
          {awaitingVariantSelection ? 'Choose an option' : formatPrice(product.priceMinor, product.currency, product.priceBasis)}
        </AppText>
      </View>
    </View>
  );
}

export function buildProductShareMessage(
  product: Pick<TrackedProduct, 'title' | 'currency' | 'currentPriceMinor' | 'lastPriceChangeMinor' | 'targetPriceMinor' | 'lastAvailability' | 'lastErrorCode' | 'priceBasis'>,
  siteName: string,
  url: string
): string {
  const price = formatPrice(product.currentPriceMinor, product.currency, product.priceBasis);
  const checkFailed = Boolean(product.lastErrorCode && product.lastErrorCode !== 'ok' && product.lastErrorCode !== 'price_changed');
  const delta =
    product.currentPriceMinor !== undefined && product.lastPriceChangeMinor !== undefined
      ? product.currentPriceMinor - product.lastPriceChangeMinor
      : 0;
  const change = delta < 0
    ? `${formatPrice(Math.abs(delta), product.currency, product.priceBasis)} lower`
    : delta > 0
      ? `${formatPrice(delta, product.currency, product.priceBasis)} higher`
      : undefined;
  const targetHit =
    product.targetPriceMinor !== undefined &&
    product.currentPriceMinor !== undefined &&
    product.currentPriceMinor <= product.targetPriceMinor;

  let headline: string;
  if (product.lastAvailability === 'out_of_stock') {
    headline = `${product.title} is out of stock on ${siteName}${product.currentPriceMinor !== undefined ? ` — last known ${price}` : ''}.`;
  } else if (targetHit) {
    headline = `${product.title} hit my target on ${siteName} — ${price}.`;
  } else if (checkFailed) {
    headline = `${product.title} — last known ${price} on ${siteName}.`;
  } else {
    headline = `${product.title} — ${price} on ${siteName}${change ? ` (${change})` : ''}.`;
  }

  return `${headline}\n${url}\n\nTracked with Qeemat`;
}

export function getTrackedProductLink(product: Pick<TrackedProduct, 'url' | 'canonicalUrl' | 'siteKey' | 'variant'>): string {
  const customerFacingUrl = product.siteKey === 'the_deal'
    ? product.canonicalUrl || product.url
    : product.variant?.url || product.canonicalUrl || product.url;
  return cleanUrl(customerFacingUrl);
}

export function DetailScreen({ productId, navigate }: { productId: number; navigate: (route: Route) => void }) {
  const [data, setData] = useState<ProductWithSnapshots | undefined>();
  const [checking, setChecking] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  const { width: viewportWidth } = useWindowDimensions();
  // Large web/tablet windows get a two-column detail layout: price history on
  // the left, cross-store comparison on the right. Phones keep one column.
  const wideLayout = Platform.OS === 'web' && viewportWidth >= 1000;

  const load = useCallback(async () => setData(await getProductWithSnapshots(productId)), [productId]);
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    setImageFailed(false);
  }, [data?.product.imageUrl]);

  async function checkNow() {
    setChecking(true);
    await checkProductById(productId).catch(() => undefined);
    await load();
    setChecking(false);
  }

  if (!data) {
    return (
      <View style={styles.app}>
        <Header title="Qeemat" onBack={() => navigate({ name: 'tabs', tab: 'watchlist' })} />
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      </View>
    );
  }

  const { product, snapshots } = data;
  const productLink = getTrackedProductLink(product);
  const insights = calculatePriceInsights(snapshots);
  const status = product.lastErrorCode ?? snapshots[0]?.status ?? 'ok';
  const checkFailed = status !== 'ok' && status !== 'price_changed';
  const isOos = product.lastAvailability === 'out_of_stock';

  function copyProductLink() {
    Clipboard.setString(productLink);
    Alert.alert('Link copied', 'The product link is ready to paste.');
  }

  async function shareProduct() {
    try {
      await Share.share({ message: buildProductShareMessage(product, site.shortName, productLink) });
    } catch {
      // Dismissing the native share sheet is not an error.
    }
  }

  function openOtherStoreOffer(offer: DiscoveryProduct) {
    Linking.openURL(cleanUrl(offer.url)).catch(() => {
      Alert.alert('Could not open retailer', 'Please try again in a moment.');
    });
  }

  function trackOtherStoreOffer(offer: DiscoveryProduct) {
    // Reuse the Add flow's page verification, duplicate checks and variant sheet.
    navigate({ name: 'add', initialUrl: offer.url, autoParse: true });
  }

  const site = getSiteByKey(product.siteKey);
  const currentPrice = product.currentPriceMinor;
  const changedFrom = product.lastPriceChangeMinor;
  const delta = !isOos && changedFrom !== undefined && currentPrice !== undefined ? currentPrice - changedFrom : 0;
  const summaryMeta = [product.variant?.label, product.folder].filter(Boolean).join(' · ');

  return (
    <View style={styles.app}>
      <ScrollView testID="detail-scroll" contentContainerStyle={[styles.screenContent, styles.detailContent, wideLayout && styles.detailContentWide]} showsVerticalScrollIndicator={false}>
        <View style={[styles.detailBanner, wideLayout && styles.detailBannerWide]}>
          <View style={styles.detailBannerRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Go back"
              onPress={() => navigate({ name: 'tabs', tab: 'watchlist' })}
              style={styles.detailBannerButton}
            >
              <ArrowLeft size={22} color={colors.surface} />
            </Pressable>
            <View style={styles.detailBannerBrand}>
              <Image source={require('./assets/app-icon/qeemat-q-tag.png')} style={styles.detailBannerLogo} />
              <AppText weight="bold" style={styles.detailBannerWordmark}>Qeemat</AppText>
            </View>
            <View style={styles.detailBannerActions}>
              <Pressable accessibilityLabel="Copy product link" accessibilityRole="button" hitSlop={5} style={styles.detailBannerButton} onPress={copyProductLink}>
                <Copy size={20} color={colors.surface} />
              </Pressable>
              <Pressable accessibilityLabel="Share product" accessibilityRole="button" hitSlop={5} style={styles.detailBannerButton} onPress={shareProduct}>
                <Share2 size={20} color={colors.surface} />
              </Pressable>
              <Pressable accessibilityLabel="Tracking settings" accessibilityRole="button" hitSlop={5} style={styles.detailBannerButton} onPress={() => navigate({ name: 'trackingSettings', id: product.id })}>
                <SettingsIcon size={20} color={colors.surface} />
              </Pressable>
            </View>
          </View>
        </View>

        <Surface padding="md" style={styles.detailSummary}>
          <View style={styles.detailSummaryRow}>
            <View style={styles.detailSummaryImageWrap}>
              {product.imageUrl && !imageFailed ? (
                <Image source={{ uri: product.imageUrl }} style={styles.detailSummaryImage} resizeMode="contain" onError={() => setImageFailed(true)} />
              ) : (
                <View accessible accessibilityLabel="Product image unavailable">
                  <ImageOff size={28} color={colors.textMuted} />
                </View>
              )}
            </View>
            <View style={styles.detailSummaryBody}>
              <AppText weight="semibold" numberOfLines={2} style={styles.detailSummaryTitle}>
                {product.title}
              </AppText>
              <AppText muted style={styles.detailSummaryCaption}>
                {checkFailed || isOos ? 'Last known price' : 'Current price'}
              </AppText>
              <View style={styles.detailSummaryPriceRow}>
                <AppText weight="bold" style={styles.detailSummaryPrice}>
                  {formatPrice(currentPrice, product.currency, product.priceBasis)}
                </AppText>
                {!isOos && delta < 0 ? (
                  <PriceDirectionBadge direction="down" text={`${formatPrice(Math.abs(delta), product.currency, product.priceBasis)} lower`} />
                ) : null}
                {!isOos && delta > 0 ? (
                  <PriceDirectionBadge direction="up" text={`${formatPrice(delta, product.currency, product.priceBasis)} higher`} />
                ) : null}
              </View>
              <View style={styles.detailSummaryRetailer}>
                <SiteIcon siteKey={product.siteKey} size={14} />
                <AppText muted style={styles.detailSummaryCaption}>{site.shortName}</AppText>
              </View>
              {summaryMeta ? (
                <AppText muted numberOfLines={2} style={styles.detailSummaryCaption}>{summaryMeta}</AppText>
              ) : null}
              <View style={styles.detailSummaryFooter}>
                <StatusPill
                  status={status}
                  label={status === 'variant_not_found' ? 'Variant unavailable' : `${checkFailed ? 'Check failed' : 'Checked'} ${formatRelativeTime(product.lastCheckedAt)}`}
                  availability={checkFailed ? 'unknown' : product.lastAvailability}
                />
                {product.targetPriceMinor ? (
                  <AppText muted style={styles.detailSummaryCaption}>Target {formatPrice(product.targetPriceMinor, product.currency, product.priceBasis)}</AppText>
                ) : null}
              </View>
              {checkFailed ? (
                <AppText muted style={styles.detailSummaryCaption}>
                  {product.lastSuccessAt ? `Last successful check: ${formatRelativeTime(product.lastSuccessAt)}` : 'No successful check recorded'}
                </AppText>
              ) : null}
            </View>
          </View>
          {isOos ? (
            <View style={styles.detailSummaryNote}>
              <CircleAlert size={16} color={colors.amber} />
              <AppText weight="medium" style={styles.detailSummaryNoteText}>
                {product.currentPriceMinor !== undefined ? 'Out of stock — last known price shown' : 'Out of stock — no price recorded'}
              </AppText>
            </View>
          ) : null}
        </Surface>

        <View style={[styles.flex, wideLayout ? styles.detailColumns : styles.detailStack]}>
          <View testID="detail-primary-column" style={[styles.flex, styles.detailColumnGap, wideLayout && styles.detailPrimaryColumn]}>
            <Surface padding="none" style={styles.detailCard}>
              <View style={styles.detailCardHeader}>
                <AppText weight="bold" style={styles.detailCardTitle}>Price insights</AppText>
                <AppText muted style={styles.detailSummaryCaption}>{insights.observations} {insights.observations === 1 ? 'priced check' : 'priced checks'}</AppText>
              </View>
              <DetailInsightRow label="Lowest price" price={insights.lowestPriceMinor} currency={product.currency} priceBasis={product.priceBasis} tone="green" />
              <View style={styles.detailDivider} />
              <DetailInsightRow label="Highest price" price={insights.highestPriceMinor} currency={product.currency} priceBasis={product.priceBasis} tone="red" />
              <View style={styles.detailDivider} />
              <DetailInsightRow label="Average price" price={insights.averagePriceMinor} currency={product.currency} priceBasis={product.priceBasis} tone="neutral" />
            </Surface>

            <SectionTitle title="Price History" />
            {product.priceBasis ? <AppText muted>Prices, chart and targets use{priceBasisSuffix(product.priceBasis)}. Weighted grocery totals depend on the final delivered weight.</AppText> : null}
            <PriceChart snapshots={snapshots} currency={product.currency} />
            <ProductInformation product={product} />
            <SectionTitle title="Price Snapshots" />
            <SnapshotList snapshots={snapshots} currency={product.currency} />
          </View>
          <View testID="detail-side-column" style={[styles.flex, styles.detailColumnGap, wideLayout && styles.detailSideColumn]}>
            <OtherStoresSection
              product={product}
              onOpenOffer={openOtherStoreOffer}
              onTrackOffer={trackOtherStoreOffer}
            />
          </View>
        </View>
      </ScrollView>
      <View testID="detail-actions" style={styles.bottomActionRow}>
        <PrimaryButton label="Check now" variant="outline" onPress={checkNow} loading={checking} style={styles.bottomActionHalf}
          icon={!checking ? <RefreshCcw size={18} color={colors.primary} /> : undefined} />
        <PrimaryButton label="Open link" variant="outline" onPress={() => Linking.openURL(productLink)} style={styles.bottomActionHalf}
          icon={<Link2 size={18} color={colors.primary} />} />
      </View>
    </View>
  );
}

function ProductInformation({ product }: { product: TrackedProduct }) {
  const [expanded, setExpanded] = useState(false);
  const metadata = product.sourceMetadata;
  if (!metadata) { return null; }
  const selectedAttributes = new Set(product.variant?.attributes.map((attribute) => attribute.name.toLowerCase().replace('colour', 'color')) ?? []);
  const attributeLabels: Record<string, string> = {
    material: 'Material', color: 'Color', gender: 'For', fit: 'Fit', style: 'Style',
    garment_length: 'Length', sleeve_length: 'Sleeve length', age_group: 'Age group'
  };
  const rows = [
    ...(metadata.brand ? [{ label: 'Brand', value: metadata.brand }] : []),
    ...(metadata.productType ? [{ label: 'Product type', value: metadata.productType }] : []),
    ...Object.entries(attributeLabels).flatMap(([key, label]) => {
      const value = metadata.attributes?.[key];
      return value && !selectedAttributes.has(key) ? [{ label, value }] : [];
    }),
    ...(metadata.categoryPath?.length ? [{ label: 'Store category', value: metadata.categoryPath.join('  ›  ') }] : [])
  ];
  if (!rows.length) { return null; }
  const summary = rows.slice(0, 2).map((row) => `${row.label}: ${row.value}`).join(' · ');
  const remaining = rows.length - Math.min(rows.length, 2);

  return (
    <View style={styles.productInformationCard}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`About this item, ${expanded ? 'expanded' : 'collapsed'}`}
        accessibilityState={{ expanded }}
        onPress={() => setExpanded((value) => !value)}
        style={styles.productInformationHeader}
      >
        <View style={styles.flex}>
          <AppText weight="semibold" style={styles.productInformationTitle}>About this item</AppText>
          {!expanded ? (
            <AppText muted numberOfLines={1} style={styles.productInformationSummary}>
              {summary}{remaining > 0 ? ` · +${remaining} more` : ''}
            </AppText>
          ) : null}
        </View>
        {expanded ? <ChevronUp size={18} color={colors.textMuted} /> : <ChevronDown size={18} color={colors.textMuted} />}
      </Pressable>
      {expanded ? (
        <View style={styles.productInformationRows}>
          {rows.map((row, index) => (
            <View key={row.label} style={[styles.productInformationRow, index > 0 && styles.productInformationDivider]}>
              <AppText muted style={styles.productInformationLabel}>{row.label}</AppText>
              <AppText weight="medium" style={styles.productInformationValue}>{row.value}</AppText>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}
function SnapshotList({ snapshots, currency }: { snapshots: PriceSnapshot[]; currency: string }) {
  const groups = useMemo(() => groupSnapshots(snapshots.slice(0, 30)), [snapshots]);
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(new Set());
  const [showAll, setShowAll] = useState(false);
  const visibleGroups = showAll ? groups : groups.slice(0, 3);

  function toggle(key: string) {
    setExpandedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  return (
    <View style={styles.snapshotList}>
      {visibleGroups.map((group, index) => {
        const first = group.snapshots[0];
        const rest = group.snapshots.slice(1);
        const isExpanded = expandedKeys.has(group.key);
        const older = groups[index + 1]?.snapshots[0];
        const direction =
          first.priceMinor !== undefined && older?.priceMinor !== undefined && first.priceMinor !== older.priceMinor
            ? first.priceMinor < older.priceMinor
              ? 'down'
              : 'up'
            : undefined;
        const failedGroup = Boolean(first.errorCode);

        return (
          <View key={group.key}>
            <SnapshotRow snapshot={first} currency={currency} direction={direction} />
            {rest.length > 0 && !isExpanded && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={failedGroup ? `Show ${rest.length} earlier failed checks` : `Show ${rest.length} earlier checks, no change`}
                accessibilityState={{ expanded: false }}
                style={styles.snapshotCollapsed}
                onPress={() => toggle(group.key)}
              >
                <AppText muted style={styles.snapshotCollapsedText}>
                  {failedGroup
                    ? `+${rest.length} earlier failed ${rest.length === 1 ? 'check' : 'checks'}`
                    : `+${rest.length} earlier ${rest.length === 1 ? 'check' : 'checks'}, no change`}
                </AppText>
              </Pressable>
            )}
            {rest.length > 0 && isExpanded && (
              <>
                {rest.map((s) => (
                  <SnapshotRow key={s.id} snapshot={s} currency={currency} subtle />
                ))}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Collapse earlier checks"
                  accessibilityState={{ expanded: true }}
                  style={styles.snapshotCollapsed}
                  onPress={() => toggle(group.key)}
                >
                  <AppText muted style={styles.snapshotCollapsedText}>
                    Collapse
                  </AppText>
                </Pressable>
              </>
            )}
          </View>
        );
      })}
      {groups.length > 3 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: showAll }}
          onPress={() => setShowAll((value) => !value)}
          style={styles.snapshotShowAll}
        >
          <AppText weight="semibold" style={styles.snapshotShowAllText}>
            {showAll ? 'Show fewer snapshots' : `Show all ${groups.length} price groups`}
          </AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

function SnapshotRow({
  snapshot,
  currency,
  subtle,
  direction,
}: {
  snapshot: PriceSnapshot;
  currency: string;
  subtle?: boolean;
  direction?: 'up' | 'down';
}) {
  return (
    <View style={[styles.snapshotRow, subtle && styles.snapshotRowSubtle]}>
      <View style={styles.flex}>
        <View style={styles.snapshotMetaRow}>
          <AppText weight={subtle ? 'regular' : 'medium'} muted={subtle}>
            {formatSnapshotTime(snapshot.checkedAt)}
          </AppText>
          <SourceLabel source={snapshot.source} />
        </View>
        {snapshot.errorCode ? <AppText muted>{snapshot.rawPriceText?.slice(0, 400) ?? snapshot.errorCode}</AppText> : null}
      </View>
      <View style={styles.snapshotPriceBlock}>
        <AppText
          weight="bold"
          muted={subtle}
          style={[
            !subtle && direction === 'down' && styles.snapshotPriceDown,
            !subtle && direction === 'up' && styles.snapshotPriceUp
          ]}
        >
          {snapshot.priceMinor !== undefined
            ? formatPrice(snapshot.priceMinor, snapshot.currency ?? currency, snapshot.priceBasis)
            : snapshot.availability === 'out_of_stock' ? 'Out of stock' : 'Failed'}
        </AppText>
        <AppText muted style={styles.snapshotAvailability}>
          {snapshot.availability.replace(/_/g, ' ')}
        </AppText>
      </View>
    </View>
  );
}

function TrackingSettingsScreen({ productId, navigate }: { productId: number; navigate: (route: Route) => void }) {
  const [product, setProduct] = useState<TrackedProduct | undefined>();
  const [checkPreference, setCheckPreference] = useState<CheckPreference>('daily');
  const [alertMode, setAlertMode] = useState<AlertMode>('price_drop');
  const [targetPrice, setTargetPrice] = useState('');
  const [minimumPriceDrop, setMinimumPriceDrop] = useState('');
  const [restockAlertEnabled, setRestockAlertEnabled] = useState(true);
  const [isActive, setIsActive] = useState(true);
  const [folder, setFolder] = useState('');
  const [productCategory, setProductCategory] = useState<ShoppingCategory>();
  const [categoryEdited, setCategoryEdited] = useState(false);
  const organizationOptions = useOrganizationOptions();

  useEffect(() => {
    getTrackedProduct(productId).then((row) => {
      if (!row) {
        return;
      }
      setProduct(row);

      // Clamp check preference to valid options for this site
      const valid = availableCheckPreferences(row.siteKey);
      const clampedPref = valid.includes(row.checkPreference) ? row.checkPreference : valid[0] ?? row.checkPreference;
      setCheckPreference(clampedPref);

      setAlertMode(row.alertMode);
      setTargetPrice(row.targetPriceMinor ? String(row.targetPriceMinor / 100) : '');
      setMinimumPriceDrop(row.minimumPriceDropMinor ? String(row.minimumPriceDropMinor / 100) : '');
      setRestockAlertEnabled(row.restockAlertEnabled ?? true);
      setIsActive(row.isActive);
      setFolder(row.folder ?? '');
      setProductCategory(inferWatchlistCategory(row));
      setCategoryEdited(false);
    });
  }, [productId]);

  async function save() {
    await updateTrackingSettings(productId, {
      alertMode,
      checkPreference,
      targetPriceMinor: alertMode === 'target_price' ? parseTargetPriceInput(targetPrice) : undefined,
      minimumPriceDropMinor: alertMode === 'price_drop' ? parseTargetPriceInput(minimumPriceDrop) : undefined,
      restockAlertEnabled,
      folder,
      category: categoryEdited ? productCategory ?? null : undefined,
      isActive
    });
    navigate({ name: 'detail', id: productId });
  }

  function confirmDelete() {
    Alert.alert('Delete product?', 'This removes the product and all local price history.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          await deleteTrackedProduct(productId);
          navigate({ name: 'tabs', tab: 'watchlist' });
        }
      }
    ]);
  }

  return (
    <View style={styles.app}>
      <Header title="Tracking Settings" onBack={() => navigate({ name: 'detail', id: productId })} />
      <ScrollView testID="tracking-settings-scroll" contentContainerStyle={styles.screenContent} showsVerticalScrollIndicator={false}>
        <AppText weight="bold" accessibilityRole="header" style={styles.detailTitle} numberOfLines={2}>
          {product?.title ?? 'Product'}
        </AppText>
        <AppText weight="semibold">Check preference</AppText>
        <OptionGroup value={checkPreference} options={CHECK_OPTIONS.filter((opt) => availableCheckPreferences(product?.siteKey).includes(opt.value))} onChange={setCheckPreference} />
        <AppText weight="semibold">Alert mode</AppText>
        <OptionGroup value={alertMode} options={ALERT_OPTIONS} onChange={setAlertMode} />
        {alertMode === 'target_price' ? (
          <AppTextInput
            leading={
              <AppText weight="semibold" muted>
                {product?.currency ?? 'AED'}{priceBasisSuffix(product?.priceBasis)}
              </AppText>
            }
            value={targetPrice}
            onChangeText={setTargetPrice}
            keyboardType="decimal-pad"
          />
        ) : null}
        {alertMode === 'price_drop' ? (
          <View style={styles.fieldGroup}>
            <AppText weight="semibold">Minimum price drop alert</AppText>
            <AppText muted style={styles.fieldHint}>Only notify when the price drops by at least this amount.</AppText>
            <AppTextInput
              leading={<AppText weight="semibold" muted>{product?.currency ?? 'AED'}{priceBasisSuffix(product?.priceBasis)}</AppText>}
              value={minimumPriceDrop}
              onChangeText={setMinimumPriceDrop}
              keyboardType="decimal-pad"
              placeholder="Any drop"
            />
          </View>
        ) : null}
        <View style={styles.settingToggleRow}>
          <View style={styles.flex}>
            <AppText weight="semibold">Back-in-stock alerts</AppText>
            <AppText muted style={styles.fieldHint}>Notify when this unavailable product returns.</AppText>
          </View>
          <Switch value={restockAlertEnabled} onValueChange={setRestockAlertEnabled} trackColor={{ true: colors.primary }} />
        </View>
        <View style={styles.settingToggleRow}>
          <View style={styles.flex}>
            <AppText weight="semibold">Active</AppText>
            <AppText muted style={styles.fieldHint}>Paused products stay in the watchlist but are skipped by price checks.</AppText>
          </View>
          <Switch value={isActive} onValueChange={setIsActive} trackColor={{ true: colors.primary }} />
        </View>
        <FolderPicker value={folder} folders={organizationOptions.folders} onChange={setFolder} />
        <ProductCategoryPicker value={productCategory} onChange={(value) => { setProductCategory(value); setCategoryEdited(true); }} />
        <PrimaryButton label="Save settings" onPress={save} />
        <PrimaryButton label="Delete product" variant="danger" onPress={confirmDelete} icon={<Trash2 size={18} color={colors.red} />} />
      </ScrollView>
    </View>
  );
}

function ActivityScreen({
  navigate,
  refreshKey = 0,
  availableUpdate,
  onOpenUpdate
}: {
  navigate: (route: Route) => void;
  refreshKey?: number;
  availableUpdate?: AvailableUpdate;
  onOpenUpdate?: () => void;
}) {
  const [events, setEvents] = useState<ActivityEvent[]>([]);
  const [watchedEvents, setWatchedEvents] = useState<WatchedListActivityEvent[]>([]);
  const [products, setProducts] = useState<TrackedProduct[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    (async () => {
      const [loadedEvents, loadedProducts, loadedWatchedEvents] = await Promise.all([
        listActivityEvents(),
        listTrackedProducts(),
        listWatchedListActivity().catch(() => [])
      ]);
      if (!active) {
        return;
      }
      setEvents(loadedEvents);
      setWatchedEvents(loadedWatchedEvents);
      setProducts(loadedProducts);
      setLoading(false);
    })();
    return () => { active = false; };
  }, [refreshKey]);

  const productsById = useMemo(() => new Map(products.map((product) => [product.id, product])), [products]);

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  return (
    <ScrollView testID="activity-scroll" contentContainerStyle={styles.screenContent} showsVerticalScrollIndicator={false}>
      <AppText weight="bold" accessibilityRole="header" style={styles.heading}>
        Activity
      </AppText>
      <AppText muted>Price, stock and watched-list updates.</AppText>
      {availableUpdate && onOpenUpdate ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Update available: Qeemat ${availableUpdate.version}. Open update dialog.`}
          onPress={onOpenUpdate}
          style={({ pressed }) => [styles.updatePinCard, pressed && styles.storeFilterButtonPressed]}
        >
          <View style={styles.updatePinBadge}>
            <Download size={20} color={colors.primary} />
          </View>
          <View style={styles.flex}>
            <AppText weight="semibold" style={styles.updatePinTitle}>Qeemat update available</AppText>
          <AppText muted style={styles.updatePinBody}>Version {availableUpdate.version} is ready to download and install.</AppText>
          </View>
          <ChevronRight size={18} color={colors.textSoft} />
        </Pressable>
      ) : null}
      {events.length === 0 && watchedEvents.length === 0 ? <EmptyActivity /> : (
        <ActivityList
          events={events}
          watchedEvents={watchedEvents}
          productsById={productsById}
          onOpenProduct={(productId) => navigate({ name: 'detail', id: productId })}
          onOpenWatchedList={(watchedListId) => navigate({ name: 'watchedList', id: watchedListId })}
        />
      )}
    </ScrollView>
  );
}

function EmptyActivity() {
  return (
    <Surface padding="lg" style={styles.emptyCard}>
      <View style={styles.emptyIcon}>
        <Clock size={24} color={colors.primary} />
      </View>
      <AppText weight="bold" style={styles.emptyTitle}>
        No price changes yet
      </AppText>
      <AppText muted style={styles.emptyCopy}>
        Tracked product prices will appear here when they change.
      </AppText>
    </Surface>
  );
}

type WatchedLinksNotice = { tone: 'success' | 'error' | 'info'; message: string };

const WATCHED_LIST_KIND_LABELS: Record<WatchedListExampleKind, string> = {
  category: 'Category',
  brand: 'Brand',
  sale: 'Sale',
  new_arrivals: 'New arrivals',
  filtered: 'Filtered',
  search: 'Search',
  collection: 'Collection'
};

/**
 * A mixed set shown before any store is chosen, so the examples are not just
 * BFL or any single store. Covers every example kind across ten stores.
 */
const MIXED_WATCHED_LIST_EXAMPLES = ([
  ['noon', 'category'],
  ['zara_uae', 'new_arrivals'],
  ['amazon_ae', 'sale'],
  ['carrefour_uae', 'filtered'],
  ['hm_uae', 'category'],
  ['sephora_uae', 'search'],
  ['ay_accessories', 'category'],
  ['adidas', 'sale'],
  ['nike_uae', 'brand'],
  ['brands_for_less', 'filtered']
] as [SiteKey, WatchedListExampleKind][]).map(([siteKey, kind]) => {
  const source = getWatchedListSource(siteKey);
  const example = source?.examples.find((entry) => entry.kind === kind);
  return source && example ? { source, example } : undefined;
}).filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));

function sourceForListUrl(rawUrl: string | undefined) {
  if (!rawUrl?.trim()) { return undefined; }
  const validation = normalizeWatchedLinkUrl(rawUrl);
  return validation.ok ? getWatchedListSource(validation.siteKey) : undefined;
}

function WatchedListExampleCard({
  source,
  example,
  testID,
  showStore,
  onPress
}: {
  source: NonNullable<ReturnType<typeof getWatchedListSource>>;
  example: NonNullable<ReturnType<typeof getWatchedListSource>>['examples'][number];
  testID: string;
  showStore?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`Use ${WATCHED_LIST_KIND_LABELS[example.kind].toLowerCase()} example${showStore ? ` from ${source.shortName}` : ''}: ${example.label}`}
      onPress={onPress}
      style={({ pressed }) => [styles.watchedListExample, pressed && styles.watchedListSourceChipPressed]}
    >
      <View style={styles.watchedListExampleHeader}>
        {showStore ? <SiteIcon siteKey={source.siteKey} size={18} /> : null}
        <View style={styles.watchedListExampleKind}>
          <AppText weight="bold" style={styles.watchedListExampleKindText}>{WATCHED_LIST_KIND_LABELS[example.kind]}</AppText>
        </View>
        <AppText weight="semibold" style={styles.watchedListExampleLabel} numberOfLines={2}>
          {showStore ? `${source.shortName} · ${example.label}` : example.label}
        </AppText>
      </View>
      <AppText muted style={styles.watchedListExampleUrl} numberOfLines={2}>{example.url}</AppText>
    </Pressable>
  );
}

export function AddListScreen({ initialUrl, navigate }: { initialUrl?: string; navigate: (route: Route) => void }) {
  const [urlInput, setUrlInput] = useState(initialUrl ?? '');
  const [inputError, setInputError] = useState<string>();
  const [existingId, setExistingId] = useState<string>();
  const [savedLists, setSavedLists] = useState<WatchedLink[]>();
  const [choosing, setChoosing] = useState(false);
  const [candidate, setCandidate] = useState<WatchedLink>();
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState(false);
  const [adding, setAdding] = useState(false);
  const [selectedSiteKey, setSelectedSiteKey] = useState<SiteKey | undefined>(() => sourceForListUrl(initialUrl)?.siteKey);
  const [showStores, setShowStores] = useState(false);
  const mounted = useRef(true);
  const detectedSource = useMemo(() => sourceForListUrl(urlInput), [urlInput]);
  const selectedSource = getWatchedListSource(selectedSiteKey);
  const activeSource = detectedSource ?? selectedSource;

  const loadLists = useCallback(async () => {
    const lists = await listWatchedLinks().catch(() => undefined);
    if (mounted.current) { setSavedLists(lists); }
  }, []);

  useEffect(() => {
    mounted.current = true;
    loadLists();
    return () => { mounted.current = false; };
  }, [loadLists]);

  useEffect(() => {
    if (detectedSource) {
      setSelectedSiteKey(detectedSource.siteKey);
    }
  }, [detectedSource]);

  function fillExample(source: NonNullable<ReturnType<typeof getWatchedListSource>>, exampleUrl: string) {
    setSelectedSiteKey(source.siteKey);
    setUrlInput(exampleUrl);
    setInputError(undefined);
    setExistingId(undefined);
  }

  async function confirmRemoval() {
    if (!candidate || removing || adding) { return; }
    setRemoving(true);
    setRemoveError(false);
    try {
      await removeWatchedLink(candidate.id);
      if (!mounted.current) { return; }
      setSavedLists(lists => lists?.filter(list => list.id !== candidate.id));
      setCandidate(undefined);
      setChoosing(false);
      setInputError(undefined);
      setExistingId(undefined);
    } catch {
      if (mounted.current) { setRemoveError(true); }
    } finally {
      if (mounted.current) { setRemoving(false); }
    }
  }

  async function handleTrack() {
    if (adding || removing) { return; }
    setInputError(undefined);
    setExistingId(undefined);
    const validation = normalizeWatchedLinkUrl(urlInput);
    if (!validation.ok) {
      setInputError(validation.message);
      return;
    }
    setAdding(true);
    const added = await addWatchedLink(urlInput).catch(() => undefined);
    if (!mounted.current) { return; }
    if (!added) {
      setAdding(false);
      setInputError('Could not save the list. Try again.');
      return;
    }
    if (!added.ok) {
      setAdding(false);
      setInputError(added.message);
      if (added.existingId) {
        setExistingId(added.existingId);
      } else {
        loadLists();
      }
      return;
    }
    // Save first, then run the baseline/check. The detail screen shows the
    // baseline, any new items and any check failure honestly.
    await checkWatchedLinkNow(added.link.id).catch(() => undefined);
    if (!mounted.current) { return; }
    setAdding(false);
    navigate({ name: 'watchedList', id: added.link.id });
  }

  function trackAsProduct() {
    navigate({ name: 'add', initialUrl: urlInput.trim(), autoParse: true });
  }

  return (
    <View testID="add-list-screen" style={styles.app}>
      <Header title="Track a list" onBack={() => navigate({ name: 'tabs', tab: 'watchlist' })} />
      <ScrollView
        testID="add-list-scroll"
        contentContainerStyle={[styles.screenContent, styles.watchedLinksContent]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <AppText muted style={styles.watchedLinksIntro}>
          Paste a supported store listing or search URL to watch it for new products.
        </AppText>
        <Surface padding="md" style={styles.watchedLinksForm}>
          <AppText weight="semibold" style={styles.watchedLinksFormTitle}>List details</AppText>
          {savedLists ? (
            <AppText muted style={styles.fieldHint}>{savedLists.length} of {MAX_WATCHED_LINKS} lists used</AppText>
          ) : null}
          <AppText muted style={styles.watchedLinksFormHint}>
            A watched list is a category, brand, sale, new-arrivals, filtered listing or search — not a single product. Qeemat scans up to 3 verified pages (about 150 products) where the store supports it; other stores are read from their first page.
          </AppText>
          <View style={styles.fieldGroup}>
            <AppText weight="semibold">List link</AppText>
            <AppTextInput
              leading={<Link2 size={18} color={colors.textMuted} />}
              accessibilityLabel="List link"
              placeholder={activeSource?.placeholder ?? 'https://www.noon.com/uae-en/...'}
              value={urlInput}
              onChangeText={(value) => {
                setUrlInput(value);
                if (inputError) { setInputError(undefined); }
                if (existingId) { setExistingId(undefined); }
              }}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              returnKeyType="done"
              onSubmitEditing={handleTrack}
              error={inputError}
              containerStyle={detectedSource ? styles.inputDetected : undefined}
            />
            {detectedSource ? (
              <View testID="add-list-detected-source" style={styles.detectedSource}>
                <View style={styles.detectedSourceIcon}>
                  <SiteIcon siteKey={detectedSource.siteKey} size={18} />
                  <Check size={14} color={colors.green} />
                </View>
                <View style={styles.detectedSourceCopy}>
                  <AppText weight="semibold" style={styles.detectedText}>{detectedSource.displayName} link detected</AppText>
                  <AppText muted style={styles.detectedHint}>Track list to save the current snapshot and start watching for new products.</AppText>
                </View>
              </View>
            ) : null}
          </View>
          {inputError && /product link/i.test(inputError ?? '') ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Track it as a product instead" onPress={trackAsProduct} style={styles.watchedLinksInlineAction}>
              <AppText weight="semibold" style={styles.watchedLinksInlineActionText}>Track it as a product instead</AppText>
            </Pressable>
          ) : null}
          {existingId ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Open list" onPress={() => navigate({ name: 'watchedList', id: existingId })} style={styles.watchedLinksInlineAction}>
              <AppText weight="semibold" style={styles.watchedLinksInlineActionText}>Open list</AppText>
            </Pressable>
          ) : null}
          {savedLists && savedLists.length >= MAX_WATCHED_LINKS ? (
            <Surface variant="muted" padding="sm" style={styles.fieldGroup}>
              {candidate ? (
                <>
                  <AppText weight="semibold">Stop watching {candidate.label}?</AppText>
                  <AppText muted style={styles.fieldHint}>{candidate.url}</AppText>
                  <AppText muted style={styles.fieldHint}>This removes the saved list. Your new link will stay in the field.</AppText>
                  {removeError ? <AppText style={styles.errorText}>Could not remove this list. Try again.</AppText> : null}
                  <PrimaryButton label="Remove list" variant="danger" loading={removing} disabled={adding} onPress={confirmRemoval} />
                  <PrimaryButton label="Cancel" variant="outline" disabled={removing} onPress={() => {
                    setCandidate(undefined);
                    setRemoveError(false);
                  }} />
                </>
              ) : (
                <>
                  <AppText weight="semibold">Remove a saved list to make room.</AppText>
                  <PrimaryButton label={choosing ? 'Hide saved lists' : 'Choose a list to remove'} variant="outline" onPress={() => setChoosing(!choosing)} />
                  {choosing ? (
                    <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled" style={styles.listRemovalChoices}>
                      {savedLists.map(list => (
                        <Pressable key={list.id} accessibilityRole="button" accessibilityLabel={`Review removal of ${list.url}`}
                          style={styles.listRemovalRow} onPress={() => setCandidate(list)}>
                          <SiteIcon siteKey={list.siteKey} size={20} />
                          <View style={styles.flex}>
                            <AppText weight="semibold">{list.label}</AppText>
                            <AppText muted style={styles.fieldHint}>{list.url}</AppText>
                          </View>
                        </Pressable>
                      ))}
                    </ScrollView>
                  ) : null}
                </>
              )}
            </Surface>
          ) : null}
          <PrimaryButton label="Track list" onPress={handleTrack} loading={adding} disabled={adding || removing || !urlInput.trim()} />

          {activeSource ? (
            <View testID="add-list-examples" style={styles.watchedListExamples}>
              <AppText weight="semibold" style={styles.watchedListExamplesTitle}>Examples from {activeSource.displayName}</AppText>
              <AppText muted style={styles.fieldHint}>Tap an example to fill it in. Different kinds of listing can each be watched as a list.</AppText>
              {activeSource.examples.map((example, index) => (
                <WatchedListExampleCard
                  key={`${activeSource.siteKey}-${example.kind}-${index}`}
                  source={activeSource}
                  example={example}
                  testID={`add-list-example-${activeSource.siteKey}-${index}`}
                  onPress={() => fillExample(activeSource, example.url)}
                />
              ))}
            </View>
          ) : (
            <View testID="add-list-examples" style={styles.watchedListExamples}>
              <AppText weight="semibold" style={styles.watchedListExamplesTitle}>Example watch lists</AppText>
              <AppText muted style={styles.fieldHint}>
                A few examples from different stores and listing types. Paste a supported store link to see examples for that store, or open Supported stores below.
              </AppText>
              {MIXED_WATCHED_LIST_EXAMPLES.map(({ source, example }) => (
                <WatchedListExampleCard
                  key={`mixed-${source.siteKey}-${example.kind}`}
                  source={source}
                  example={example}
                  testID={`add-list-mixed-example-${source.siteKey}-${example.kind}`}
                  showStore
                  onPress={() => fillExample(source, example.url)}
                />
              ))}
            </View>
          )}

          {!detectedSource ? (
            <>
              <Pressable
                testID="add-list-supported-stores"
                accessibilityRole="button"
                accessibilityState={{ expanded: showStores }}
                onPress={() => setShowStores((value) => !value)}
                style={styles.disclosureRow}
              >
                <AppText weight="semibold" style={styles.flex}>Supported stores</AppText>
                <AppText muted style={styles.caption}>{WATCHED_LIST_SOURCES.length} stores</AppText>
                {showStores ? <ChevronUp size={16} color={colors.textMuted} /> : <ChevronDown size={16} color={colors.textMuted} />}
              </Pressable>
              {showStores ? (
                <View testID="add-list-stores" style={styles.watchedListStoreRow}>
                  {WATCHED_LIST_SOURCES.map((item) => {
                    const active = activeSource?.siteKey === item.siteKey;
                    return (
                      <Pressable
                        key={item.siteKey}
                        testID={`add-list-source-${item.siteKey}`}
                        accessibilityRole="button"
                        accessibilityLabel={`Show examples for ${item.displayName}`}
                        accessibilityState={{ selected: active }}
                        onPress={() => {
                          setSelectedSiteKey(item.siteKey);
                          setShowStores(false);
                          setInputError(undefined);
                          setExistingId(undefined);
                        }}
                        style={({ pressed }) => [styles.watchedListSourceChip, active && styles.watchedListSourceChipSelected, pressed && styles.watchedListSourceChipPressed]}
                      >
                        <SiteIcon siteKey={item.siteKey} size={16} />
                        <AppText weight="semibold" style={[styles.watchedListSourceChipText, active && styles.watchedListSourceChipTextSelected]}>{item.shortName}</AppText>
                      </Pressable>
                    );
                  })}
                  <AppText muted style={styles.fieldHint}>Tap a store to show its examples. Pasting its link selects it automatically.</AppText>
                </View>
              ) : null}
            </>
          ) : null}
        </Surface>
        <AppText muted style={styles.watchedLinksHelp}>
          Checks run when you tap Check now and during scheduled background refreshes (about every 3 hours on Android; Daily trackers get first priority). Opening the app also catches up anything due. New items trigger a local Android notification and a red dot on the Watchlist tab. Protected or JavaScript-heavy storefronts may use the Android browser fallback, so a check can occasionally fail while keeping the last snapshot.
        </AppText>
      </ScrollView>
    </View>
  );
}

const WATCHED_PRODUCT_ACTIONS = [
  { name: 'checkWatchedList', label: 'Check list prices' },
  { name: 'trackProduct', label: 'Track this product' },
  { name: 'openProductLink', label: 'Open product link' },
  { name: 'removeFromList', label: 'Remove from this list' }
] as const;

type WatchedProductActionHandlers = {
  onCheckList: () => void;
  onTrack?: () => void;
  onOpenLink: () => void;
  onRemove: () => void;
};

function runWatchedProductAccessibilityAction(actionName: string, handlers: WatchedProductActionHandlers) {
  if (actionName === 'checkWatchedList') {
    handlers.onCheckList();
  } else if (actionName === 'trackProduct') {
    handlers.onTrack?.();
  } else if (actionName === 'openProductLink') {
    handlers.onOpenLink();
  } else if (actionName === 'removeFromList') {
    handlers.onRemove();
  }
}

type WatchedListProductRowProps = {
  product: WatchedLinkProduct;
  isNew: boolean;
  index: number;
  checking: boolean;
  onOpen: () => void;
  onRemove: () => void;
  onCheckList: () => void;
  onTrack?: () => void;
  onMore: () => void;
  siteKey?: SiteKey;
};

function WatchedListProductRow({ product, isNew, index, checking, onOpen, onRemove, onCheckList, onTrack, onMore, siteKey }: WatchedListProductRowProps) {
  const swipeGesture = useContext(SwipeGestureContext);
  const priceLabel = product.priceMinor !== undefined ? formatPrice(product.priceMinor, product.currency) : 'Price unavailable';
  const openLink = () => { Linking.openURL(product.url).catch(() => undefined); };
  return (
    <View style={[styles.watchedProductRowWrap, index > 0 && styles.watchedProductDivider]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${isNew ? 'New: ' : ''}${product.title}, ${priceLabel}${checking ? ', Checking list' : ''}`}
        accessibilityHint="Double tap to open product details. More actions are available."
        accessibilityActions={WATCHED_PRODUCT_ACTIONS}
        onAccessibilityAction={(event) => runWatchedProductAccessibilityAction(event.nativeEvent.actionName, {
          onCheckList,
          onTrack,
          onOpenLink: openLink,
          onRemove
        })}
        onPress={() => { if (!swipeGesture?.shouldSuppressPress()) { onOpen(); } }}
        style={({ pressed }) => [styles.watchedProductRowMain, pressed && styles.watchedProductRowPressed]}
      >
        {product.imageUrl ? (
          <Image source={productImageSource(product.imageUrl, siteKey)} style={styles.watchedProductImage} accessibilityLabel="" />
        ) : (
          <View style={[styles.watchedProductImage, styles.watchedProductImageFallback]}>
            <ImageOff size={16} color={colors.textMuted} />
          </View>
        )}
        <View style={styles.flex}>
          <View style={styles.watchedProductTitleRow}>
            {isNew ? <View testID="watched-new-pill" style={styles.watchedProductNewPill}><AppText weight="bold" style={styles.watchedProductNewPillText}>NEW</AppText></View> : null}
            <AppText weight="semibold" style={styles.watchedProductTitle} numberOfLines={2}>{product.title}</AppText>
          </View>
          <AppText muted style={styles.watchedProductMeta}>
            {product.brand ? `${product.brand} · ` : ''}{priceLabel}
          </AppText>
          {checking ? (
            <View accessibilityLiveRegion="polite" style={styles.watchedInlineProgress}>
              <ActivityIndicator size="small" color={colors.primary} />
              <AppText muted style={styles.watchedProductMeta}>Checking list…</AppText>
            </View>
          ) : null}
        </View>
        <ChevronRight size={18} color={colors.textMuted} />
      </Pressable>
      {onTrack ? (
        <Pressable
          testID={`watched-track-${product.id}`}
          accessibilityRole="button"
          accessibilityLabel={`Track ${product.title} as a product`}
          accessibilityHint="Opens tracking setup for this product"
          hitSlop={4}
          onPress={onTrack}
          style={styles.watchedProductTrackButton}
        >
          <Plus size={14} color={colors.primary} />
          <AppText weight="semibold" style={styles.watchedProductTrackText}>Track</AppText>
        </Pressable>
      ) : null}
      <Pressable
        testID={`watched-more-${product.id}`}
        accessibilityRole="button"
        accessibilityLabel={`More actions for ${product.title}`}
        hitSlop={2}
        onPress={onMore}
        style={styles.watchedProductMoreButton}
      >
        <EllipsisVertical size={18} color={colors.textMuted} />
      </Pressable>
    </View>
  );
}

type WatchedListProductGridCardProps = {
  product: WatchedLinkProduct;
  isNew: boolean;
  checking: boolean;
  onOpen: () => void;
  onRemove: () => void;
  onCheckList: () => void;
  onTrack?: () => void;
  onMore: () => void;
  siteKey?: SiteKey;
};

function WatchedListProductGridCard({ product, isNew, checking, onOpen, onRemove, onCheckList, onTrack, onMore, siteKey }: WatchedListProductGridCardProps) {
  const priceLabel = product.priceMinor !== undefined ? formatPrice(product.priceMinor, product.currency) : 'Price unavailable';
  const openLink = () => { Linking.openURL(product.url).catch(() => undefined); };
  return (
    <View testID={`watched-grid-card-${product.id}`} style={[styles.watchedGridCard, isNew && styles.watchedGridCardNew]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${isNew ? 'New: ' : ''}${product.title}, ${priceLabel}${checking ? ', Checking list' : ''}`}
        accessibilityHint="Double tap to open product details. More actions are available."
        accessibilityActions={WATCHED_PRODUCT_ACTIONS}
        onAccessibilityAction={(event) => runWatchedProductAccessibilityAction(event.nativeEvent.actionName, {
          onCheckList,
          onTrack,
          onOpenLink: openLink,
          onRemove
        })}
        onPress={onOpen}
        style={({ pressed }) => [styles.watchedGridMain, pressed && styles.watchedProductRowPressed]}
      >
        <View style={styles.watchedGridImageWrap}>
          {product.imageUrl ? (
            <Image source={productImageSource(product.imageUrl, siteKey)} style={styles.watchedGridImage} resizeMode="cover" accessibilityLabel="" />
          ) : (
            <ImageOff size={30} color={colors.textMuted} />
          )}
          {isNew ? (
            <View testID="watched-new-pill" style={styles.watchedGridNewPill}>
              <AppText weight="bold" style={styles.watchedGridNewPillText}>NEW</AppText>
            </View>
          ) : null}
        </View>
        <View style={styles.watchedGridCopy}>
          <AppText weight="semibold" numberOfLines={2} style={styles.watchedGridTitle}>{product.title}</AppText>
          {product.brand ? <AppText muted numberOfLines={1} style={styles.watchedGridBrand}>{product.brand}</AppText> : null}
          <AppText weight="bold" style={styles.watchedGridPrice}>{priceLabel}</AppText>
          {checking ? (
            <View accessibilityLiveRegion="polite" style={styles.watchedInlineProgress}>
              <ActivityIndicator size="small" color={colors.primary} />
              <AppText muted style={styles.watchedProductMeta}>Checking list…</AppText>
            </View>
          ) : null}
        </View>
      </Pressable>
      <View style={styles.watchedGridActions}>
        {onTrack ? (
          <Pressable
            testID={`watched-track-${product.id}`}
            accessibilityRole="button"
            accessibilityLabel={`Track ${product.title} as a product`}
            accessibilityHint="Opens tracking setup for this product"
            onPress={onTrack}
            style={styles.watchedGridTrackButton}
          >
            <Plus size={14} color={colors.primary} />
            <AppText weight="semibold" style={styles.watchedGridTrackText}>Track</AppText>
          </Pressable>
        ) : <View style={styles.flex} />}
        <Pressable
          testID={`watched-more-${product.id}`}
          accessibilityRole="button"
          accessibilityLabel={`More actions for ${product.title}`}
          onPress={onMore}
          style={styles.watchedGridMoreButton}
        >
          <EllipsisVertical size={18} color={colors.textMuted} />
        </Pressable>
      </View>
    </View>
  );
}

type WatchedListUndoNotice = {
  product: WatchedLinkProduct;
  recovery: WatchedProductRemovalRecovery;
  error?: string;
};

export function WatchedListDetailScreen({ linkId, navigate }: { linkId: string; navigate: (route: Route) => void }) {
  const [link, setLink] = useState<WatchedLink>();
  const [loading, setLoading] = useState(true);
  const [checking, setChecking] = useState(false);
  const [checkingProductId, setCheckingProductId] = useState<string>();
  const [notice, setNotice] = useState<WatchedLinksNotice>();
  const [productSort, setProductSort] = useState<WatchedProductSort>('new_first');
  const [restoring, setRestoring] = useState(false);
  const [savingNotifications, setSavingNotifications] = useState(false);
  const [viewMode, setViewMode] = useState<WatchedListViewMode>('list');
  const [actionProductId, setActionProductId] = useState<string>();
  const [undoNotice, setUndoNotice] = useState<WatchedListUndoNotice>();
  const [undoing, setUndoing] = useState(false);
  const mounted = useRef(true);
  const checkingRef = useRef(false);
  const undoingRef = useRef(false);
  const restoringRef = useRef(false);
  const removingCountRef = useRef(0);
  const undoNoticeRef = useRef<WatchedListUndoNotice | undefined>(undefined);
  const pendingUndoRef = useRef<WatchedListUndoNotice | undefined>(undefined);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const { width: windowWidth } = useWindowDimensions();
  const gridColumns = windowWidth >= 1000 ? 4 : windowWidth >= 700 ? 3 : 2;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      checkingRef.current = false;
      restoringRef.current = false;
      removingCountRef.current = 0;
      undoNoticeRef.current = undefined;
      pendingUndoRef.current = undefined;
      if (undoTimerRef.current !== undefined) {
        clearTimeout(undoTimerRef.current);
        undoTimerRef.current = undefined;
      }
    };
  }, []);

  useEffect(() => {
    let active = true;
    getWatchedListViewMode()
      .then((mode) => { if (active) { setViewMode(mode); } })
      .catch(() => undefined);
    return () => { active = false; };
  }, []);

  const load = useCallback(async (acknowledge = false) => {
    let links = await listWatchedLinks().catch(() => [] as WatchedLink[]);
    let found = links.find((entry) => entry.id === linkId);
    if (acknowledge && found && isWatchedLinkUnread(found)) {
      // Acknowledge only the unread dot/tab dot. NEW ids stay so the list can
      // still show its new section and pills until the next successful check.
      await markWatchedLinkSeen(found.id).catch(() => undefined);
      links = await listWatchedLinks().catch(() => links);
      found = links.find((entry) => entry.id === linkId) ?? found;
    }
    if (mounted.current) {
      setLink(found);
      setLoading(false);
    }
  }, [linkId]);

  useEffect(() => {
    load(true);
  }, [load]);

  function clearUndoTimer() {
    if (undoTimerRef.current !== undefined) {
      clearTimeout(undoTimerRef.current);
      undoTimerRef.current = undefined;
    }
  }

  function showUndoNotice(next: WatchedListUndoNotice) {
    clearUndoTimer();
    undoNoticeRef.current = next;
    setUndoNotice(next);
    undoTimerRef.current = setTimeout(() => {
      undoTimerRef.current = undefined;
      if (mounted.current) {
        undoNoticeRef.current = undefined;
        if (pendingUndoRef.current) {
          const pending = pendingUndoRef.current;
          pendingUndoRef.current = undefined;
          showUndoNotice(pending);
        } else {
          setUndoNotice(undefined);
        }
      }
    }, UNDO_WINDOW_MS);
  }

  function dismissUndoNotice() {
    clearUndoTimer();
    undoNoticeRef.current = undefined;
    setUndoNotice(undefined);
    if (pendingUndoRef.current) {
      const pending = pendingUndoRef.current;
      pendingUndoRef.current = undefined;
      showUndoNotice(pending);
    }
  }

  function changeViewMode(mode: WatchedListViewMode) {
    setViewMode(mode);
    saveWatchedListViewMode(mode).catch(() => undefined);
  }

  async function checkNow(sourceProductId?: string) {
    if (checkingRef.current || undoingRef.current || restoringRef.current || removingCountRef.current > 0) { return; }
    checkingRef.current = true;
    setCheckingProductId(sourceProductId);
    setChecking(true);
    setNotice(undefined);
    const result = await checkWatchedLinkNow(linkId).catch(() => undefined);
    checkingRef.current = false;
    if (!mounted.current) { return; }
    setChecking(false);
    setCheckingProductId(undefined);
    if (!result) {
      setNotice({ tone: 'error', message: 'Could not check the list. Try again.' });
      await load();
      return;
    }
    if (!result.ok) {
      setNotice({ tone: 'error', message: `Could not check the list: ${result.message}` });
      await load();
      return;
    }
    const count = visibleWatchedLinkProducts(result.link).length;
    if (result.firstCheck) {
      setNotice({ tone: 'success', message: `Baseline saved: ${count} ${count === 1 ? 'product' : 'products'}. Future checks will flag new arrivals.` });
    } else if (result.newProducts.length) {
      setNotice({ tone: 'success', message: `${result.newProducts.length} new ${result.newProducts.length === 1 ? 'product' : 'products'} found in ${result.link.label}.` });
    } else {
      setNotice({ tone: 'info', message: `No new products. ${count} ${count === 1 ? 'product is' : 'products are'} currently listed.` });
    }
    await load(true);
  }

  function removeList() {
    Alert.alert(
      'Remove watched list?',
      `Qeemat will stop checking "${link?.label ?? 'this list'}".`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            await removeWatchedLink(linkId).catch(() => undefined);
            navigate({ name: 'tabs', tab: 'watchlist' });
          }
        }
      ]
    );
  }

  async function removeProduct(product: WatchedLinkProduct) {
    if (!link || checkingRef.current || undoingRef.current || restoringRef.current) { return; }
    setActionProductId(undefined);
    const recovery = captureWatchedProductRemovalRecovery(link, product.id);
    removingCountRef.current += 1;
    try {
      let updated: WatchedLink | undefined;
      try {
        updated = await ignoreWatchedLinkProduct(linkId, product.id);
      } catch {
        updated = undefined;
      }
      if (!mounted.current) { return; }
      if (undoingRef.current) {
        // An Undo started while this ignore was in flight. Roll this removal
        // back instead of replacing the active recovery notice.
        if (updated) {
          const rolledBack = await restoreWatchedLinkProductWithRecovery(linkId, recovery).catch(() => undefined);
          if (!mounted.current) { return; }
          if (rolledBack) {
            setLink(rolledBack);
            return;
          }
          // Keep the failed rollback recoverable; surface it once the active
          // Undo notice settles.
          pendingUndoRef.current = { product, recovery };
          setLink(updated);
        }
        return;
      }
      if (!updated) {
        setNotice({ tone: 'error', message: 'Could not remove the product. Try again.' });
        return;
      }
      setLink(updated);
      showUndoNotice({ product, recovery });
    } finally {
      removingCountRef.current = Math.max(0, removingCountRef.current - 1);
    }
  }

  async function undoRemoval() {
    const current = undoNotice;
    if (!current || undoingRef.current || checkingRef.current || restoringRef.current) { return; }
    undoingRef.current = true;
    setUndoing(true);
    clearUndoTimer();
    try {
      const updated = await restoreWatchedLinkProductWithRecovery(linkId, current.recovery);
      if (!mounted.current) { return; }
      if (undoNoticeRef.current !== current) { return; }
      if (updated) {
        setLink(updated);
        setNotice(updated.products.some((product) => product.id === current.product.id)
          ? undefined
          : { tone: 'info', message: 'This product is no longer in the latest snapshot.' });
        undoNoticeRef.current = undefined;
        setUndoNotice(undefined);
      } else {
        showUndoNotice({ ...current, error: "Couldn't restore. Tap Retry." });
      }
    } catch {
      if (mounted.current && undoNoticeRef.current === current) {
        showUndoNotice({ ...current, error: "Couldn't restore. Tap Retry." });
      }
    } finally {
      if (pendingUndoRef.current && mounted.current) {
        const pending = pendingUndoRef.current;
        if (undoNoticeRef.current) {
          // The active Undo still needs its Retry notice; try rolling back
          // the queued removal so it is not lost. Keep it queued on failure.
          const rolledBack = await restoreWatchedLinkProductWithRecovery(linkId, pending.recovery).catch(() => undefined);
          if (rolledBack && mounted.current) {
            pendingUndoRef.current = undefined;
            setLink(rolledBack);
          }
        } else {
          pendingUndoRef.current = undefined;
          showUndoNotice(pending);
        }
      }
      undoingRef.current = false;
      if (mounted.current) {
        setUndoing(false);
      }
    }
  }

  async function restoreRemoved() {
    if (!link || restoring || checkingRef.current || undoingRef.current || removingCountRef.current > 0) { return; }
    restoringRef.current = true;
    setRestoring(true);
    try {
      let failed = 0;
      for (const productId of link.ignoredProductIds) {
        const restored = await restoreWatchedLinkProduct(linkId, productId).catch(() => undefined);
        if (!restored) { failed += 1; }
      }
      if (mounted.current) {
        if (failed === 0) {
          clearUndoTimer();
          undoNoticeRef.current = undefined;
          pendingUndoRef.current = undefined;
          setUndoNotice(undefined);
          setNotice({ tone: 'info', message: 'Restored removed products to this list.' });
        } else {
          setNotice({
            tone: 'error',
            message: `Could not restore ${failed} removed ${failed === 1 ? 'product' : 'products'}. Try again.`
          });
        }
        await load();
      }
    } finally {
      restoringRef.current = false;
      if (mounted.current) {
        setRestoring(false);
      }
    }
  }

  async function toggleNotifications(enabled: boolean) {
    if (savingNotifications) { return; }
    setSavingNotifications(true);
    const updated = await setWatchedLinkNotifications(linkId, enabled).catch(() => undefined);
    if (mounted.current) {
      if (updated) {
        setLink(updated);
        setNotice({
          tone: 'info',
          message: enabled
            ? 'New-product notifications are on for this list.'
            : 'New-product notifications are off for this list. NEW badges and Activity still update.'
        });
      } else {
        setNotice({ tone: 'error', message: 'Could not save the notification setting. Try again.' });
      }
      setSavingNotifications(false);
    }
  }

  if (loading) {
    return (
      <View style={styles.app}>
        <Header title="Watched list" onBack={() => navigate({ name: 'tabs', tab: 'watchlist' })} />
        <View style={styles.center}><ActivityIndicator color={colors.primary} /></View>
      </View>
    );
  }

  if (!link) {
    return (
      <View style={styles.app}>
        <Header title="Watched list" onBack={() => navigate({ name: 'tabs', tab: 'watchlist' })} />
        <View style={[styles.screenContent, styles.watchedListMissing]}>
          <AppText weight="bold" style={styles.emptyTitle}>This watched list no longer exists</AppText>
          <AppText muted style={styles.emptyCopy}>It may have been removed from the Watchlist.</AppText>
          <PrimaryButton label="Back to Watchlist" onPress={() => navigate({ name: 'tabs', tab: 'watchlist' })} style={styles.emptyButton} />
        </View>
      </View>
    );
  }

  const source = getWatchedListSource(link.siteKey);
  const watchedSiteKey = link.siteKey;
  const ordered = sortWatchedLinkProducts(link, productSort);
  const newIds = new Set(link.newProductIds);
  const newProducts = ordered.filter((product) => newIds.has(product.id));
  const earlierProducts = ordered.filter((product) => !newIds.has(product.id));
  const unread = isWatchedLinkUnread(link);
  const lastAttemptFailed = Boolean(link.lastError);
  const lastCheckedLabel = link.lastCheckedAt
    ? `${lastAttemptFailed ? 'Last attempt' : 'Checked'} ${formatRelativeTime(link.lastCheckedAt)}`
    : 'Not checked yet';
  const countLabel = `${ordered.length} ${ordered.length === 1 ? 'product' : 'products'}`;
  const scanLabel = link.scanPages
    ? `${lastAttemptFailed ? 'Last successful scan' : 'Scanned'} ${link.scanPages} ${link.scanPages === 1 ? 'page' : 'pages'}${link.scanTruncated ? ' · more may be available' : ''}`
    : undefined;
  const ignoredCount = link.ignoredProductIds.length;
  const groupedNewFirst = productSort === 'new_first';
  const actionProduct = actionProductId ? ordered.find((product) => product.id === actionProductId) : undefined;
  const gridCellStyle = gridColumns === 4
    ? styles.watchedGridCellFour
    : gridColumns === 3
      ? styles.watchedGridCellThree
      : styles.watchedGridCellTwo;

  function trackProduct(product: WatchedLinkProduct) {
    navigate({ name: 'add', initialUrl: product.url, autoParse: true, returnTab: 'watchlist' });
  }

  function renderWatchedProducts(products: WatchedLinkProduct[], newCard = false) {
    if (!products.length) { return null; }
    if (viewMode === 'grid') {
      return (
        <View testID="watched-product-grid" style={styles.watchedProductGrid}>
          {products.map((product) => (
            <View key={product.id} style={[styles.watchedGridCell, gridCellStyle]}>
              <WatchedListProductGridCard
                product={product}
                isNew={newIds.has(product.id)}
                checking={checking && checkingProductId === product.id}
                onOpen={() => navigate({ name: 'watchedProduct', linkId, productId: product.id })}
                onRemove={() => { removeProduct(product).catch(() => undefined); }}
                onCheckList={() => { checkNow(product.id); }}
                onTrack={() => trackProduct(product)}
                onMore={() => setActionProductId(product.id)}
                siteKey={watchedSiteKey}
              />
            </View>
          ))}
        </View>
      );
    }
    return (
      <Surface padding="none" style={[styles.watchedListProductsCard, newCard && styles.watchedListNewCard]}>
        {products.map((product, index) => (
          <SwipeableProductRow
            key={product.id}
            productId={product.id}
            disabled={checking || undoing || restoring}
            checking={checking && checkingProductId === product.id}
            recheckBlocked={checking || undoing || restoring}
            recheckLabel="Check list"
            checkingLabel="Checking…"
            blockedLabel="Checking…"
            onRecheck={() => { checkNow(product.id); }}
            onDelete={() => { removeProduct(product).catch(() => undefined); }}
          >
            <WatchedListProductRow
              product={product}
              isNew={newIds.has(product.id)}
              index={index}
              checking={checking && checkingProductId === product.id}
              onOpen={() => navigate({ name: 'watchedProduct', linkId, productId: product.id })}
              onRemove={() => { removeProduct(product).catch(() => undefined); }}
              onCheckList={() => { checkNow(product.id); }}
              onTrack={() => trackProduct(product)}
              onMore={() => setActionProductId(product.id)}
              siteKey={watchedSiteKey}
            />
          </SwipeableProductRow>
        ))}
      </Surface>
    );
  }

  return (
    <View testID="watched-list-screen" style={styles.app}>
      <Header
        title="Watched list"
        onBack={() => navigate({ name: 'tabs', tab: 'watchlist' })}
        right={(
          <Pressable accessibilityRole="button" accessibilityLabel="Remove watched list" onPress={removeList} style={styles.headerButton}>
            <Trash2 size={20} color={colors.red} />
          </Pressable>
        )}
      />
      <ScrollView
        testID="watched-list-scroll"
        contentContainerStyle={[styles.screenContent, styles.watchedListDetailContent]}
        showsVerticalScrollIndicator={false}
      >
        <Surface padding="md" style={styles.watchedListSummaryCard}>
          <View style={styles.watchedListSummaryHead}>
            <SiteIcon siteKey={link.siteKey} size={34} />
            <View style={styles.flex}>
              <AppText weight="bold" style={styles.watchedListSummaryTitle}>{link.label}</AppText>
              <AppText muted style={styles.watchedListSummarySource}>{source?.displayName ?? 'Watched list'}</AppText>
            </View>
            {link.newProductIds.length ? (
              <View style={[styles.watchedLinkNewBadge, !unread && styles.watchedListTileBadgeRead]}>
                {unread ? <View testID="watched-list-unread-dot" style={styles.watchedListUnreadDot} /> : null}
                <AppText weight="bold" style={styles.watchedLinkNewBadgeText}>{link.newProductIds.length} new</AppText>
              </View>
            ) : null}
          </View>
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={`Open source link ${link.url}`}
            onPress={() => { Linking.openURL(link.url).catch(() => undefined); }}
            style={styles.watchedListSourceLink}
          >
            <Link2 size={15} color={colors.primary} />
            <AppText style={styles.watchedListSourceUrl} numberOfLines={2}>{link.url}</AppText>
          </Pressable>
          <AppText muted style={styles.watchedLinkMeta}>{countLabel} · {lastCheckedLabel}</AppText>
          {scanLabel ? (
            <AppText muted testID="watched-scan-info" style={styles.watchedLinkMeta}>{scanLabel}</AppText>
          ) : null}
          {link.lastError ? (
            <View style={styles.watchedLinkErrorRow}>
              <CircleAlert size={15} color={colors.red} />
              <AppText style={styles.watchedLinkErrorText}>{link.lastError}</AppText>
            </View>
          ) : null}
          {link.lastError && link.lastSuccessAt ? (
            <AppText muted style={styles.detailSummaryCaption}>Last successful check: {formatRelativeTime(link.lastSuccessAt)}</AppText>
          ) : null}
          <View style={styles.watchedListNotifyRow}>
            <View style={styles.flex}>
              <AppText weight="semibold">Notify me about new products</AppText>
              <AppText muted style={styles.fieldHint}>Off keeps NEW badges and Activity updates, but skips the Android notification.</AppText>
            </View>
            <Switch
              testID="watched-notify-switch"
              accessibilityLabel={`Notify about new products in ${link.label}`}
              value={link.notifyNewProducts !== false}
              disabled={savingNotifications}
              onValueChange={toggleNotifications}
              trackColor={{ true: colors.primary }}
            />
          </View>
        </Surface>

        {notice ? (
          <Surface variant={notice.tone === 'error' ? 'muted' : 'accent'} padding="sm" style={styles.watchedLinksNotice}>
            <AppText accessibilityLiveRegion="polite" style={notice.tone === 'error' ? styles.watchedLinksErrorText : undefined}>
              {notice.message}
            </AppText>
          </Surface>
        ) : null}

        {ordered.length > 0 ? (
          <View testID="watched-view-bar" style={styles.watchedViewBar}>
            <AppText muted style={styles.watchedViewLabel}>View</AppText>
            <View style={styles.watchedViewToggle}>
              <Pressable
                testID="watched-view-list"
                accessibilityRole="button"
                accessibilityLabel="List view"
                accessibilityState={{ selected: viewMode === 'list' }}
                onPress={() => changeViewMode('list')}
                style={[styles.watchedViewButton, viewMode === 'list' && styles.watchedViewButtonActive]}
              >
                <List size={16} color={viewMode === 'list' ? colors.primary : colors.textMuted} />
                <AppText weight="semibold" style={[styles.watchedViewButtonText, viewMode === 'list' && styles.watchedViewButtonTextActive]}>List</AppText>
              </Pressable>
              <Pressable
                testID="watched-view-grid"
                accessibilityRole="button"
                accessibilityLabel="Grid view"
                accessibilityState={{ selected: viewMode === 'grid' }}
                onPress={() => changeViewMode('grid')}
                style={[styles.watchedViewButton, viewMode === 'grid' && styles.watchedViewButtonActive]}
              >
                <LayoutGrid size={16} color={viewMode === 'grid' ? colors.primary : colors.textMuted} />
                <AppText weight="semibold" style={[styles.watchedViewButtonText, viewMode === 'grid' && styles.watchedViewButtonTextActive]}>Grid</AppText>
              </Pressable>
            </View>
          </View>
        ) : null}

        {ordered.length > 0 ? (
          <View style={styles.watchedListSortSection}>
            <AppText weight="semibold" style={styles.filterLabel}>Sort</AppText>
            <View style={styles.textFilterRail}>
              {WATCHED_PRODUCT_SORT_OPTIONS.map((option) => {
                const active = productSort === option.value;
                return (
                  <Pressable
                    key={option.value}
                    testID={`watched-list-sort-${option.value}`}
                    accessibilityRole="button"
                    accessibilityLabel={`Sort by ${option.label}`}
                    accessibilityState={{ selected: active }}
                    onPress={() => setProductSort(option.value)}
                    style={({ pressed }) => [styles.textFilterButton, active && styles.textFilterButtonSelected, pressed && styles.storeFilterButtonPressed]}
                  >
                    <AppText weight="semibold" style={[styles.textFilterText, active && styles.textFilterTextSelected]}>{option.label}</AppText>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}

        {ordered.length === 0 ? (
          <Surface variant="muted" padding="md" style={styles.watchedLinksEmpty}>
            <AppText muted>
              {ignoredCount > 0
                ? 'All products in this snapshot are removed from this list. Restore them below or run a new check.'
                : link.lastError
                  ? link.lastSuccessAt
                    ? 'The last successful check found no products. Tap Check now to retry.'
                    : 'This list has not been read successfully yet. Tap Check now to try again.'
                  : link.lastSuccessAt
                    ? 'No products are listed for this link right now.'
                    : 'Tap Check now to load the baseline products for this list.'}
            </AppText>
          </Surface>
        ) : groupedNewFirst ? (
          <>
            {newProducts.length ? (
              <View testID="watched-list-new-section" style={styles.watchedListSection}>
                <View style={styles.watchedListSectionHeader}>
                  <AppText weight="bold" accessibilityRole="header" style={styles.watchedListSectionTitle}>New since last check</AppText>
                  <View style={styles.watchedListCountPill}>
                    <AppText weight="bold" style={styles.watchedListCountText}>{newProducts.length}</AppText>
                  </View>
                </View>
                {renderWatchedProducts(newProducts, true)}
              </View>
            ) : null}
            <View style={styles.watchedListSection}>
              <AppText weight="bold" accessibilityRole="header" style={styles.watchedListSectionTitle}>
                {newProducts.length ? 'Earlier products' : 'Products'}{earlierProducts.length ? ` (${earlierProducts.length})` : ''}
              </AppText>
              {earlierProducts.length ? (
                renderWatchedProducts(earlierProducts)
              ) : (
                <AppText muted>No earlier products in this snapshot.</AppText>
              )}
            </View>
          </>
        ) : (
          <View style={styles.watchedListSection}>
            <AppText weight="bold" accessibilityRole="header" style={styles.watchedListSectionTitle}>Products ({ordered.length})</AppText>
            {renderWatchedProducts(ordered)}
          </View>
        )}

        {ignoredCount > 0 ? (
          <Pressable
            testID="watched-restore-removed"
            accessibilityRole="button"
            accessibilityLabel={`Restore ${ignoredCount} removed ${ignoredCount === 1 ? 'product' : 'products'}`}
            disabled={restoring || checking || undoing}
            onPress={restoreRemoved}
            style={styles.watchedRestoreRow}
          >
            <AppText weight="semibold" style={styles.watchedLinksInlineActionText}>
              {restoring ? 'Restoring…' : `Restore ${ignoredCount} removed ${ignoredCount === 1 ? 'product' : 'products'}`}
            </AppText>
          </Pressable>
        ) : null}

        <AppText muted style={styles.watchedLinksHelp}>
          {link.scanPages
            ? lastAttemptFailed
              ? `The last successful scan read ${link.scanPages} ${link.scanPages === 1 ? 'page' : 'pages'}${link.scanTruncated ? '; more products may be available' : ''}. The latest check failed, so the previous snapshot is kept. Scan depth is capped at 150 products.`
              : `Qeemat scanned ${link.scanPages} ${link.scanPages === 1 ? 'page' : 'pages'} on the last check${link.scanTruncated ? '; more products may be available' : ''}. Scan depth is capped at 150 products.`
            : watchedListPaginationActive(link.url, link.siteKey)
              ? `${source?.displayName ?? 'This store'} supports verified pagination; Qeemat scans up to ${source?.pagination?.maxPages ?? 3} pages (max 150 products) per check.`
              : `${source?.displayName ?? 'This store'} is read from its first page only; Qeemat does not follow pagination for this link.`} Opening this list acknowledges the unread dot; NEW badges stay visible until the next successful check.
        </AppText>
      </ScrollView>
      {undoNotice ? (
        <View pointerEvents="box-none" style={[styles.undoSnackbarWrap, styles.watchedUndoSnackbarWrap]}>
          <View testID="watched-list-undo-bar" accessibilityLiveRegion="polite" style={styles.undoSnackbar}>
            <Trash2 size={17} color={colors.red} />
            <View style={styles.undoSnackbarCopy}>
              <AppText weight="semibold" numberOfLines={1} style={styles.undoSnackbarTitle}>{undoNotice.product.title}</AppText>
              <AppText muted style={[styles.undoSnackbarSubtitle, undoNotice.error && styles.undoSnackbarSubtitleError]}>
                {undoNotice.error ?? 'Removed from this list'}
              </AppText>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={undoNotice.error ? `Retry restoring ${undoNotice.product.title}` : `Undo removing ${undoNotice.product.title}`}
              accessibilityState={{ disabled: undoing || checking || restoring, busy: undoing }}
              disabled={undoing || checking || restoring}
              onPress={() => { undoRemoval().catch(() => undefined); }}
              style={({ pressed }) => [styles.undoButton, pressed && styles.storeFilterButtonPressed]}
            >
              {undoing ? <ActivityIndicator size="small" color={colors.primary} /> : <AppText weight="bold" style={styles.undoButtonText}>{undoNotice.error ? 'Retry' : 'Undo'}</AppText>}
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Dismiss removal notice" onPress={dismissUndoNotice} hitSlop={8} style={styles.undoDismiss}>
              <X size={16} color={colors.textMuted} />
            </Pressable>
          </View>
        </View>
      ) : null}
      <View testID="watched-list-actions" style={styles.watchedListActions}>
        <PrimaryButton
          label={checking ? 'Checking...' : 'Check now'}
          variant="outline"
          onPress={() => { checkNow(); }}
          loading={checking}
          disabled={undoing || restoring}
          icon={!checking ? <RefreshCcw size={18} color={colors.primary} /> : undefined}
          style={styles.bottomActionHalf}
        />
        <PrimaryButton
          label="Track another list"
          variant="outline"
          onPress={() => navigate({ name: 'addList' })}
          icon={<Plus size={18} color={colors.primary} />}
          style={styles.bottomActionHalf}
        />
      </View>
      <WatchedListItemActionsSheet
        visible={Boolean(actionProduct)}
        title={actionProduct?.title ?? ''}
        checking={checking}
        removeDisabled={checking || undoing || restoring}
        onClose={() => setActionProductId(undefined)}
        onCheckList={() => {
          const product = actionProduct;
          setActionProductId(undefined);
          if (product) { checkNow(product.id); }
        }}
        onTrack={() => {
          const product = actionProduct;
          setActionProductId(undefined);
          if (product) { trackProduct(product); }
        }}
        onOpenLink={() => {
          const product = actionProduct;
          setActionProductId(undefined);
          if (product) { Linking.openURL(product.url).catch(() => undefined); }
        }}
        onRemove={() => {
          const product = actionProduct;
          if (product) { removeProduct(product).catch(() => undefined); }
        }}
      />
    </View>
  );
}

function watchedPriceHistorySnapshots(points: WatchedProductPricePoint[]): PriceSnapshot[] {
  return points.map((point, index) => ({
    id: index + 1,
    trackedProductId: 0,
    priceMinor: point.priceMinor,
    currency: point.currency,
    availability: 'in_stock',
    status: 'ok',
    source: 'unknown',
    checkedAt: point.checkedAt
  }));
}

type WatchedProductNotice = { tone: 'error' | 'success' | 'info'; message: string };

/**
 * Detail page for a product inside a watched list. The price and chart come
 * from the watched list's snapshots/history, not from a standalone tracker;
 * Track price hands off to the existing Add flow for variant selection.
 */
export function WatchedProductDetailScreen({ linkId, productId, navigate }: { linkId: string; productId: string; navigate: (route: Route) => void }) {
  const [link, setLink] = useState<WatchedLink>();
  const [history, setHistory] = useState<WatchedProductHistoryMap>({});
  const [trackedProducts, setTrackedProducts] = useState<TrackedProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [checking, setChecking] = useState(false);
  const [notice, setNotice] = useState<WatchedProductNotice>();
  const [imageFailed, setImageFailed] = useState(false);
  const mounted = useRef(true);
  const checkingRef = useRef(false);
  const { width: viewportWidth } = useWindowDimensions();
  const wideLayout = Platform.OS === 'web' && viewportWidth >= 1000;
  const linkedProductImageUrl = link?.products.find((entry) => entry.id === productId)?.imageUrl;

  const load = useCallback(async () => {
    const [currentLink, currentHistory, tracked] = await Promise.all([
      getWatchedLink(linkId),
      getWatchedProductHistory(linkId),
      listTrackedProducts().catch(() => [])
    ]);
    if (!mounted.current) { return; }
    setLink(currentLink);
    setHistory(currentHistory);
    setTrackedProducts(tracked);
    setLoading(false);
  }, [linkId]);

  useEffect(() => {
    mounted.current = true;
    load().catch(() => {
      if (mounted.current) { setLoading(false); }
    });
    return () => { mounted.current = false; };
  }, [load]);

  useEffect(() => {
    setImageFailed(false);
  }, [linkId, productId, linkedProductImageUrl]);

  async function checkListNow() {
    if (checkingRef.current) { return; }
    checkingRef.current = true;
    setChecking(true);
    setNotice(undefined);
    const result = await checkWatchedLinkNow(linkId).catch(() => undefined);
    checkingRef.current = false;
    if (!mounted.current) { return; }
    await load().catch(() => undefined);
    if (!mounted.current) { return; }
    setChecking(false);
    if (!result) {
      setNotice({ tone: 'error', message: 'Could not check the list. Try again.' });
      return;
    }
    if (!result.ok) {
      setNotice({ tone: 'error', message: `Could not check the list: ${result.message}` });
      return;
    }
    const count = visibleWatchedLinkProducts(result.link).length;
    if (result.firstCheck) {
      setNotice({ tone: 'success', message: `Baseline saved: ${count} ${count === 1 ? 'product' : 'products'}. Future checks will flag new arrivals.` });
    } else if (result.newProducts.length) {
      setNotice({ tone: 'success', message: `${result.newProducts.length} new ${result.newProducts.length === 1 ? 'product' : 'products'} found in ${result.link.label}.` });
    } else {
      setNotice({ tone: 'info', message: `No new products. ${count} ${count === 1 ? 'product is' : 'products are'} currently listed.` });
    }
  }

  if (loading) {
    return (
      <View style={styles.app}>
        <Header title="Watched product" onBack={() => navigate({ name: 'watchedList', id: linkId })} />
        <View style={styles.center}><ActivityIndicator color={colors.primary} /></View>
      </View>
    );
  }

  if (!link) {
    return (
      <View testID="watched-product-missing-list" style={styles.app}>
        <Header title="Watched product" onBack={() => navigate({ name: 'tabs', tab: 'watchlist' })} />
        <View style={[styles.screenContent, styles.watchedListMissing]}>
          <AppText weight="bold" style={styles.emptyTitle}>This watched list no longer exists</AppText>
          <AppText muted style={styles.emptyCopy}>It may have been removed from the Watchlist.</AppText>
          <PrimaryButton label="Back to Watchlist" onPress={() => navigate({ name: 'tabs', tab: 'watchlist' })} style={styles.emptyButton} />
        </View>
      </View>
    );
  }

  const product = link.products.find((entry) => entry.id === productId);
  const ignored = link.ignoredProductIds.includes(productId);
  if (!product || ignored) {
    return (
      <View testID="watched-product-missing" style={styles.app}>
        <Header title="Watched product" onBack={() => navigate({ name: 'watchedList', id: linkId })} />
        <View style={[styles.screenContent, styles.watchedListMissing]}>
          <AppText weight="bold" style={styles.emptyTitle}>This product is no longer in the watched list</AppText>
          <AppText muted style={styles.emptyCopy}>
            {ignored ? 'It is hidden from this list. Restore removed products from the list to see it again.' : 'The latest list snapshot no longer includes it.'}
          </AppText>
          <PrimaryButton label="Back to watched list" onPress={() => navigate({ name: 'watchedList', id: linkId })} style={styles.emptyButton} />
        </View>
      </View>
    );
  }

  const site = getSiteByKey(link.siteKey);
  const isNew = link.newProductIds.includes(product.id);
  const allStoredPoints = [...(history[product.id] ?? [])].sort((left, right) => left.checkedAt.localeCompare(right.checkedAt));
  // History keeps observations across a currency switch, but insights/chart
  // must never mix currencies: only the current product currency is plotted.
  const storedPoints = allStoredPoints.filter((point) => point.currency === product.currency);
  const otherCurrencyCount = allStoredPoints.length - storedPoints.length;
  const displayPoints: WatchedProductPricePoint[] = storedPoints.length
    ? storedPoints
    : product.priceMinor !== undefined
      ? [{ priceMinor: product.priceMinor, currency: product.currency, checkedAt: link.lastSuccessAt ?? link.createdAt }]
      : [];
  const historySnapshots = watchedPriceHistorySnapshots(displayPoints);
  const insights = calculatePriceInsights(historySnapshots);
  const previousPoint = displayPoints.length >= 2 ? displayPoints[displayPoints.length - 2] : undefined;
  const delta = product.priceMinor !== undefined && previousPoint && previousPoint.currency === product.currency
    ? product.priceMinor - previousPoint.priceMinor
    : 0;
  const trackedMatch = findTrackedProductForWatchedProduct(product, link.siteKey, trackedProducts);
  const trackedPrice = trackedMatch
    ? (trackedMatch.currentPriceMinor !== undefined
      ? formatPrice(trackedMatch.currentPriceMinor, trackedMatch.currency, trackedMatch.priceBasis)
      : 'Price unavailable')
    : undefined;
  const lastAttemptFailed = Boolean(link.lastError);
  const lastCheckedLabel = link.lastCheckedAt
    ? `${lastAttemptFailed ? 'Last attempt' : 'List checked'} ${formatRelativeTime(link.lastCheckedAt)}`
    : 'List not checked yet';
  const openInStore = () => { Linking.openURL(product.url).catch(() => undefined); };
  const trackProduct = () => navigate({ name: 'add', initialUrl: product.url, autoParse: true, returnTab: 'watchlist' });
  const currencyNote = otherCurrencyCount > 0
    ? ` ${otherCurrencyCount} ${otherCurrencyCount === 1 ? 'observation' : 'observations'} in another currency ${otherCurrencyCount === 1 ? 'is' : 'are'} kept separately and not mixed into these insights.`
    : '';
  const historyNote = (storedPoints.length
    ? `Recorded from ${storedPoints.length === 1 ? 'a watched-list check' : 'watched-list checks'}; it updates when this list is checked, not continuously.`
    : 'Showing the latest list snapshot as the starting point; price history builds as this list is checked.') + currencyNote;

  return (
    <View testID="watched-product-screen" style={styles.app}>
      <ScrollView
        testID="watched-product-scroll"
        contentContainerStyle={[styles.screenContent, styles.detailContent, wideLayout && styles.detailContentWide]}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.detailBanner, wideLayout && styles.detailBannerWide]}>
          <View style={styles.detailBannerRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Go back"
              onPress={() => navigate({ name: 'watchedList', id: linkId })}
              style={styles.detailBannerButton}
            >
              <ArrowLeft size={22} color={colors.surface} />
            </Pressable>
            <View style={styles.detailBannerBrand}>
              <Image source={require('./assets/app-icon/qeemat-q-tag.png')} style={styles.detailBannerLogo} />
              <AppText weight="bold" style={styles.detailBannerWordmark}>Watched product</AppText>
            </View>
            <View style={styles.detailBannerActions}>
              <Pressable accessibilityLabel="Open in store" accessibilityRole="button" onPress={openInStore} style={styles.detailBannerButton}>
                <ExternalLink size={20} color={colors.surface} />
              </Pressable>
            </View>
          </View>
        </View>

        <View style={[styles.flex, styles.watchedProductStack, wideLayout && styles.watchedProductStackWide]}>
          {notice ? (
            <Surface variant={notice.tone === 'error' ? 'muted' : 'accent'} padding="sm" style={styles.watchedLinksNotice}>
              <AppText accessibilityLiveRegion="polite" style={notice.tone === 'error' ? styles.watchedLinksErrorText : undefined}>
                {notice.message}
              </AppText>
            </Surface>
          ) : null}

          <Surface testID="watched-product-summary" style={styles.watchedProductSummaryCard}>
            <View style={styles.detailSummaryRow}>
              <View style={styles.detailSummaryImageWrap}>
                {product.imageUrl && !imageFailed ? (
                  <Image
                    source={productImageSource(product.imageUrl, link.siteKey)}
                    style={styles.detailSummaryImage}
                    resizeMode="contain"
                    onError={() => setImageFailed(true)}
                  />
                ) : (
                  <ImageOff size={28} color={colors.textMuted} />
                )}
              </View>
              <View style={styles.detailSummaryBody}>
                <View style={styles.watchedProductTitleLine}>
                  {isNew ? (
                    <View testID="watched-new-pill" style={styles.watchedProductNewPill}>
                      <AppText weight="bold" style={styles.watchedProductNewPillText}>NEW</AppText>
                    </View>
                  ) : null}
                  <AppText weight="semibold" style={[styles.detailSummaryTitle, styles.watchedProductTitleText]}>{product.title}</AppText>
                </View>
                {product.brand ? <AppText muted style={styles.detailSummaryCaption}>{product.brand}</AppText> : null}
                <AppText muted style={styles.detailSummaryCaption}>Price from watched list</AppText>
                <View style={styles.detailSummaryPriceRow}>
                  <AppText weight="bold" style={styles.detailSummaryPrice}>{formatPrice(product.priceMinor, product.currency)}</AppText>
                  {delta < 0 ? <PriceDirectionBadge direction="down" text={`${formatPrice(Math.abs(delta), product.currency)} lower`} /> : null}
                  {delta > 0 ? <PriceDirectionBadge direction="up" text={`${formatPrice(delta, product.currency)} higher`} /> : null}
                </View>
                <View style={styles.detailSummaryRetailer}>
                  <SiteIcon siteKey={link.siteKey} size={14} />
                  <AppText muted style={styles.detailSummaryCaption}>{site.shortName}</AppText>
                </View>
                <View style={styles.watchedProductMetaRows}>
                  <AppText muted style={styles.watchedProductMetaText}>From “{link.label}”</AppText>
                  <View style={styles.watchedProductMetaRow}>
                    <RefreshCcw size={12} color={colors.textMuted} />
                    <AppText muted style={styles.watchedProductMetaText}>{lastCheckedLabel}</AppText>
                  </View>
                  {lastAttemptFailed && link.lastSuccessAt ? (
                    <View style={styles.watchedProductMetaRow}>
                      <Check size={12} color={colors.textMuted} />
                      <AppText muted style={styles.watchedProductMetaText}>Last successful check {formatRelativeTime(link.lastSuccessAt)}</AppText>
                    </View>
                  ) : null}
                  {product.firstSeenAt ? (
                    <View style={styles.watchedProductMetaRow}>
                      <Clock size={12} color={colors.textMuted} />
                      <AppText muted style={styles.watchedProductMetaText}>First seen {formatRelativeTime(product.firstSeenAt)}</AppText>
                    </View>
                  ) : null}
                </View>
              </View>
            </View>
          </Surface>

          {trackedMatch ? (
            <Surface testID="watched-product-tracked-card" style={styles.watchedProductTrackedCard}>
              <View style={styles.watchedProductTrackedHeader}>
                <View style={styles.watchedProductTrackedBadge}>
                  <Check size={13} color={colors.green} />
                  <AppText weight="semibold" style={styles.watchedProductTrackedBadgeText}>Tracked individually</AppText>
                </View>
                <AppText muted style={styles.detailSummaryCaption}>Updated {formatRelativeTime(trackedMatch.updatedAt)}</AppText>
              </View>
              <AppText muted style={styles.watchedProductHelpText}>
                Tracked separately at {trackedPrice}{trackedMatch.lastCheckedAt ? ` · checked ${formatRelativeTime(trackedMatch.lastCheckedAt)}` : ''}. It has its own checks, alerts and full price history.
              </AppText>
              <PrimaryButton
                label="View tracked product"
                variant="outline"
                onPress={() => navigate({ name: 'detail', id: trackedMatch.id })}
                icon={<Bookmark size={18} color={colors.primary} />}
              />
            </Surface>
          ) : (
            <Surface testID="watched-product-track-card" style={styles.watchedProductTrackCard}>
              <AppText weight="bold" style={styles.detailCardTitle}>Track this product’s price</AppText>
              <AppText muted style={styles.watchedProductHelpText}>
                Watched-list checks refresh this snapshot price together. Track this product to get individual checks, complete price history and price alerts.
              </AppText>
              <PrimaryButton
                label="Track price"
                onPress={trackProduct}
                icon={<Plus size={18} color={colors.surface} />}
              />
            </Surface>
          )}

          <Surface padding="none" style={styles.detailCard}>
            <View style={styles.detailCardHeader}>
              <AppText weight="bold" style={styles.detailCardTitle}>Price insights</AppText>
              <AppText muted style={styles.detailSummaryCaption}>
                {insights.observations} recorded {insights.observations === 1 ? 'price' : 'prices'}
              </AppText>
            </View>
            {insights.observations > 0 ? (
              <>
                <DetailInsightRow label="Lowest price" price={insights.lowestPriceMinor} currency={product.currency} tone="green" />
                <View style={styles.detailDivider} />
                <DetailInsightRow label="Highest price" price={insights.highestPriceMinor} currency={product.currency} tone="red" />
                <View style={styles.detailDivider} />
                <DetailInsightRow label="Average price" price={insights.averagePriceMinor} currency={product.currency} tone="neutral" />
              </>
            ) : (
              <AppText muted style={[styles.watchedProductHelpText, styles.watchedProductEmptyInsights]}>
                Price insights appear after a priced watched-list check.
              </AppText>
            )}
          </Surface>

          <SectionTitle title="Price history" />
          <AppText muted style={styles.watchedProductHistoryNote}>{historyNote}</AppText>
          <PriceChart snapshots={historySnapshots} currency={product.currency} />
        </View>
      </ScrollView>
      <View testID="watched-product-actions" style={styles.bottomActionRow}>
        <PrimaryButton
          label={checking ? 'Checking...' : 'Check list now'}
          variant="outline"
          onPress={() => { checkListNow().catch(() => undefined); }}
          loading={checking}
          icon={!checking ? <RefreshCcw size={18} color={colors.primary} /> : undefined}
          style={styles.bottomActionHalf}
        />
        <PrimaryButton
          label="Open in store"
          variant="outline"
          onPress={openInStore}
          icon={<ExternalLink size={18} color={colors.primary} />}
          style={styles.bottomActionHalf}
        />
      </View>
    </View>
  );
}

export function rotateDiscoveryProducts<T>(products: T[], offset: number): T[] {
  const first = products.slice(0, 24);
  if (first.length < 2) { return products; }
  const shift = offset % first.length;
  return [...first.slice(shift), ...first.slice(0, shift), ...products.slice(24)];
}

/** Avoid replacing tracker state (and regrouping Explore) when a reload returns the same data. */
export function sameTrackedProducts(current: TrackedProduct[], next: TrackedProduct[]): boolean {
  return current === next || (current.length === next.length && JSON.stringify(current) === JSON.stringify(next));
}

type CachedDiscoveryScope = {
  products: DiscoveryProduct[];
  refreshedAt?: string;
  stale: boolean;
  sources?: DiscoveryCatalogResult['sources'];
  failedCollectionIds: string[];
  historyUnavailable?: boolean;
  cachedAt: number;
};

export function OpportunityScreen({ navigate, active = true, sessionOffset }: { navigate: (route: Route) => void; active?: boolean; sessionOffset?: number }) {
  const [searchInput, setSearchInput] = useState('');
  const [searchError, setSearchError] = useState<string>();
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResult, setSearchResult] = useState<ProductSearchResult>();
  const [appActive, setAppActive] = useState(AppState.currentState !== 'background' && AppState.currentState !== 'inactive');
  const visible = active && appActive;
  const { feed: feedRequest, search: searchRequest, begin, queue, cancel, isBusy, pendingIntent } = useExploreRequests();
  const searchBusy = searchRequest.phase === 'running';
  const catalogBusy = feedRequest.phase === 'queued' || feedRequest.phase === 'running';
  const loading = feedRequest.phase === 'queued' || (feedRequest.phase === 'running' && !feedRequest.published);
  const refreshing = (feedRequest.phase === 'running' && feedRequest.intent === 'refresh') || (searchRequest.phase === 'running' && searchRequest.intent === 'refresh');
  const [searchRetailer, setSearchRetailer] = useState<SiteKey>();
  const discoveryScroll = useRef(0);
  const savedDiscoveryScroll = useRef(0);
  const restoreScroll = useRef(false);
  const scopeCache = useRef(new Map<string, CachedDiscoveryScope>());
  const hasPublishedCatalog = useRef(false);
  const wasActive = useRef(active);
  const activeRef = useRef(active);
  const appStateRef = useRef(AppState.currentState);
  const lastAutoLoadAt = useRef(0);
  const atBottom = useRef(false);
  const viewportHeight = useRef(0);
  const lastContentHeight = useRef(0);
  const shortContent = useRef(false);
  const autoRetryTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const maybeLoadMoreRef = useRef<(automatic?: boolean, force?: boolean) => void>(() => {});
  const recordedSeenSourceKey = useRef('');
  const displayGroupsLength = useRef(0);
  const feedAutoMoreCount = useRef(0);
  const feedAutoMoreStopped = useRef(false);
  const pendingFeedMore = useRef<{ baselineGroups: number } | null>(null);
  const searchAutoMoreCount = useRef(0);
  const searchAutoMoreStopped = useRef(false);
  const pendingSearchMore = useRef<{ baselineGroups: number } | null>(null);
  const wasCatalogBusy = useRef(false);
  const wasSearchBusy = useRef(false);
  const [discoveryProducts, setDiscoveryProducts] = useState<DiscoveryProduct[]>([]);
  const [preferences, setPreferences] = useState<DiscoveryPreferences>();
  const [trackedProducts, setTrackedProducts] = useState<TrackedProduct[]>([]);
  const [trackersReady, setTrackersReady] = useState(false);
  const applyTrackedProducts = useCallback((tracked: TrackedProduct[]) => {
    setTrackedProducts((current) => sameTrackedProducts(current, tracked) ? current : tracked);
  }, []);
  const [savedSnapshotShown, setSavedSnapshotShown] = useState(false);
  const [feedAutoMoreBlocked, setFeedAutoMoreBlocked] = useState(false);
  const [searchAutoMoreBlocked, setSearchAutoMoreBlocked] = useState(false);
  const [revisitToken, setRevisitToken] = useState(0);
  const revisitState = useRef({ active: visible, searchQuery, preferences, searchResult });
  const runProductSearchRef = useRef<(query: string, force?: boolean, previous?: ProductSearchResult, options?: { revalidate?: boolean }) => Promise<void>>(async () => undefined);
  revisitState.current = { active: visible, searchQuery, preferences, searchResult };
  activeRef.current = active;
  const watchedCategories = useMemo(() => watchlistCategories(trackedProducts), [trackedProducts]);
  const watchedCategoryKey = watchedCategories.join(',');
  const tasteProfile = useMemo(() => buildDiscoveryTasteProfile(trackedProducts), [trackedProducts]);
  const personalized = useMemo(() => hasDiscoveryTasteProfile(tasteProfile), [tasteProfile]);
  const profileSummary = useMemo(() => discoveryTasteSummary(tasteProfile), [tasteProfile]);
  const hasTrackers = useMemo(() => trackedProducts.some((product) => product.isActive && !product.isArchived), [trackedProducts]);
  const [trackingProductId, setTrackingProductId] = useState<string>();
  const [category, setCategory] = useState<DiscoveryCategory>();
  const [brand, setBrand] = useState<string>();
  const [retailer, setRetailer] = useState<SiteKey>();
  const [browseAll, setBrowseAll] = useState(false);
  const [showSources, setShowSources] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [collectionId, setCollectionId] = useState<string>();
  const scopePrefix = [category ?? 'watch', retailer ?? '', collectionId ?? '', browseAll ? 'all' : ''].join('|');
  const scopeBase = `${scopePrefix}|${watchedCategoryKey}`;
  const [batchState, setBatchState] = useState<{ scope: string; limit: number }>({ scope: scopeBase, limit: 24 });
  // A scope change always starts at the normal 24-listing batch, even before
  // the reset effect below runs. That keeps the initial load for the new scope
  // from firing with the previous scope's expanded limit and starting twice.
  const batchLimit = batchState.scope === scopeBase ? batchState.limit : 24;
  const setBatchLimit = useCallback((updater: number | ((current: number) => number)) => {
    setBatchState((current) => {
      const currentLimit = current.scope === scopeBase ? current.limit : 24;
      const next = typeof updater === 'function' ? updater(currentLimit) : updater;
      return { scope: scopeBase, limit: next };
    });
  }, [scopeBase]);
  const [catalog, setCatalog] = useState<DiscoveryCatalogResult>();
  const [discoveryVisibleCount, setDiscoveryVisibleCount] = useState(12);
  const [searchVisibleCount, setSearchVisibleCount] = useState(12);
  const [notice, setNotice] = useState<{ message: string; trackedId?: number }>();
  const [compareGroupId, setCompareGroupId] = useState<string>();
  const [pendingProduct, setPendingProduct] = useState<{ listing: DiscoveryProduct; parsed: ParsedProduct }>();
  const [variantAttributes, setVariantAttributes] = useState<VariantAttributes>({});
  const [variantSaveState, setVariantSaveState] = useState<TrackingSaveState>({ phase: 'idle' });
  const savingVariant = variantSaveState.phase === 'verifying' || variantSaveState.phase === 'saving';
  const [variantError, setVariantError] = useState<string>();
  const trackingBusy = useRef(false);
  const [maximumPrice, setMaximumPrice] = useState('');
  const scrollRef = useRef<ScrollView>(null);
  const [catalogState, setCatalogState] = useState<{ refreshedAt?: string; stale: boolean }>({ stale: false });
  const invalidateExploreCache = useCallback(() => {
    scopeCache.current.clear();
    setRevisitToken((token) => token + 1);
  }, []);
  function clearAutoRetry() {
    if (autoRetryTimer.current !== undefined) {
      clearTimeout(autoRetryTimer.current);
      autoRetryTimer.current = undefined;
    }
  }
  useEffect(() => {
    if (!visible) { return undefined; }
    let cancelled = false;
    listTrackedProducts().then((tracked) => {
      if (cancelled) { return; }
      applyTrackedProducts(tracked);
      setTrackersReady(true);
    }).catch(() => {
      if (!cancelled) { setTrackersReady(true); }
    });
    return () => { cancelled = true; };
  }, [visible, applyTrackedProducts]);
  useEffect(() => {
    // Explore being focused and foregrounded makes background discovery yield.
    setDiscoveryForegroundActive(visible);
    return () => { setDiscoveryForegroundActive(false); };
  }, [visible]);
  useEffect(() => subscribeDiscoveryDataCleared(() => {
    recordedSeenSourceKey.current = '';
  }), []);
  useEffect(() => {
    const becameActive = active && !wasActive.current;
    wasActive.current = active;
    if (becameActive) { invalidateExploreCache(); }
  }, [active, invalidateExploreCache]);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      const returningToForeground = appStateRef.current !== 'active' && nextState === 'active';
      appStateRef.current = nextState;
      setAppActive(nextState === 'active');
      if (returningToForeground && activeRef.current) { invalidateExploreCache(); }
    });
    return () => subscription.remove();
  }, [invalidateExploreCache]);

  const load = useCallback(async (force = false, request: ExploreRequestLease = begin('feed', force ? 'refresh' : pendingIntent('feed'))) => {
    if (!preferences || searchQuery) { request.cancel(); return; }
    const defaultScope = !category && !retailer && !collectionId && !browseAll;
    const scopeKey = [category ?? 'watch', retailer ?? '', collectionId ?? '', browseAll ? 'all' : '', batchLimit, watchedCategoryKey].join('|');
    let firstPublish = true;
    let pendingSnapshot: DiscoveryCatalogResult | undefined;
    let pendingFromSnapshot = false;
    let lastPublished: DiscoveryCatalogResult | undefined;
    let flushTimer: ReturnType<typeof setTimeout> | undefined;
    let snapshotFallback: DiscoveryCatalogResult | undefined;
    const commit = (next: DiscoveryCatalogResult, fromSnapshot: boolean) => {
      lastPublished = next;
      request.publish(() => {
        setCatalog(next);
        setDiscoveryProducts(next.products);
        setCatalogState({ refreshedAt: next.refreshedAt, stale: next.stale });
        setSavedSnapshotShown(fromSnapshot);
      });
    };
    const resolveDisplay = (next: DiscoveryCatalogResult): { display: DiscoveryCatalogResult; fromSnapshot: boolean } => {
      if (snapshotFallback && !next.products.length) {
        return {
          display: {
            ...next,
            products: snapshotFallback.products,
            refreshedAt: next.refreshedAt ?? snapshotFallback.refreshedAt,
            stale: true,
            sources: next.sources ?? snapshotFallback.sources,
            ...(next.historyUnavailable || snapshotFallback.historyUnavailable ? { historyUnavailable: true } : {})
          },
          fromSnapshot: true
        };
      }
      if (next.products.length) {
        snapshotFallback = undefined;
        hasPublishedCatalog.current = true;
      }
      return { display: next, fromSnapshot: false };
    };
    const update = (next: DiscoveryCatalogResult) => {
      if (!request.isCurrent()) { return; }
      const { display, fromSnapshot } = resolveDisplay(next);
      if (firstPublish) {
        firstPublish = false;
        commit(display, fromSnapshot);
        return;
      }
      pendingSnapshot = display;
      pendingFromSnapshot = fromSnapshot;
      if (flushTimer === undefined) {
        flushTimer = setTimeout(() => {
          flushTimer = undefined;
          if (!request.isCurrent() || !pendingSnapshot) { return; }
          const latest = pendingSnapshot;
          const latestFromSnapshot = pendingFromSnapshot;
          pendingSnapshot = undefined;
          commit(latest, latestFromSnapshot);
        }, DISCOVERY_PUBLISH_INTERVAL_MS);
      }
    };
    try {
      const cached = force ? undefined : scopeCache.current.get(scopeKey);
      if (cached && Date.now() - cached.cachedAt < DISCOVERY_SCOPE_TTL_MS) {
        update({ products: cached.products, refreshedAt: cached.refreshedAt, stale: cached.stale, failedCollectionIds: cached.failedCollectionIds, sources: cached.sources, ...(cached.historyUnavailable ? { historyUnavailable: true } : {}) });
        return;
      }
      if (!force && defaultScope && !hasPublishedCatalog.current) {
        const snapshot = await getDiscoveryFeedSnapshot();
        if (!request.isCurrent()) { return; }
        if (snapshot && isDiscoveryFeedSnapshotUsable(snapshot, { parserVersion: DISCOVERY_PARSER_VERSION })) {
          snapshotFallback = {
            products: snapshot.products,
            refreshedAt: snapshot.refreshedAt ?? snapshot.savedAt,
            stale: isDiscoveryFeedSnapshotStale(snapshot),
            failedCollectionIds: snapshot.failedCollectionIds,
            sources: snapshot.sources,
            ...(snapshot.historyUnavailable ? { historyUnavailable: true } : {})
          };
          firstPublish = false;
          commit(snapshotFallback, true);
        }
      }
      const result = await loadDiscoveryCatalog(undefined, { force, onUpdate: update, isCancelled: () => !request.isCurrent(), scope: {
        categories: category ? [category] : browseAll || retailer || collectionId ? [] : watchedCategoryKey ? watchedCategoryKey.split(',') as ShoppingCategory[] : [],
        siteKey: retailer, collectionId, limit: batchLimit
      } });
      if (request.isCurrent()) {
        const fallbackForEmpty = Boolean(snapshotFallback) && !result.products.length;
        const { display, fromSnapshot } = resolveDisplay(result);
        if (flushTimer !== undefined) { clearTimeout(flushTimer); flushTimer = undefined; }
        pendingSnapshot = undefined;
        if (display !== lastPublished) { commit(display, fromSnapshot); }
        if (result.products.length || !fallbackForEmpty) {
          scopeCache.current.set(scopeKey, {
            products: result.products, refreshedAt: result.refreshedAt, stale: result.stale, sources: result.sources,
            failedCollectionIds: result.failedCollectionIds, historyUnavailable: result.historyUnavailable, cachedAt: Date.now()
          });
        }
        const sourceIds = result.sources?.map((source) => source.id) ?? [];
        if (defaultScope && sourceIds.length) {
          await recordDefaultExploreSources(sourceIds).catch(() => undefined);
          if (!request.isCurrent()) { return; }
        }
        if (defaultScope && result.products.length > 0) {
          await saveDiscoveryFeedSnapshot({
            products: result.products,
            parserVersion: DISCOVERY_PARSER_VERSION,
            refreshedAt: result.refreshedAt,
            stale: result.stale,
            failedCollectionIds: result.failedCollectionIds,
            sources: result.sources,
            historyUnavailable: result.historyUnavailable
          }).catch(() => undefined);
        }
      }
    } catch {
      if (request.isCurrent()) {
        const message = 'Could not refresh products. Your saved listings are still available.';
        setNotice({ message });
        request.fail(message);
      }
    } finally {
      if (flushTimer !== undefined) { clearTimeout(flushTimer); flushTimer = undefined; }
      pendingSnapshot = undefined;
      request.finish();
    }
  }, [preferences, category, retailer, collectionId, browseAll, batchLimit, searchQuery, watchedCategoryKey, begin, pendingIntent]);

  useEffect(() => { getDiscoveryPreferences().then(setPreferences).catch(() => cancel('feed')); }, [cancel]);

  async function runProductSearch(query: string, force = false, previous?: ProductSearchResult, options: { revalidate?: boolean } = {}) {
    const revalidate = options.revalidate === true;
    const request = begin('search', revalidate ? (force ? 'refresh' : 'initial') : previous ? 'more' : force ? 'refresh' : 'initial');
    cancel('feed');
    if (!searchQuery) { savedDiscoveryScroll.current = discoveryScroll.current; }
    if (query !== searchQuery) { setSearchResult(undefined); setSearchRetailer(undefined); setBrand(undefined); }
    setSearchInput(query);
    setSearchQuery(query); setNotice(undefined); setSearchError(undefined);
    if (!previous && !revalidate) {
      setSearchVisibleCount(12);
      scrollRef.current?.scrollTo({ y: 0, animated: false });
      atBottom.current = false;
      lastAutoLoadAt.current = 0;
      lastContentHeight.current = 0;
      searchAutoMoreCount.current = 0;
      searchAutoMoreStopped.current = false;
      pendingSearchMore.current = null;
      shortContent.current = false;
      setSearchAutoMoreBlocked(false);
      clearAutoRetry();
    }
    const update = (result: ProductSearchResult) => request.publish(() => setSearchResult(result));
    try {
      const result = await loadProductSearch(query, {
        force,
        previous,
        loadMore: Boolean(previous) && !revalidate,
        revalidate,
        isCancelled: () => !request.isCurrent(),
        onUpdate: update
      });
      update(result);
    } catch {
      if (request.isCurrent()) {
        const message = 'Search could not finish. Pull down to retry; saved matches remain available.';
        setNotice({ message }); request.fail(message);
      }
    } finally { request.finish(); }
  }
  runProductSearchRef.current = runProductSearch;

  useEffect(() => {
    if (!revisitToken) { return; }
    const state = revisitState.current;
    if (!state.active) { return; }
    if (state.searchQuery) {
      // Revalidate the first page while retaining the already-loaded pages,
      // visible row count and scroll position.
      runProductSearchRef.current(state.searchQuery, false, state.searchResult, { revalidate: true }).catch(() => undefined);
    } else if (state.preferences) {
      // The scope cache was cleared on tab/foreground return; re-read cached
      // sources so background-refreshed values replace a mounted stale feed.
      queue('feed', 'initial');
    }
  }, [revisitToken, queue]);

  function submitSearch(value = searchInput) {
    const normalized = normalizeSearchQuery(value);
    if (!buildSearchRequests(normalized).length) { setSearchError('Enter at least two letters or numbers.'); return; }
    runProductSearch(normalized).catch(() => undefined);
  }

  function clearProductSearch() {
    cancel('search');
    if (searchQuery) { queue('feed', 'initial'); }
    setSearchQuery(''); setSearchInput(''); setSearchError(undefined); setSearchResult(undefined); setSearchRetailer(undefined);
    restoreScroll.current = true;
    atBottom.current = false;
    lastAutoLoadAt.current = 0;
    lastContentHeight.current = 0;
    searchAutoMoreCount.current = 0;
    searchAutoMoreStopped.current = false;
    pendingSearchMore.current = null;
    feedAutoMoreCount.current = 0;
    feedAutoMoreStopped.current = false;
    pendingFeedMore.current = null;
    shortContent.current = false;
    setSearchAutoMoreBlocked(false);
    setFeedAutoMoreBlocked(false);
    clearAutoRetry();
  }

  useEffect(() => {
    if (!preferences || !trackersReady || searchQuery) { return; }
    const request = begin('feed', pendingIntent('feed'));
    load(false, request);
    return request.cancel;
  }, [load, preferences, trackersReady, searchQuery, begin, pendingIntent, feedRequest.revision]);

  async function refresh() {
    if (searchQuery) {
      searchAutoMoreCount.current = 0;
      searchAutoMoreStopped.current = false;
      pendingSearchMore.current = null;
      shortContent.current = false;
      setSearchAutoMoreBlocked(false);
      clearAutoRetry();
      await runProductSearch(searchQuery, true, searchResult, { revalidate: true });
    }
    else {
      atBottom.current = false;
      lastAutoLoadAt.current = 0;
      lastContentHeight.current = 0;
      feedAutoMoreCount.current = 0;
      feedAutoMoreStopped.current = false;
      pendingFeedMore.current = null;
      shortContent.current = false;
      setFeedAutoMoreBlocked(false);
      clearAutoRetry();
      await load(true);
    }
  }

  const dismissedIds = useMemo(() => {
    const dismissed = new Set(preferences?.dismissedProductIds ?? []);
    for (const product of discoveryProducts) {
      if (dismissed.has(product.id)) { dismissed.add(discoveryFeedbackId(product)); }
    }
    return dismissed;
  }, [preferences?.dismissedProductIds, discoveryProducts]);
  const maximumPriceMinor = parseTargetPriceInput(maximumPrice);

  const feedProducts = useMemo(() => {
    const scopedToWatchlist = !category && !browseAll && !retailer && !collectionId && watchedCategories.length > 0;
    const visibleProducts = discoveryProducts.filter((product) => {
      if (isDiscoveryProductDismissed(product, dismissedIds)) { return false; }
      if (!scopedToWatchlist) { return true; }
      return (product.categories ?? [product.category]).some((item) => watchedCategories.includes(item as ShoppingCategory));
    });
    return filterDiscoveryProducts(visibleProducts, { category, brand, siteKey: retailer, collectionId, maximumPriceMinor });
  }, [discoveryProducts, dismissedIds, category, brand, retailer, collectionId, maximumPriceMinor, browseAll, watchedCategories]);

  const feedGroups = useMemo(() => groupDiscoveryProducts(feedProducts, { trackedProducts }), [feedProducts, trackedProducts]);
  const discoveryGroups = useMemo(() => {
    // Explore should not be a copy of the watchlist: filter tracked-only
    // groups before ranking so they do not consume diversity slots.
    const trackedFiltered = filterTrackedFeedGroups(feedGroups);
    const ranked = rankDiscoveryGroups(trackedFiltered, tasteProfile);
    const unfiltered = !category && !brand && !retailer && !collectionId && !maximumPrice;
    return unfiltered && !personalized ? rotateDiscoveryProducts(ranked, sessionOffset ?? 0) : ranked;
  }, [feedGroups, tasteProfile, category, brand, retailer, collectionId, maximumPrice, personalized, sessionOffset]);

  const searchProducts = useMemo(
    () => (searchResult?.products ?? []).filter((product) => !isDiscoveryProductDismissed(product, dismissedIds)),
    [searchResult, dismissedIds]
  );
  const searchGroupsAll = useMemo(() => groupDiscoveryProducts(searchProducts, { trackedProducts }), [searchProducts, trackedProducts]);
  const rankedSearchGroups = useMemo(() => rankSearchGroups(searchGroupsAll, searchQuery), [searchGroupsAll, searchQuery]);
  const searchGroups = useMemo(() => rankedSearchGroups
    .filter((group) => !searchRetailer || group.offers.some((offer) => offer.product.siteKey === searchRetailer))
    .filter((group) => !brand || group.brand.toLocaleLowerCase() === brand.toLocaleLowerCase())
    .filter((group) => {
      if (maximumPriceMinor === undefined) { return true; }
      const price = group.bestOffer?.product.priceMinor ?? group.offers[0]?.product.priceMinor;
      return price !== undefined && price <= maximumPriceMinor;
    }), [rankedSearchGroups, searchRetailer, brand, maximumPriceMinor]);

  const displayGroups = searchQuery ? searchGroups : discoveryGroups;
  const visibleCount = searchQuery ? searchVisibleCount : discoveryVisibleCount;
  const visibleGroups = useMemo(() => displayGroups.slice(0, visibleCount), [displayGroups, visibleCount]);
  const resultStoreCount = useMemo(() => new Set(displayGroups.flatMap((group) => group.offers.map((offer) => offer.product.siteKey))).size, [displayGroups]);
  const compareGroup = useMemo(() => displayGroups.find((group) => group.id === compareGroupId), [displayGroups, compareGroupId]);
  const compareOffers = useMemo(() => compareGroup?.offers.map((offer) => offer.product) ?? [], [compareGroup]);
  const { changes: seenChanges, histories: seenHistories } = useDiscoverySeen({ active: visible, groups: visibleGroups, compareOffers });
  const seenSourceSnapshot = useMemo(() => {
    const displayed = new Map<string, DiscoveryProduct>();
    for (const group of visibleGroups) {
      for (const offer of group.offers) { displayed.set(discoveryListingKey(offer.product), offer.product); }
    }
    for (const product of compareOffers) { displayed.set(discoveryListingKey(product), product); }
    const products = [...displayed.values()];
    const collectionIds = [...new Set(products.flatMap((product) => product.collectionIds ?? []))].sort();
    const searchSources: { query: string; sourceId: string }[] = [];
    if (searchQuery && searchResult) {
      const displayedKeys = new Set(displayed.keys());
      for (const source of searchResult.sources) {
        if (source.request?.id && source.products.some((product) => displayedKeys.has(discoveryListingKey(product)))) {
          searchSources.push({ query: searchQuery, sourceId: source.request.id });
        }
      }
      searchSources.sort((left, right) => `${left.query.toLowerCase()}\0${left.sourceId}`.localeCompare(`${right.query.toLowerCase()}\0${right.sourceId}`));
    }
    return { collectionIds, searchSources };
  }, [visibleGroups, compareOffers, searchQuery, searchResult]);
  const seenSourceKey = `${seenSourceSnapshot.collectionIds.join(',')}|${seenSourceSnapshot.searchSources.map((source) => `${source.query.toLowerCase()}:${source.sourceId}`).join(',')}`;
  useEffect(() => {
    if (!visible || (!seenSourceSnapshot.collectionIds.length && !seenSourceSnapshot.searchSources.length)) { return; }
    // Only sources that contributed offers to actually displayed rows or the
    // open compare sheet are recorded. Snapshot rows have their collectionIds
    // stripped, so they contribute no collection priority until live data
    // replaces them; we do not guess a source for them.
    if (recordedSeenSourceKey.current === seenSourceKey) { return; }
    recordedSeenSourceKey.current = seenSourceKey;
    recordSeenExploreSources(seenSourceSnapshot).catch(() => undefined);
  }, [visible, seenSourceSnapshot, seenSourceKey]);
  const changeForGroup = (group: DiscoveryProductGroup) => {
    const product = discoveryGroupDisplayProduct(group);
    return product ? seenChanges[discoveryListingKey(product)] : undefined;
  };
  const activeFilterCount = [category, brand, searchQuery ? searchRetailer : retailer, maximumPrice.trim()].filter(Boolean).length;
  const activeFilterSummary = searchQuery
    ? [searchRetailer && getSiteByKey(searchRetailer).shortName, brand, maximumPrice && `Under AED ${maximumPrice}`].filter(Boolean).join(' · ')
    : [category && DISCOVERY_CATEGORY_LABELS[category], brand, retailer && getSiteByKey(retailer).shortName, maximumPrice && `Under AED ${maximumPrice}`].filter(Boolean).join(' · ');
  const filterStores = useMemo<{ siteKey: SiteKey; count: number }[]>(() => {
    const counts = new Map<SiteKey, number>();
    for (const group of displayGroups) {
      for (const siteKey of new Set(group.offers.map((offer) => offer.product.siteKey))) {
        counts.set(siteKey, (counts.get(siteKey) ?? 0) + 1);
      }
    }
    return [...counts].map(([siteKey, count]) => ({ siteKey, count })).sort((left, right) => right.count - left.count);
  }, [displayGroups]);
  const filterBrands = useMemo(() => uniqueDiscoveryBrands(displayGroups.map((group) => group.brand).filter((value): value is string => Boolean(value))).slice(0, 24), [displayGroups]);
  const filterDepartments = useMemo(() => [...new Set([...(category ? [category] : []), ...watchedCategories, ...SEARCH_DEPARTMENTS])], [category, watchedCategories]);
  const filterSelection: SearchFilters = { category, siteKey: searchQuery ? searchRetailer : retailer, brand, maximumPrice };
  const selectedCollection = DISCOVERY_SOURCE_MAPS.find((source) => source.id === collectionId);
  const hasMoreListings = useMemo(() => !searchQuery && !collectionId && selectDiscoveryCollections({
    categories: category ? [category] : browseAll || retailer ? [] : watchedCategories,
    siteKey: retailer,
    offset: batchLimit,
    limit: 1
  }).length > 0, [searchQuery, collectionId, category, browseAll, retailer, watchedCategories, batchLimit]);
  const variantChoices = discoveryVariantChoices(pendingProduct?.parsed.variants ?? []);
  const allowOutOfStock = canTrackOutOfStockVariants(pendingProduct?.parsed.siteKey);
  const selectedChoice = resolveSelectedVariant(variantChoices, variantAttributes, allowOutOfStock);
  const selectedVariant = pendingProduct?.parsed.variants?.find((variant) => variant.id === selectedChoice?.id);
  const feedTitle = category ? DISCOVERY_CATEGORY_LABELS[category] : selectedCollection ? `${getSiteByKey(selectedCollection.siteKey).shortName} · ${selectedCollection.label}` : browseAll ? 'All products' : 'For you';
  const feedLoading = loading || (catalogBusy && !displayGroups.length);
  const searchIsStarting = Boolean(searchQuery) && searchBusy && displayGroups.length === 0;
  const feedCopy = feedLoading
    ? 'Loading products for this selection…'
    : category || browseAll || retailer || collectionId
      ? `${displayGroups.length} ${displayGroups.length === 1 ? 'product' : 'products'} · ${resultStoreCount} ${resultStoreCount === 1 ? 'store' : 'stores'}`
      : personalized
        ? `Based on your watchlist${profileSummary.length ? ` · ${profileSummary.join(', ')}` : ''}`
        : hasTrackers ? 'Based on your watchlist' : 'Track a product to personalise this feed';
  const feedOfflineWithoutCache = !searchQuery && !loading && !catalogBusy && !displayGroups.length && !activeFilterSummary &&
    !catalogState.refreshedAt && Boolean(catalog?.failedCollectionIds?.length);
  const searchOfflineWithoutCache = Boolean(searchQuery) && !searchBusy && Boolean(searchResult?.sources?.length) &&
    searchResult!.products.length === 0 && searchResult!.sources.every((source) => source.status === 'unavailable');
  const showFeedLoadMore = feedAutoMoreBlocked && !searchQuery && !catalogBusy && !feedOfflineWithoutCache &&
    hasMoreListings && !brand && !maximumPrice.trim();
  const showSearchLoadMore = Boolean(searchQuery) && !searchBusy && searchAutoMoreBlocked &&
    (searchVisibleCount < displayGroups.length || Boolean(searchResult?.sources.some((source) => source.nextUrl)));

  displayGroupsLength.current = displayGroups.length;

  /**
   * The Explore feed and search results continue near the bottom. Already-fetched
   * groups are revealed first, even while a request is still running. Short
   * lists may request a bounded number of automatic batches; explicit bottom
   * reaches, the Load more control and pull-to-refresh remain user-driven
   * continuation.
   */
  function maybeLoadMore(automatic = false, force = false) {
    if (!visible) { return; }
    const now = Date.now();
    if (!force && now - lastAutoLoadAt.current < 700) {
      // A fast (for example fully cached) short-list batch can finish before
      // the scroll cooldown. Schedule one retry so the bounded automatic chain
      // does not stall merely because the content-size event arrived early.
      if (automatic && shortContent.current && autoRetryTimer.current === undefined) {
        autoRetryTimer.current = setTimeout(() => {
          autoRetryTimer.current = undefined;
          if (shortContent.current) { maybeLoadMoreRef.current(true); }
        }, Math.max(50, 710 - (now - lastAutoLoadAt.current)));
      }
      return;
    }
    if (force) { clearAutoRetry(); }
    if (searchQuery) {
      if (searchVisibleCount < displayGroups.length) {
        lastAutoLoadAt.current = now;
        atBottom.current = false;
        setSearchVisibleCount((count) => count + 12);
        return;
      }
      if (isBusy('search')) { return; }
      if (!searchResult?.sources.some((source) => source.nextUrl)) { return; }
      if (automatic && (searchAutoMoreStopped.current || searchAutoMoreCount.current >= DISCOVERY_AUTO_MORE_BATCHES)) {
        setSearchAutoMoreBlocked(true);
        return;
      }
      lastAutoLoadAt.current = now;
      atBottom.current = false;
      if (automatic) {
        searchAutoMoreCount.current += 1;
        if (searchAutoMoreCount.current >= DISCOVERY_AUTO_MORE_BATCHES) { setSearchAutoMoreBlocked(true); }
      }
      pendingSearchMore.current = { baselineGroups: displayGroups.length };
      runProductSearch(searchQuery, false, searchResult).catch(() => undefined);
      return;
    }
    if (discoveryVisibleCount < displayGroups.length) {
      lastAutoLoadAt.current = now;
      atBottom.current = false;
      setDiscoveryVisibleCount((count) => count + 12);
      return;
    }
    if (isBusy('feed')) { return; }
    // Brand and maximum-price filters are applied locally after fetching, so
    // fetching more retailer batches would not necessarily add matches. The
    // other filters (department, store, collection) are part of the fetch scope
    // itself, so continuing to fetch more of that scope is correct.
    if (brand || maximumPrice.trim()) { return; }
    if (!hasMoreListings) { return; }
    if (automatic && (feedAutoMoreStopped.current || feedAutoMoreCount.current >= DISCOVERY_AUTO_MORE_BATCHES)) {
      setFeedAutoMoreBlocked(true);
      return;
    }
    lastAutoLoadAt.current = now;
    atBottom.current = false;
    if (automatic) {
      feedAutoMoreCount.current += 1;
      if (feedAutoMoreCount.current >= DISCOVERY_AUTO_MORE_BATCHES) { setFeedAutoMoreBlocked(true); }
    }
    pendingFeedMore.current = { baselineGroups: displayGroups.length };
    queue('feed', 'more');
    setBatchLimit((current) => current + 24);
  }
  maybeLoadMoreRef.current = maybeLoadMore;

  // Stop automatic continuation once a requested batch adds no new visible
  // groups; the explicit Load more control can still ask for another batch.
  useEffect(() => {
    if (wasCatalogBusy.current && !catalogBusy) {
      const pending = pendingFeedMore.current;
      pendingFeedMore.current = null;
      if (pending && displayGroupsLength.current <= pending.baselineGroups) {
        feedAutoMoreStopped.current = true;
        setFeedAutoMoreBlocked(true);
      }
    }
    wasCatalogBusy.current = catalogBusy;
  }, [catalogBusy]);
  useEffect(() => {
    if (wasSearchBusy.current && !searchBusy) {
      const pending = pendingSearchMore.current;
      pendingSearchMore.current = null;
      if (pending && displayGroupsLength.current <= pending.baselineGroups) {
        searchAutoMoreStopped.current = true;
        setSearchAutoMoreBlocked(true);
      }
    }
    wasSearchBusy.current = searchBusy;
  }, [searchBusy]);

  useEffect(() => {
    if (!searchBusy && searchQuery && atBottom.current) { maybeLoadMoreRef.current(true); }
  }, [searchBusy, searchQuery, visible]);
  useEffect(() => {
    if (!catalogBusy && !searchQuery && atBottom.current) { maybeLoadMoreRef.current(true); }
  }, [catalogBusy, searchQuery, visible]);
  useEffect(() => () => {
    if (autoRetryTimer.current !== undefined) { clearTimeout(autoRetryTimer.current); }
  }, []);

  useEffect(() => { setDiscoveryVisibleCount(12); }, [category, brand, retailer, maximumPrice, browseAll, watchedCategoryKey]);
  useEffect(() => { setSearchVisibleCount(12); }, [searchRetailer, brand, maximumPrice]);
  useEffect(() => {
    setBatchState((current) => current.scope === scopeBase && current.limit === 24 ? current : { scope: scopeBase, limit: 24 });
    atBottom.current = false;
    lastAutoLoadAt.current = 0;
    lastContentHeight.current = 0;
    shortContent.current = false;
    feedAutoMoreCount.current = 0;
    feedAutoMoreStopped.current = false;
    pendingFeedMore.current = null;
    setFeedAutoMoreBlocked(false);
    clearAutoRetry();
  }, [scopeBase]);

  function resetBrowse() { setCategory(undefined); setBrand(undefined); setRetailer(undefined); setCollectionId(undefined); setMaximumPrice(''); }

  /** Re-tapping a department should be instant when its scope is already cached. */
  function scopeIsCached(nextCategory?: DiscoveryCategory, nextRetailer?: SiteKey, nextCollectionId?: string, nextBrowseAll = false, limit = 24): boolean {
    const key = `${nextCategory ?? 'watch'}|${nextRetailer ?? ''}|${nextCollectionId ?? ''}|${nextBrowseAll ? 'all' : ''}|${limit}|${watchedCategoryKey}`;
    const cached = scopeCache.current.get(key);
    return Boolean(cached && Date.now() - cached.cachedAt < DISCOVERY_SCOPE_TTL_MS);
  }

  function selectDepartment(selected: DiscoveryCategory) {
    const deselect = selected === category && !retailer && !collectionId;
    const nextCategory = deselect ? undefined : selected;
    if (!scopeIsCached(nextCategory)) { queue('feed', 'initial'); }
    resetBrowse();
    if (!deselect) { setCategory(selected); }
    setBrowseAll(false);
  }
  function clearFilters() {
    setCategory(undefined); setBrand(undefined); setRetailer(undefined); setSearchRetailer(undefined); setCollectionId(undefined); setMaximumPrice('');
    if (!searchQuery && !scopeIsCached(undefined)) { queue('feed', 'initial'); }
  }
  function applyFilters(next: SearchFilters) {
    const scopeChanged = next.category !== category || next.siteKey !== (searchQuery ? searchRetailer : retailer);
    setCategory(next.category);
    setBrand(next.brand);
    setMaximumPrice(next.maximumPrice);
    if (searchQuery) { setSearchRetailer(next.siteKey); }
    else {
      if (next.siteKey !== retailer) { setCollectionId(undefined); }
      setRetailer(next.siteKey);
      if (scopeChanged && !scopeIsCached(next.category, next.siteKey)) { queue('feed', 'initial'); }
    }
  }
  async function handleDismissGroup(group: DiscoveryProductGroup) {
    setCompareGroupId(undefined);
    for (const offer of group.offers) { await dismissDiscoveryProduct(offer.product.id, offer.product); }
    setPreferences(await getDiscoveryPreferences());
  }

  async function handleTrack(product: DiscoveryProduct) {
    if (trackingBusy.current) { return; }
    const known = trackedProducts.find((tracked) => cleanUrl(tracked.canonicalUrl || tracked.url) === cleanUrl(product.url));
    if (known) {
      navigate({ name: 'detail', id: known.id });
      return;
    }

    trackingBusy.current = true;
    setTrackingProductId(product.id);
    try {
      const result = await fetchAndParseProduct(product.url).catch(() => ({
        ok: false as const,
        code: 'network_error' as const,
        message: 'Qeemat could not reach this product right now. Try again in a moment.'
      }));
      if (!result.ok) {
        setNotice({ message: result.message });
        return;
      }

      const verified = verifyDiscoveryTrackingBasis(product, result.product);
      if (!verified) {
        setNotice({ message: 'Could not verify this product’s pack size or pricing unit. Please try again when the retailer shows these details.' });
        return;
      }
      if (verified.variants?.length) {
        setVariantAttributes({});
        setVariantError(undefined);
        setPendingProduct({ listing: product, parsed: verified });
        return;
      }

      const outcome = await saveTracking({
        parsed: verified,
        sourceUrl: product.url,
        brand: product.brand === 'Other brands' ? undefined : product.brand,
        category: Object.prototype.hasOwnProperty.call(SHOPPING_CATEGORY_LABELS, product.category) ? product.category as ShoppingCategory : undefined,
        checkPreference: availableCheckPreferences(result.product.siteKey)[0] ?? 'daily',
        alertMode: 'price_drop',
        restockAlertEnabled: true
      });
      if (outcome.kind === 'error') { setNotice({ message: outcome.message }); return; }
      if (outcome.kind === 'existing') { navigate({ name: 'detail', id: outcome.product.id }); return; }
      setNotice({ message: `Tracking ${result.product.title}`, trackedId: outcome.id });
      listTrackedProducts().then(applyTrackedProducts).catch(() => undefined);
      markDiscoveryProductsSeen([product.id]).catch(() => undefined);
    } catch { setNotice({ message: 'Could not save this product. Please try again.' }); }
    finally { trackingBusy.current = false; setTrackingProductId(undefined); }
  }

  async function handleTrackOffer(group: DiscoveryProductGroup, offer?: DiscoveryOffer) {
    setCompareGroupId(undefined);
    await handleTrack((offer ?? group.bestOffer ?? group.offers[0]).product);
  }

  async function handleViewAtRetailer(product: DiscoveryProduct) {
    try {
      await Linking.openURL(product.url);
    } catch {
      Alert.alert('Could not open retailer', 'Please try again in a moment.');
    }
  }

  function openBrandListing(selectedBrand: string) {
    setCompareGroupId(undefined);
    if (searchQuery) { runProductSearch(selectedBrand); return; }
    setBrand(selectedBrand);
    setCategory(undefined);
    setBrowseAll(true);
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  }

  async function saveVariant() {
    if (!pendingProduct || !selectedVariant || savingVariant) { return; }
    setVariantError(undefined);
    const outcome = await saveTracking({
      parsed: pendingProduct.parsed, sourceUrl: pendingProduct.listing.url,
      variant: { ...toVariantSelection(selectedVariant), label: selectedChoice?.attributes.map((attribute) => attribute.value).join(' · ') ?? selectedVariant.label },
      brand: pendingProduct.listing.brand === 'Other brands' ? undefined : pendingProduct.listing.brand,
      category: Object.prototype.hasOwnProperty.call(SHOPPING_CATEGORY_LABELS, pendingProduct.listing.category) ? pendingProduct.listing.category as ShoppingCategory : undefined,
      checkPreference: availableCheckPreferences(pendingProduct.parsed.siteKey)[0] ?? 'daily',
      alertMode: 'price_drop', restockAlertEnabled: true
    }, (phase) => setVariantSaveState({ phase }));
    setVariantSaveState({ phase: 'settled', result: outcome });
    if (outcome.kind === 'error') { setVariantError(outcome.message); return; }
    const id = outcome.kind === 'existing' ? outcome.product.id : outcome.id;
    setPendingProduct(undefined);
    setNotice({ message: outcome.kind === 'existing' ? 'You are already tracking this option.' : 'Tracking ' + (selectedChoice?.attributes.map((attribute) => attribute.value).join(' · ') ?? selectedVariant.label), trackedId: id });
    // Saving has succeeded; a feedback/read failure must not invite another save.
    listTrackedProducts().then(applyTrackedProducts).catch(() => undefined);
    markDiscoveryProductsSeen([pendingProduct.listing.id]).catch(() => undefined);
  }

  return (
    <View style={styles.flex}>
      <ScrollView
        testID="explore-scroll"
        ref={scrollRef}
        contentContainerStyle={styles.searchScrollContent}
        showsVerticalScrollIndicator={false}
        onLayout={(event) => { viewportHeight.current = event.nativeEvent.layout.height; }}
        onScroll={(event) => {
          const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
          if (!searchQuery) { discoveryScroll.current = contentOffset.y; }
          const distanceFromBottom = contentSize.height - (contentOffset.y + layoutMeasurement.height);
          atBottom.current = distanceFromBottom < 420;
          if (atBottom.current) { maybeLoadMoreRef.current(); }
        }}
        scrollEventThrottle={100}
        onContentSizeChange={(_width, height) => {
          if (!searchQuery && restoreScroll.current) {
            restoreScroll.current = false;
            scrollRef.current?.scrollTo({ y: savedDiscoveryScroll.current, animated: false });
          }
          if (height > lastContentHeight.current) { atBottom.current = false; }
          lastContentHeight.current = height;
          shortContent.current = height < viewportHeight.current + 360;
          // Short result lists may reveal fetched rows or request a bounded
          // automatic batch; content size alone never chains endless loads, and
          // a bounded explicit Load more control is shown once auto is blocked.
          if (shortContent.current) { maybeLoadMoreRef.current(true); }
        }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} />}
      >
        <View style={styles.watchlistBanner}>
          <View testID="screen-brand-row" style={styles.watchlistBrandRow}>
            <View testID="screen-brand-lockup" style={styles.watchlistBrandLockup}>
              <Image source={require('./assets/app-icon/qeemat-q-tag.png')} style={styles.watchlistBrandIcon} />
              <AppText weight="bold" style={styles.watchlistBrand}>Qeemat</AppText>
            </View>
            <View style={styles.watchlistHeaderActions}>
              <Pressable accessibilityRole="button" accessibilityLabel="Browse departments, stores and coverage" focusable={false} android_ripple={{ color: 'transparent' }} onPress={() => setShowSources(true)} style={styles.watchlistSearchButton}>
                <BookOpen size={22} color={colors.surface} />
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Refresh discovery products" focusable={false} android_ripple={{ color: 'transparent' }} accessibilityState={{ disabled: catalogBusy || refreshing }} disabled={catalogBusy || refreshing} onPress={refresh} style={styles.watchlistSearchButton}>
                {catalogBusy || refreshing ? <ActivityIndicator size="small" color={colors.surface} /> : <RefreshCcw size={21} color={colors.surface} />}
              </Pressable>
            </View>
          </View>
          <View style={styles.titleRow}>
            <View style={styles.flex}>
              <AppText weight="bold" accessibilityRole="header" style={styles.watchlistBannerTitle}>Explore</AppText>
              <AppText style={styles.searchBannerSubtitle}>Compare prices across {SEARCH_STORE_COUNT} stores</AppText>
            </View>
            <View style={styles.watchlistBannerCount}>
              {searchIsStarting || (!searchQuery && feedLoading)
                ? <ActivityIndicator size="small" color={colors.surface} />
                : <Search size={14} color={colors.surface} />}
              <AppText weight="semibold" style={styles.watchlistBannerCountText}>
                {searchIsStarting
                  ? 'Searching…'
                  : !searchQuery && feedLoading
                    ? 'Loading…'
                    : `${displayGroups.length} ${displayGroups.length === 1 ? 'product' : 'products'}`}
              </AppText>
            </View>
          </View>
          <View style={styles.watchlistBannerSearch}>
            <Search size={18} color={colors.textMuted} />
            <AppTextInput
              bare
              value={searchInput}
              onChangeText={(value) => { setSearchInput(value); if (searchError) { setSearchError(undefined); } }}
              onSubmitEditing={(event) => submitSearch(event?.nativeEvent?.text ?? searchInput)}
              returnKeyType="search"
              maxLength={120}
              autoCorrect={false}
              placeholder={`Search products across ${SEARCH_STORE_COUNT} stores`}
              accessibilityLabel="Search products across stores"
              inputStyle={styles.watchlistSearchInput}
            />
            {searchInput ? <Pressable accessibilityRole="button" accessibilityLabel="Clear product search" hitSlop={8} onPress={clearProductSearch}><X size={18} color={colors.textMuted} /></Pressable> : null}
            <Pressable accessibilityRole="button" accessibilityLabel={activeFilterCount > 0 ? `Filter products, ${activeFilterCount} active` : 'Filter products'} onPress={() => setShowFilters(true)} style={styles.searchFilterButton}>
              <SlidersHorizontal size={18} color={colors.primary} />
              {activeFilterCount > 0 ? <View style={styles.searchFilterCount}><AppText weight="bold" style={styles.searchFilterCountText}>{activeFilterCount}</AppText></View> : null}
            </Pressable>
          </View>
          {searchError ? <AppText style={styles.searchBannerError}>{searchError}</AppText> : null}
        </View>

        <View style={styles.searchBody}>
          {!searchQuery ? (
            <DiscoveryDepartments
              selected={category}
              forYou={!category}
              preferredCategories={watchedCategories}
              onSelect={selectDepartment}
              onForYou={() => { resetBrowse(); setBrowseAll(false); }}
              onBrowse={() => setShowSources(true)}
            />
          ) : (
            <>
              {searchBusy && visible ? <SearchProgress result={searchResult} storeCount={SEARCH_STORE_COUNT} busy={searchBusy} /> : null}
              <DiscoverySearch query={searchQuery} result={searchResult} groups={rankedSearchGroups} busy={searchBusy} retailer={searchRetailer} onRetailer={setSearchRetailer} />
            </>
          )}

          {notice ? <View accessibilityLiveRegion="polite" style={styles.discoveryNotice}><AppText style={styles.flex}>{notice.message}</AppText>{notice.trackedId ? <Pressable accessibilityRole="button" onPress={() => navigate({ name: 'trackingSettings', id: notice.trackedId! })}><AppText style={styles.discoveryLink}>Set target price</AppText></Pressable> : null}<Pressable accessibilityRole="button" accessibilityLabel="Dismiss message" onPress={() => setNotice(undefined)}><X size={18} color={colors.textMuted} /></Pressable></View> : null}

          {activeFilterSummary ? (
            <View style={styles.activeControlsRow}>
              <AppText muted numberOfLines={1} style={styles.activeControlsSummary}>{activeFilterSummary}</AppText>
              <Pressable accessibilityRole="button" accessibilityLabel="Clear discovery filters" onPress={clearFilters}><AppText weight="semibold" style={styles.clearControlsText}>Clear</AppText></Pressable>
            </View>
          ) : null}

          {searchQuery ? (
            <View style={styles.discoverySection}>
              <View style={styles.titleRow}>
                <AppText weight="bold" accessibilityRole="header" style={styles.discoverySectionTitle}>Results for “{searchQuery}”</AppText>
              </View>
              {searchBusy && !displayGroups.length ? (
                <AppText muted accessibilityLiveRegion="polite">Checking {SEARCH_STORE_COUNT} stores. Matches appear here as each store responds.</AppText>
              ) : (
                <AppText muted>
                  {displayGroups.length} {displayGroups.length === 1 ? 'product' : 'products'} · {resultStoreCount} {resultStoreCount === 1 ? 'store' : 'stores'}
                  {searchBusy ? ' · still searching…' : ''}
                </AppText>
              )}
              {!visibleGroups.length && !searchBusy ? (
                searchOfflineWithoutCache ? (
                  <Surface padding="lg" style={styles.emptyCard}>
                    <View style={styles.emptyIcon}><CircleAlert size={24} color={colors.primary} /></View>
                    <AppText weight="bold" style={styles.emptyTitle}>Could not reach the stores</AppText>
                    <AppText muted style={styles.emptyCopy}>No saved matches for this search. Check your internet connection and try again.</AppText>
                    <PrimaryButton label="Try again" onPress={() => { runProductSearch(searchQuery, true).catch(() => undefined); }} style={styles.emptyButton} />
                  </Surface>
                ) : (
                  <AppText muted>No matching product names in the returned results. Try a brand, model, or fewer words; check Coverage for unavailable stores.</AppText>
                )
              ) : null}
              {!visibleGroups.length && searchBusy ? (
                <View style={styles.searchLoading}><ActivityIndicator color={colors.primary} /><AppText muted>Looking for matching products…</AppText></View>
              ) : null}
              {visibleGroups.length ? (
                <View testID="explore-results" style={styles.searchRowList}>
                  {visibleGroups.map((group) => <SearchProductRow key={`${group.id}:${group.offers[0]?.product.id ?? ''}`} group={group} change={changeForGroup(group)} onPress={() => setCompareGroupId(group.id)} onTrack={() => handleTrackOffer(group)} onOpenTracker={group.trackedProduct ? () => navigate({ name: 'detail', id: group.trackedProduct!.id }) : undefined} tracking={Boolean(trackingProductId && group.offers.some((offer) => offer.product.id === trackingProductId))} />)}
                </View>
              ) : null}
              {showSearchLoadMore ? (
                <PrimaryButton label="Load more results" variant="outline" onPress={() => { maybeLoadMore(false, true); }} style={styles.emptyButton} />
              ) : null}
              {searchResult?.sources.some((source) => source.status === 'unavailable') && !searchOfflineWithoutCache ? <AppText muted>Some stores could not be searched. Saved matches may be older; see Coverage for details. Pull down to retry.</AppText> : null}
            </View>
          ) : (
            <>
              <View style={styles.discoverySection}>
                <View style={styles.titleRow}>
                  <View style={styles.flex}>
                    <AppText weight="bold" accessibilityRole="header" style={styles.discoverySectionTitle}>{feedTitle}</AppText>
                    <AppText muted style={styles.searchSectionCopy}>{feedCopy}</AppText>
                  </View>
                  <Pressable accessibilityRole="button" accessibilityLabel={category || browseAll || retailer || collectionId ? 'Show watchlist picks' : 'Show all products'} onPress={() => {
                    if (category || browseAll || retailer || collectionId) {
                      if (!scopeIsCached(undefined)) { queue('feed', 'initial'); }
                      resetBrowse(); setBrowseAll(false);
                    } else {
                      if (!scopeIsCached(undefined, undefined, undefined, true)) { queue('feed', 'initial'); }
                      resetBrowse(); setBrowseAll(true);
                    }
                  }} style={styles.discoveryToolbarAction}>
                    <AppText weight="semibold" style={styles.discoveryLink}>{category || browseAll || retailer || collectionId ? 'Watchlist picks' : 'All products'}</AppText>
                  </Pressable>
                </View>
              </View>

              <View style={styles.discoverySection}>
                {loading || (catalogBusy && !displayGroups.length) ? (
                  <View style={styles.searchLoading}><ActivityIndicator color={colors.primary} /><AppText muted>Loading matching listings. Products appear as each store responds.</AppText></View>
                ) : null}

                {!loading && !catalogBusy && !displayGroups.length ? (
                  feedOfflineWithoutCache ? (
                    <Surface padding="lg" style={styles.emptyCard}>
                      <View style={styles.emptyIcon}><CircleAlert size={24} color={colors.primary} /></View>
                      <AppText weight="bold" style={styles.emptyTitle}>Could not reach the stores</AppText>
                      <AppText muted style={styles.emptyCopy}>No saved prices are available yet. Check your internet connection and try again.</AppText>
                      <PrimaryButton label="Try again" onPress={() => { refresh().catch(() => undefined); }} style={styles.emptyButton} />
                    </Surface>
                  ) : (
                    <Surface padding="lg" style={styles.emptyCard}>
                      <View style={styles.emptyIcon}><Compass size={24} color={colors.primary} /></View>
                      <AppText weight="bold" style={styles.emptyTitle}>{activeFilterSummary ? 'No products match these filters' : hasTrackers ? 'Nothing new to compare yet' : 'Find a better price'}</AppText>
                      <AppText muted style={styles.emptyCopy}>
                        {activeFilterSummary
                          ? 'Clear the department, store, brand or price filters to see more products.'
                          : hasTrackers
                            ? 'Items already on your watchlist stay hidden here unless another store is cheaper. Pull to refresh to look again.'
                            : 'Track a product to personalise this feed, or explore all departments to compare prices.'}
                      </AppText>
                      {activeFilterSummary ? <PrimaryButton label="Clear filters" variant="outline" onPress={clearFilters} style={styles.emptyButton} /> : null}
                      {!activeFilterSummary ? <PrimaryButton label="Browse departments" variant="outline" onPress={() => setShowSources(true)} style={styles.emptyButton} /> : null}
                    </Surface>
                  )
                ) : null}

                {visibleGroups.length ? (
                  <View testID="explore-results" style={styles.searchRowList}>
                    {visibleGroups.map((group) => <SearchProductRow key={`${group.id}:${group.offers[0]?.product.id ?? ''}`} group={group} change={changeForGroup(group)} onPress={() => setCompareGroupId(group.id)} onTrack={() => handleTrackOffer(group)} onOpenTracker={group.trackedProduct ? () => navigate({ name: 'detail', id: group.trackedProduct!.id }) : undefined} tracking={Boolean(trackingProductId && group.offers.some((offer) => offer.product.id === trackingProductId))} />)}
                  </View>
                ) : null}
                {showFeedLoadMore ? (
                  <PrimaryButton label="Load more products" variant="outline" onPress={() => { maybeLoadMore(false, true); }} style={styles.emptyButton} />
                ) : null}
              </View>
            </>
          )}

          {(searchBusy || (!searchQuery && catalogBusy && !loading)) && displayGroups.length ? (
            <View style={styles.searchLoading}>
              <ActivityIndicator size="small" color={colors.primary} />
              <AppText muted>{searchQuery ? 'Checking more stores…' : savedSnapshotShown ? 'Checking saved prices for updates…' : 'Loading more products…'}</AppText>
            </View>
          ) : null}

          {!searchQuery && catalogState.refreshedAt ? <AppText muted style={styles.discoveryFreshness}>{catalogState.stale ? 'Showing saved prices · last checked ' : 'Prices last checked '}{formatRelativeTime(catalogState.refreshedAt)}.</AppText> : null}
          {!searchQuery && catalog?.failedCollectionIds?.length ? <Pressable accessibilityRole="button" onPress={() => setShowSources(true)}><AppText muted style={styles.discoveryFreshness}>{catalog.failedCollectionIds.length} collections could not refresh.{displayGroups.length ? ' Showing saved prices where available.' : ''} View source status.</AppText></Pressable> : null}
          {(searchQuery ? searchResult?.historyUnavailable : catalog?.historyUnavailable) ? <AppText muted style={styles.discoveryFreshness}>Could not save listing price history. Refresh to retry.</AppText> : null}
        </View>
      </ScrollView>

      <DiscoveryBrowseSheet visible={showSources} sources={catalog?.sources} onClose={() => setShowSources(false)} onCategory={(selected) => { if (!scopeIsCached(selected)) { queue('feed', 'initial'); } resetBrowse(); setCategory(selected); setBrowseAll(false); setShowSources(false); }} onRetailer={(selected) => { if (!scopeIsCached(undefined, selected, undefined, true)) { queue('feed', 'initial'); } resetBrowse(); setRetailer(selected); setBrowseAll(true); setShowSources(false); }} onCollection={(source) => { if (!scopeIsCached(undefined, source.siteKey, source.id, true)) { queue('feed', 'initial'); } resetBrowse(); setCollectionId(source.id); setRetailer(source.siteKey); setBrowseAll(true); setShowSources(false); }} />
      <SearchFilterSheet
        visible={showFilters}
        filters={filterSelection}
        departments={searchQuery ? [] : filterDepartments}
        stores={filterStores}
        brands={filterBrands}
        resultCount={displayGroups.length}
        onChangeFilters={applyFilters}
        onClear={clearFilters}
        onClose={() => setShowFilters(false)}
      />
      <SearchCompareSheet
        visible={Boolean(compareGroup)}
        group={compareGroup}
        changes={seenChanges}
        histories={seenHistories}
        trackingOfferId={trackingProductId}
        onClose={() => setCompareGroupId(undefined)}
        onTrack={(offer) => { if (compareGroup) { handleTrackOffer(compareGroup, offer).catch(() => undefined); } }}
        onOpenOffer={(offer) => handleViewAtRetailer(offer.product)}
        onDismiss={() => { if (compareGroup) { handleDismissGroup(compareGroup).catch(() => undefined); } }}
        onMoreLikeThis={(selectedBrand) => openBrandListing(selectedBrand)}
        onOpenTracker={compareGroup?.trackedProduct ? () => { setCompareGroupId(undefined); navigate({ name: 'detail', id: compareGroup.trackedProduct!.id }); } : undefined}
      />
      <Modal visible={Boolean(pendingProduct)} transparent animationType="slide" onRequestClose={() => !savingVariant && setPendingProduct(undefined)}>
        <View style={styles.discoveryModalBackdrop}><SafeAreaView testID="option-sheet" edges={['bottom']} style={styles.discoveryOptionSheet}><Header title="Choose your option" onBack={() => !savingVariant && setPendingProduct(undefined)} /><ScrollView contentContainerStyle={styles.screenContent}>
          <AppText weight="bold" accessibilityRole="header" style={styles.discoverySectionTitle}>{pendingProduct?.parsed.title}</AppText>
          <VariantSelector variants={variantChoices} allowOutOfStock={allowOutOfStock} selectedAttributes={variantAttributes} onSelect={(name, value) => setVariantAttributes((current) => updateSelectedVariantAttributes(variantChoices, current, name, value, allowOutOfStock))} />
          <AppText muted>{selectedVariant ? `${selectedChoice?.attributes.map((attribute) => attribute.value).join(' · ')} · ${selectedVariant.availability === 'out_of_stock' ? 'Out of stock. We’ll notify you when it returns.' : formatPrice(selectedVariant.priceMinor, selectedVariant.currency ?? pendingProduct?.parsed.currency ?? 'AED', selectedVariant.priceBasis ?? pendingProduct?.parsed.priceBasis)}` : allowOutOfStock ? 'Choose an option to track its exact price and stock, including out-of-stock sizes.' : 'Choose an available option to track its exact price and stock.'}</AppText>
          {variantError ? <AppText accessibilityLiveRegion="polite">{variantError}</AppText> : null}
          <PrimaryButton label="Track this option" onPress={saveVariant} disabled={!selectedVariant} loading={savingVariant} />
        </ScrollView></SafeAreaView></View>
      </Modal>
    </View>
  );
}

function SettingsScreen({ refreshKey = 0 }: { refreshKey?: number }) {
  const [backgroundStatus, setBackgroundStatus] = useState<BackgroundStatus>();
  const [coverage, setCoverage] = useState<ReturnType<typeof watchedListCoverage>>();
  const [watchedBackgroundStatus, setWatchedBackgroundStatus] = useState<WatchedListBackgroundStatus>();
  const [notificationEnabled, setNotificationEnabled] = useState<boolean>();
  const [queueingCheck, setQueueingCheck] = useState(false);
  const [requestingNotifications, setRequestingNotifications] = useState(false);
  const [batteryExempt, setBatteryExempt] = useState<boolean>();
  const [requestingBattery, setRequestingBattery] = useState(false);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [showStores, setShowStores] = useState(false);
  const [backupBusy, setBackupBusy] = useState(false);

  const loadStatus = useCallback(async () => {
    const [status, notificationsAllowed, batteryOptExempt, listCoverage, watchedStatus] = await Promise.all([
      getBackgroundStatus(),
      ensureNotificationPermission(false),
      checkBatteryOptimizationExempt().catch(() => false),
      listWatchedLinks().then(links => watchedListCoverage(links)).catch(() => undefined),
      getWatchedListBackgroundStatus().catch(() => undefined),
    ]);

    setBackgroundStatus(status);
    setWatchedBackgroundStatus(watchedStatus);
    setCoverage(listCoverage);
    setNotificationEnabled(notificationsAllowed);
    setBatteryExempt(batteryOptExempt);
  }, []);

  useEffect(() => {
    loadStatus();
  }, [loadStatus, refreshKey]);

  const notificationLabel = notificationEnabled === undefined ? 'Checking' : notificationEnabled ? 'Allowed' : 'Blocked';

  async function queueBackgroundCheck() {
    setQueueingCheck(true);
    const queued = await runBackgroundCheckOnce().catch(() => false);
    setQueueingCheck(false);
    Alert.alert(
      queued ? 'Background check queued' : 'Background check unavailable',
      queued
        ? 'Android WorkManager will run a one-off check for products that are due through the background task. Reopen the product detail after a moment to see a new snapshot.'
        : 'This build could not reach the Android background scheduler.'
    );
    await loadStatus();
  }

  async function requestNotifications() {
    setRequestingNotifications(true);
    const granted = await ensureNotificationPermission(true).catch(() => false);
    setRequestingNotifications(false);
    setNotificationEnabled(granted);

    if (!granted) {
      Alert.alert(
        'Notifications still blocked',
        'Android is still blocking notifications for Qeemat. Open the app notification settings and allow them there.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Open settings', onPress: () => openNotificationSettings() }
        ]
      );
      return;
    }

    Alert.alert('Notifications enabled', 'Qeemat can now show local price alerts on this device.');
  }

  async function requestBatteryOptimize() {
    setRequestingBattery(true);

    // Try the standard API first
    const alreadyExempt = await requestBatteryOptimizationExemption().catch(() => false);
    if (alreadyExempt) {
      setRequestingBattery(false);
      setBatteryExempt(true);
      return;
    }

    // Then open the app system settings page as a reliable fallback
    const opened = await openAppSystemSettings().catch(() => false);
    setRequestingBattery(false);

    if (!opened) {
      Alert.alert('Could not open system settings');
      return;
    }

    Alert.alert(
      'App system settings opened',
      'Find "Battery" or "Battery optimization" in the app info screen and set Qeemat to "Unrestricted" / "Don\'t optimize".\n\nOn Samsung: Battery → Background usage limits → Never auto-disable.\nOn Xiaomi: Battery → App battery saver → No restrictions.\nOn other devices: Look for "Battery optimization" or "App power management".',
      [
        { text: 'Check status', onPress: async () => {
          const exempt = await checkBatteryOptimizationExempt().catch(() => false);
          setBatteryExempt(exempt);
          if (exempt) {
            Alert.alert('Qeemat is now exempt from battery optimization.');
          }
        }},
        { text: 'Done' }
      ]
    );
  }

  async function exportBackup() {
    setBackupBusy(true);
    try {
      const saved = await exportLocalBackup();
      if (saved) Alert.alert('Backup saved', 'Your Qeemat backup is ready to move to the other Qeemat app. Keep the file somewhere safe.');
    } catch (error) {
      Alert.alert('Could not export backup', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setBackupBusy(false);
    }
  }

  function confirmImportBackup() {
    Alert.alert(
      'Replace local Qeemat data?',
      'Import replaces the tracked products, price history, watched lists and discovery preferences in this app with the selected backup. Export this app first if you may need its current data.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Choose backup', style: 'destructive', onPress: async () => {
          setBackupBusy(true);
          try {
            const restored = await importLocalBackup();
            if (restored) {
              await loadStatus();
              Alert.alert('Backup restored', 'Your Qeemat data is ready. Some background checks may catch up after you reopen the app.');
            }
          } catch (error) {
            Alert.alert('Could not import backup', error instanceof Error ? error.message : 'Please try again.');
          } finally {
            setBackupBusy(false);
          }
        } }
      ]
    );
  }

  return (
    <ScrollView testID="settings-scroll" contentContainerStyle={styles.screenContent} showsVerticalScrollIndicator={false}>
      <AppText weight="bold" accessibilityRole="header" style={styles.heading}>
        Settings
      </AppText>
      <AppText muted style={styles.settingsIntro}>
        Manage notifications, battery, and background checks.
      </AppText>
      {Platform.OS === 'android' ? (
        <View style={styles.settingsCard}>
          <View style={styles.settingsStack}>
            <AppText weight="bold">Move data between Qeemat apps</AppText>
            <AppText muted style={styles.settingsBodyText}>
              Export a backup from one installation, then import it in the other. This works between the GitHub and Google Play apps. Backups include your tracked products, price history, watched lists and discovery preferences.
            </AppText>
            <PrimaryButton label="Export backup" variant="outline" onPress={exportBackup} loading={backupBusy} />
            <PrimaryButton label="Import backup" variant="outline" onPress={confirmImportBackup} loading={backupBusy} />
            <AppText muted style={styles.settingsBodyText}>
              Import replaces this app’s saved data. Android asks you where to save or which backup file to open.
            </AppText>
          </View>
        </View>
      ) : null}
      <View style={styles.settingsCard}>
        <View style={styles.settingsStack}>
          <View style={styles.settingsHeaderRow}>
            <AppText weight="bold">Notifications</AppText>
            <View style={[styles.settingsBadge, notificationEnabled ? styles.settingsBadgeSuccess : styles.settingsBadgeMuted]}>
              <AppText weight="semibold" style={[styles.settingsBadgeText, notificationEnabled && styles.settingsBadgeSuccessText]}>
                {notificationLabel}
              </AppText>
            </View>
          </View>
          <AppText muted style={styles.settingsBodyText}>
            Price alerts, watched-link new product alerts and app update notices need Android notification access. If Android still blocks them after the prompt, open the app notification settings directly.
          </AppText>
          <PrimaryButton
            label={notificationEnabled ? 'Open notification settings' : 'Enable notifications'}
            variant="outline"
            onPress={notificationEnabled ? openNotificationSettings : requestNotifications}
            loading={requestingNotifications}
          />
        </View>
      </View>
      <View style={styles.settingsCard}>
        <View style={styles.settingsStack}>
          <View style={styles.settingsHeaderRow}>
            <AppText weight="bold">Battery optimization</AppText>
            <View style={[styles.settingsBadge, batteryExempt ? styles.settingsBadgeSuccess : styles.settingsBadgeMuted]}>
              <AppText weight="semibold" style={[styles.settingsBadgeText, batteryExempt && styles.settingsBadgeSuccessText]}>
                {batteryExempt === undefined ? 'Checking' : batteryExempt ? 'Exempt' : 'Restricted'}
              </AppText>
            </View>
          </View>
          <AppText muted style={styles.settingsBodyText}>
            Android may block background checks when the app is closed. Exempt Qeemat from battery optimization so WorkManager can wake up the device for price checks.
          </AppText>
          <PrimaryButton
            label={batteryExempt === undefined ? 'Checking' : 'Open app system settings'}
            variant="outline"
            onPress={requestBatteryOptimize}
            loading={requestingBattery}
          />
        </View>
      </View>
      <View style={styles.settingsCard}>
        <View style={styles.settingsStack}>
          <View style={styles.settingsHeaderRow}>
            <View style={styles.flex}>
              <AppText weight="bold">Background checks</AppText>
              <AppText muted style={styles.settingsBodyText}>
                Qeemat checks due products about every 3 hours (8 runs a day). Daily trackers get priority and are normally checked once a day. Every 2 hours, Qeemat checks up to 6 watched lists, oldest first. Lists become due after 6 hours. Android may delay checks. Opening the app requests a catch-up.
              </AppText>
            </View>
            <View style={[styles.settingsBadge, styles.settingsBadgeSuccess]}>
              <AppText weight="semibold" style={[styles.settingsBadgeText, styles.settingsBadgeSuccessText]}>
                Automatic
              </AppText>
            </View>
          </View>
          {coverage && coverage.total > 0 ? (
            <AppText muted style={styles.settingsBodyText}>
              {`${coverage.successful}/${coverage.total} watched lists successfully checked in the last 24 hours · ${coverage.overdue} overdue`}
            </AppText>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: showDiagnostics }}
            onPress={() => setShowDiagnostics((value) => !value)}
            style={styles.disclosureRow}
          >
            <View style={styles.flex}>
              <AppText weight="semibold">Run diagnostics</AppText>
              <AppText muted style={styles.settingsBodyText}>
                Last completed: {backgroundStatus?.lastCompletedAt ? formatRelativeTime(backgroundStatus.lastCompletedAt) : 'never'}
              </AppText>
            </View>
            {showDiagnostics ? <ChevronUp size={16} color={colors.textMuted} /> : <ChevronDown size={16} color={colors.textMuted} />}
          </Pressable>
          {showDiagnostics ? (
            <>
              <View style={styles.settingsMetaCard}>
                <InfoRow label="Cadence" value="About every 3 hours" />
                <InfoRow label="Scheduled" value={formatStatusTime(backgroundStatus?.lastScheduledAt)} />
                <InfoRow label="Started" value={formatStatusTime(backgroundStatus?.lastStartedAt)} />
                <InfoRow label="Completed" value={formatStatusTime(backgroundStatus?.lastCompletedAt)} />
                <InfoRow
                  label="Source"
                  value={backgroundStatus?.lastSource ? formatRunSource(backgroundStatus.lastSource, backgroundStatus.lastForceRun) : 'No background run yet'}
                />
                <InfoRow label="Watched lists" value="Every 2 hours · up to 6 due lists" />
                <InfoRow label="List refresh" value={watchedBackgroundStatus?.lastCompletedAt ? formatStatusTime(watchedBackgroundStatus.lastCompletedAt) : 'Never'} />
                <InfoRow
                  label="Last list result"
                  value={watchedBackgroundStatus?.lastCompletedAt
                    ? `${watchedBackgroundStatus.lastCheckedCount ?? 0} checked · ${watchedBackgroundStatus.lastNewProductCount ?? 0} new · ${watchedBackgroundStatus.lastFailureCount ?? 0} failed`
                    : 'No list refresh yet'}
                />
                {backgroundStatus?.lastRunError ? <AppText style={styles.errorText}>Last run error: {backgroundStatus.lastRunError}</AppText> : null}
                {watchedBackgroundStatus?.lastError ? <AppText style={styles.errorText}>Last list run error: {watchedBackgroundStatus.lastError}</AppText> : null}
              </View>
              <AppText muted style={styles.settingsHint}>
                Best-effort — enable battery exemption above for reliability.
              </AppText>
              <PrimaryButton label="Queue background check once" variant="outline" onPress={queueBackgroundCheck} loading={queueingCheck} />
            </>
          ) : null}
        </View>
      </View>
      <View style={styles.settingsCard}>
        <View style={styles.settingsStack}>
          <View style={styles.settingsHeaderRow}>
            <AppText weight="bold">Supported stores</AppText>
            <View style={styles.settingsBadge}>
              <AppText weight="semibold" style={styles.settingsBadgeText}>
                {SUPPORTED_SITES.filter(s => s.status === 'supported').length} live
              </AppText>
            </View>
          </View>
          <AppText muted style={styles.settingsBodyText}>
            Track product links from these stores, including selected Amazon regions.
          </AppText>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: showStores }}
            onPress={() => setShowStores((value) => !value)}
            style={styles.disclosureRow}
          >
            <AppText weight="semibold" style={styles.flex}>
              {showStores ? 'Hide stores' : 'View supported stores'}
            </AppText>
            {showStores ? <ChevronUp size={16} color={colors.textMuted} /> : <ChevronDown size={16} color={colors.textMuted} />}
          </Pressable>
          {showStores ? (
            <View style={styles.settingsChipWrap}>
              {SUPPORTED_SITES.filter(s => s.status === 'supported').map((site) => (
                <View key={site.key} style={styles.settingsChip}>
                  <SiteIcon siteKey={site.key} size={14} />
                  <AppText weight="medium" style={styles.settingsChipText}>
                    {site.shortName}
                  </AppText>
                </View>
              ))}
            </View>
          ) : null}
        </View>
      </View>
      <PrimaryButton
        label="Privacy policy"
        variant="outline"
        onPress={() => Linking.openURL('https://bruh.ae/qeemat-privacy-policy').catch(() => {
          Alert.alert('Could not open privacy policy', 'Please try again in a moment.');
        })}
      />
      <PrimaryButton
        label="View Qeemat on GitHub"
        variant="outline"
        onPress={() => Linking.openURL('https://github.com/AdamJeddy/Qeemat').catch(() => {
          Alert.alert('Could not open GitHub', 'Please try again in a moment.');
        })}
      />
      <PrimaryButton
        label="Delete all local data"
        variant="danger"
        onPress={() =>
          Alert.alert('Delete local data?', 'This removes all tracked products and price history from this device.', [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Delete', style: 'destructive', onPress: () => Promise.all([deleteAllLocalData(), clearDiscoveryData(), clearUpdateNotificationHistory(), clearDismissedUpdateVersion()]) }
          ])
        }
      />
    </ScrollView>
  );
}

function DetailInsightRow({ label, price, currency, priceBasis, tone }: { label: string; price?: number; currency: string; priceBasis?: import('./src/domain/priceBasis').PriceBasis; tone: 'green' | 'red' | 'neutral' }) {
  return (
    <View style={styles.detailInsightRow}>
      <AppText muted>{label}</AppText>
      <AppText weight="semibold" style={[styles.detailInsightValue, tone === 'green' ? styles.greenText : tone === 'red' ? styles.redText : undefined]}>
        {formatPrice(price, currency, priceBasis)}
      </AppText>
    </View>
  );
}

function SectionTitle({ title }: { title: string }) {
  return (
    <AppText weight="bold" style={styles.sectionTitle}>
      {title}
    </AppText>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoRow}>
      <AppText muted>{label}</AppText>
      <AppText weight="medium" style={styles.infoRowValue}>
        {value}
      </AppText>
    </View>
  );
}

type SnapshotGroup = {
  snapshots: PriceSnapshot[];
  key: string;
};

/** Group consecutive snapshots with identical price + availability into a single row. */
function groupSnapshots(snapshots: PriceSnapshot[]): SnapshotGroup[] {
  const groups: SnapshotGroup[] = [];
  for (const s of snapshots) {
    const prev = groups.length > 0 ? groups[groups.length - 1].snapshots[0] : undefined;
    const sameFailure = Boolean(prev?.errorCode && s.errorCode && prev.errorCode === s.errorCode);
    const sameSuccess =
      prev &&
      !prev.errorCode &&
      !s.errorCode &&
      prev.priceMinor === s.priceMinor &&
      prev.availability === s.availability &&
      prev.source === s.source;
    const same = sameFailure || Boolean(sameSuccess);
    if (same) {
      groups[groups.length - 1].snapshots.push(s);
    } else {
      groups.push({ snapshots: [s], key: String(s.id) });
    }
  }
  return groups;
}

function formatStatusTime(iso?: string): string {
  if (!iso) {
    return 'Never';
  }

  return `${formatSnapshotTime(iso)} (${formatRelativeTime(iso)})`;
}

function formatRunSource(source: string, forced?: boolean): string {
  if (source === 'work-manager') {
    return forced ? 'Background (forced once)' : 'Background';
  }

  return source;
}

const styles = StyleSheet.create({
  app: {
    flex: 1,
    backgroundColor: colors.background
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background
  },
  headerBar: {
    height: 64,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border
  },
  headerButton: {
    width: layoutMetrics.touchTarget,
    height: layoutMetrics.touchTarget,
    alignItems: 'center',
    justifyContent: 'center'
  },
  headerTitle: {
    ...typography.sheetTitle,
    flex: 1,
    minWidth: 0,
    textAlign: 'center'
  },
  screenContent: {
    padding: layoutMetrics.screenGutter,
    paddingBottom: 110,
    gap: layoutMetrics.sectionGap
  },
  discoveryScreenContent: { padding: 16, gap: 10 },
  watchlistContent: { backgroundColor: colors.surface, paddingTop: 0, paddingBottom: 110 },
  watchlistSystemBar: { backgroundColor: colors.primary },
  watchlistBanner: { backgroundColor: colors.primary, marginHorizontal: -layoutMetrics.screenGutter, paddingHorizontal: layoutMetrics.screenGutter, paddingTop: 14, paddingBottom: 18, gap: 12 },
  watchlistBrandRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  watchlistBrandLockup: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  watchlistBrandIcon: { width: 30, height: 30, borderRadius: 7 },
  watchlistHeaderActions: { flexDirection: 'row', alignItems: 'center' },
  watchlistBrand: { color: colors.surface, fontSize: 20, lineHeight: 26 },
  watchlistSearchButton: { width: layoutMetrics.touchTarget, height: layoutMetrics.touchTarget, alignItems: 'center', justifyContent: 'center' },
  watchlistUpdateDot: { position: 'absolute', top: 4, right: 6, width: 13, height: 13, borderRadius: 7, backgroundColor: colors.red, borderWidth: 2, borderColor: colors.primary },
  watchlistBannerTitle: { color: colors.surface, ...typography.screenTitle },
  watchlistBannerCount: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.primaryDark, borderRadius: radius.lg, paddingHorizontal: 12, paddingVertical: 7 },
  watchlistBannerCountText: { color: colors.surface, fontSize: 12 },
  watchlistFilterText: { color: colors.surface, fontSize: 14 },
  addScreenContent: {
    paddingTop: 28,
    gap: 18
  },
  addIntroText: {
    fontSize: 16,
    lineHeight: 24
  },
  heading: {
    ...typography.screenTitle
  },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12
  },
  countPill: {
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 6
  },
  countText: {
    fontSize: 12
  },
  storeFilterRail: {
    gap: 8,
    paddingVertical: 2
  },
  storeFilterRailCompact: {
    gap: 6
  },
  controlsButton: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: layoutMetrics.touchTarget,
    justifyContent: 'center',
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 10
  },
  controlsButtonText: {
    color: colors.primary,
    fontSize: 14
  },
  controlsCount: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface
  },
  controlsCountText: {
    color: colors.primary,
    fontSize: 11
  },
  activeControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: -8
  },
  activeControlsSummary: {
    flex: 1,
    fontSize: 13
  },
  clearControlsText: {
    color: colors.primary,
    fontSize: 13
  },
  controlSheetOverlay: {
    flex: 1,
    justifyContent: 'flex-end'
  },
  controlSheetScrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(15, 23, 42, 0.34)'
  },
  controlSheetBackdrop: {
    ...StyleSheet.absoluteFillObject
  },
  controlSheet: {
    maxHeight: '80%',
    backgroundColor: colors.background,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    paddingTop: 18,
    paddingHorizontal: 20,
    paddingBottom: 28
  },
  controlSheetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 16,
    marginBottom: 20
  },
  controlSheetTitle: {
    ...typography.sheetTitle
  },
  controlSheetClose: {
    width: layoutMetrics.touchTarget,
    height: layoutMetrics.touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
    backgroundColor: colors.surfaceMuted
  },
  controlSheetContent: {
    gap: 20
  },
  watchlistControlsSheet: {
    maxHeight: '96%'
  },
  watchlistControlsContent: {
    gap: 12,
    paddingBottom: 8
  },
  watchlistToolbar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 10
  },
  toolbarIconButton: {
    minWidth: layoutMetrics.touchTarget,
    minHeight: layoutMetrics.touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted
  },
  toolbarIconButtonActive: {
    backgroundColor: colors.primary
  },
  watchlistBannerSearch: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: radius.md,
    backgroundColor: colors.surface
  },
  watchlistSearchInput: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 8
  },
  watchlistRecheck: {
    minHeight: layoutMetrics.touchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.surface
  },
  watchlistRecheckDisabled: { opacity: 0.5 },
  selectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 16
  },
  bulkActionBar: {
    flexDirection: 'row',
    gap: 6,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    marginHorizontal: 12,
    marginBottom: 10,
    paddingHorizontal: 8,
    paddingVertical: 6,
    ...shadow
  },
  undoSnackbarWrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 86,
    alignItems: 'center',
    zIndex: 10,
    elevation: 10
  },
  undoSnackbar: {
    width: '100%',
    maxWidth: 520,
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
    paddingVertical: 8,
    ...shadow
  },
  undoSnackbarCopy: {
    flex: 1,
    minWidth: 0,
    gap: 1
  },
  undoSnackbarTitle: {
    fontSize: 13,
    lineHeight: 18
  },
  undoSnackbarSubtitle: {
    fontSize: 11,
    lineHeight: 15
  },
  undoSnackbarSubtitleError: {
    color: colors.red
  },
  undoSnackbarError: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18
  },
  undoButton: {
    minWidth: 56,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6
  },
  undoButtonText: {
    color: colors.primary,
    fontSize: 15
  },
  undoDismiss: {
    width: 32,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center'
  },
  bulkActionButton: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    borderRadius: radius.md,
    paddingVertical: 4
  },
  bulkActionButtonPressed: {
    opacity: 0.72
  },
  bulkActionText: {
    color: colors.primary,
    fontSize: 10
  },
  bulkDeleteText: {
    color: colors.red,
    fontSize: 10
  },
  bulkClearFolder: {
    alignSelf: 'flex-start',
    marginBottom: 14
  },
  filterSection: {
    gap: 8
  },
  filterLabel: {
    fontSize: 14
  },
  textFilterRail: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingVertical: 2
  },
  textFilterButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: layoutMetrics.touchTarget,
    justifyContent: 'center',
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: 12,
    paddingVertical: 9
  },
  textFilterButtonSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.blueSoft
  },
  textFilterText: {
    fontSize: 13
  },
  textFilterTextSelected: {
    color: colors.primary
  },
  storeFilterButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center'
  },
  storeFilterButtonSelected: {
    backgroundColor: colors.blueSoft,
    borderColor: colors.primary
  },
  storeFilterButtonPressed: {
    opacity: 0.78
  },
  watchlistCardList: { gap: 0 },
  oosSection: {
    backgroundColor: colors.blueSoft,
    borderRadius: radius.md,
    borderWidth: 0,
    padding: 12,
    marginBottom: 4
  },
  oosHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  oosDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.amber
  },
  oosLabel: {
    fontSize: 13
  },
  oosCount: {
    fontSize: 13,
    flex: 1
  },
  oosThumbnails: {
    flexDirection: 'row',
    alignItems: 'center',
    marginRight: 4
  },
  oosThumb: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1.5,
    borderColor: colors.surface,
    backgroundColor: colors.surfaceMuted
  },
  emptyCard: {
    alignItems: 'center'
  },
  emptyIcon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.blueSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14
  },
  emptyTitle: {
    fontSize: 20
  },
  emptyCopy: {
    textAlign: 'center',
    marginTop: 8
  },
  emptyButton: {
    marginTop: 18
  },
  fab: {
    position: 'absolute',
    right: 20,
    bottom: 20,
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center'
  },
  tabBar: {
    height: 74,
    flexDirection: 'row',
    backgroundColor: colors.background,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20
  },
  tabButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  tabButtonContent: { alignItems: 'center', justifyContent: 'center', gap: 2, paddingHorizontal: 10, paddingVertical: 5 },
  tabButtonActive: { backgroundColor: colors.blueSoft, borderRadius: radius.lg },
  tabIconWrap: { position: 'relative' },
  tabUpdateDot: { position: 'absolute', top: -4, right: -9, width: 12, height: 12, borderRadius: 6, backgroundColor: colors.red, borderWidth: 2, borderColor: colors.background },
  tabLabel: {
    color: colors.textMuted,
    fontSize: 12
  },
  tabLabelActive: {
    color: colors.primary
  },
  formSection: {
    gap: 12
  },
  previewSection: {
    gap: 16
  },
  variantSection: {
    gap: 4
  },
  variantHint: {
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 2
  },
  formLabel: {
    fontSize: 17
  },
  fieldGroup: {
    gap: 8
  },
  fieldHint: {
    fontSize: 13,
    lineHeight: 18
  },
  collectionPickerRail: {
    gap: 8,
    paddingVertical: 2
  },
  collectionPickerChip: {
    minHeight: layoutMetrics.touchTarget,
    justifyContent: 'center',
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: 12,
    paddingVertical: 8
  },
  collectionPickerChipSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.blueSoft
  },
  collectionPickerChipText: {
    fontSize: 13
  },
  collectionPickerChipTextSelected: {
    color: colors.primary
  },
  settingToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface
  },
  inputDetected: {
    borderColor: colors.green
  },
  detectedSource: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 12,
    borderRadius: radius.md,
    backgroundColor: colors.greenSoft
  },
  detectedSourceIcon: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingTop: 1
  },
  detectedSourceCopy: {
    flex: 1,
    gap: 2
  },
  detectedText: {
    color: colors.green,
    fontSize: 15
  },
  detectedHint: {
    fontSize: 13,
    lineHeight: 18
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10
  },
  supportedStoresSection: {
    gap: 10
  },
  disclosureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: layoutMetrics.touchTarget,
    paddingHorizontal: 2
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: 18,
    paddingVertical: 14
  },
  chipText: {
    fontSize: 15
  },
  errorBox: {
    flexDirection: 'row',
    gap: 8,
    padding: 12,
    borderRadius: radius.md,
    backgroundColor: colors.redSoft
  },
  errorBoxText: {
    color: colors.red,
    flex: 1
  },
  previewCard: {
    flexDirection: 'row',
    gap: 18,
    padding: 18,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface
  },
  previewCardCompact: {
    flexDirection: 'column'
  },
  trackingNoticeWarning: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.amber,
    backgroundColor: colors.amberSoft
  },
  trackingWarningCopy: {
    color: colors.text,
    marginTop: 2
  },
  noticeActionButton: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderRadius: radius.sm,
    backgroundColor: colors.primary
  },
  noticeActionText: {
    color: colors.surface
  },
  trackingNoticeInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.blueSoft
  },
  previewImageWrap: {
    width: 118,
    height: 136,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center'
  },
  previewImageWrapCompact: {
    width: '100%',
    height: 160
  },
  previewImage: {
    width: 106,
    height: 124
  },
  previewCopy: {
    flex: 1,
    minWidth: 0
  },
  previewTitle: {
    fontSize: 17,
    lineHeight: 23
  },
  storePill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 6,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceMuted,
    paddingHorizontal: 8,
    paddingVertical: 4
  },
  storePillText: {
    fontSize: 13
  },
  caption: {
    marginTop: 18,
    fontSize: 13
  },
  previewPrice: {
    fontSize: 26,
    lineHeight: 32
  },
  detailTitle: {
    ...typography.detailTitle
  },
  sectionTitle: {
    ...typography.sectionTitle
  },
  productInformationRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: 12,
    gap: 12
  },
  productInformationDivider: {
    borderTopWidth: 1,
    borderTopColor: colors.border
  },
  productInformationLabel: {
    width: 105,
    fontSize: 13
  },
  productInformationValue: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20
  },
  greenText: {
    color: colors.green
  },
  redText: {
    color: colors.red
  },
  snapshotPriceDown: {
    color: colors.green
  },
  snapshotPriceUp: {
    color: colors.red
  },
  detailContent: {
    paddingTop: 0,
    gap: 12
  },
  detailContentWide: {
    maxWidth: 1120,
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: 28,
    paddingTop: 0,
    paddingBottom: 120,
    gap: 16
  },
  detailBannerWide: {
    marginHorizontal: -28,
    paddingHorizontal: 28
  },
  detailStack: {
    gap: 16
  },
  detailColumns: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 24
  },
  detailPrimaryColumn: {
    flex: 1.12,
    minWidth: 0
  },
  detailSideColumn: {
    flex: 0.88,
    minWidth: 0
  },
  detailColumnGap: {
    gap: 16
  },
  detailBanner: {
    marginHorizontal: -layoutMetrics.screenGutter,
    paddingHorizontal: layoutMetrics.screenGutter,
    paddingTop: 2,
    paddingBottom: 8,
    backgroundColor: colors.primary
  },
  detailBannerRow: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  detailBannerButton: {
    width: layoutMetrics.touchTarget,
    height: layoutMetrics.touchTarget,
    alignItems: 'center',
    justifyContent: 'center'
  },
  detailBannerBrand: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 4
  },
  detailBannerLogo: { width: 28, height: 28, borderRadius: 7 },
  detailBannerWordmark: { color: colors.surface, fontSize: 20, lineHeight: 26 },
  detailBannerActions: { flexDirection: 'row', alignItems: 'center' },
  detailSummary: { gap: 10 },
  detailSummaryCaption: { marginTop: 0, fontSize: 13 },
  detailSummaryRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 14 },
  detailSummaryImageWrap: {
    width: 92,
    height: 112,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center'
  },
  detailSummaryImage: { width: 84, height: 104 },
  detailSummaryBody: { flex: 1, minWidth: 0, gap: 4 },
  detailSummaryTitle: { fontSize: 16, lineHeight: 22 },
  detailSummaryPriceRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  detailSummaryPrice: { fontSize: 24, lineHeight: 30 },
  detailSummaryRetailer: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  detailSummaryFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginTop: 2 },
  detailSummaryNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.amberSoft,
    borderRadius: radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 8
  },
  detailSummaryNoteText: { flex: 1, color: colors.amber, fontSize: 13 },
  detailCard: { overflow: 'hidden' },
  detailCardHeader: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6 },
  detailCardTitle: { fontSize: 16, lineHeight: 22 },
  detailInsightRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingHorizontal: 16, paddingVertical: 11, minHeight: 44 },
  detailInsightValue: { fontSize: 16 },
  detailDivider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginHorizontal: 16 },
  productInformationCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    overflow: 'hidden'
  },
  productInformationHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 14, minHeight: 52 },
  productInformationTitle: { fontSize: 16, lineHeight: 22 },
  productInformationSummary: { fontSize: 12, lineHeight: 16, marginTop: 2 },
  productInformationRows: { paddingHorizontal: 16, paddingBottom: 6 },
  snapshotShowAll: { minHeight: 44, alignItems: 'center', justifyContent: 'center', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  snapshotShowAllText: { fontSize: 14, color: colors.primary },  snapshotList: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden'
  },
  snapshotRow: {
    minHeight: 58,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12
  },
  snapshotRowSubtle: {
    opacity: 0.5,
    minHeight: 42,
    paddingVertical: 6,
  },
  snapshotCollapsed: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    backgroundColor: colors.background,
  },
  snapshotCollapsedText: {
    fontSize: 12,
  },
  snapshotMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap'
  },
  snapshotPriceBlock: {
    alignItems: 'flex-end',
    gap: 4
  },
  snapshotAvailability: {
    fontSize: 12,
    textTransform: 'capitalize'
  },
  bottomAction: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 18,
    backgroundColor: colors.background,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border
  },
  bottomActionRow: {
    flexDirection: 'row',
    gap: 12,
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 18,
    backgroundColor: colors.background,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border
  },
  bottomActionHalf: {
    flex: 1
  },
  discoveryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12
  },
  watchlistReason: { fontSize: 12, lineHeight: 18 },
  discoveryToolbarAction: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 6 },
  discoveryModalBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.scrim },
  discoveryOptionSheet: { height: '75%', backgroundColor: colors.background, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, overflow: 'hidden' },
  discoveryToolbar: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  discoveryResultCount: { flex: 1, fontSize: 12 },
  discoveryLink: { color: colors.primary, fontSize: 13 },
  discoveryNotice: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: radius.md, backgroundColor: colors.blueSoft },
  discoveryHeaderIcon: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.blueSoft
  },
  discoveryPreferencesButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.blueSoft
  },
  discoverySection: {
    gap: 12
  },
  discoverySectionTitle: {
    ...typography.sectionTitle
  },
  discoverySectionCopy: {
    fontSize: 13,
    lineHeight: 19,
    marginTop: -6
  },
  discoveryFilterRail: {
    gap: 8,
    paddingVertical: 2
  },
  discoveryFreshness: {
    fontSize: 12,
    textAlign: 'center',
    marginTop: -2
  },
  searchScrollContent: {
    // The Search banner is full-bleed via a negative margin, exactly like the
    // Watchlist banner. The ScrollView therefore needs the base screen gutter
    // so the banner's internal padding lands on the normal 20dp content line.
    paddingHorizontal: layoutMetrics.screenGutter,
    paddingBottom: 110,
    backgroundColor: colors.background
  },
  searchBannerSubtitle: {
    color: colors.blueSoft,
    fontSize: 13,
    lineHeight: 18,
    marginTop: 2
  },
  searchBannerError: {
    color: colors.amberSoft,
    fontSize: 13,
    lineHeight: 18
  },
  searchFilterButton: {
    width: layoutMetrics.touchTarget,
    height: layoutMetrics.touchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    marginRight: -8
  },
  searchFilterCount: {
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 3,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary
  },
  searchFilterCountText: {
    color: colors.surface,
    fontSize: 10,
    lineHeight: 13
  },
  searchBody: {
    paddingTop: 12,
    paddingBottom: 8,
    gap: 12,
    backgroundColor: colors.background
  },
  searchSectionCopy: {
    fontSize: 12,
    lineHeight: 17,
    marginTop: 2
  },
  searchRowList: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    overflow: 'hidden'
  },
  searchLoading: {
    alignItems: 'center',
    gap: 10,
    paddingVertical: 24
  },
  listingFilters: {
    gap: 8
  },
  listingFilterLabel: {
    fontSize: 14,
    marginTop: 4
  },
  listingCount: {
    fontSize: 13,
    marginTop: -2
  },
  updatePinCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 14,
    marginBottom: 4,
    padding: 14,
    borderRadius: radius.md,
    backgroundColor: colors.blueSoft
  },
  updatePinBadge: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface
  },
  updatePinTitle: {
    fontSize: 15,
    lineHeight: 20
  },
  updatePinBody: {
    fontSize: 13,
    lineHeight: 18,
    marginTop: 2
  },
  settingsCard: {
    padding: 20,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface
  },
  settingsHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12
  },
  settingsBodyText: {
    lineHeight: 22
  },
  settingsIntro: {
    marginTop: -4,
    lineHeight: 22
  },
  settingsStack: {
    gap: 16
  },
  settingsBadge: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    backgroundColor: colors.surfaceMuted
  },
  settingsBadgeMuted: {
    backgroundColor: colors.surfaceMuted
  },
  settingsBadgeSuccess: {
    backgroundColor: colors.greenSoft
  },
  settingsBadgeText: {
    fontSize: 12,
    color: colors.textMuted
  },
  settingsBadgeSuccessText: {
    color: colors.green
  },
  settingsChipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10
  },
  settingsChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: '#F7FBFF',
    borderWidth: 1,
    borderColor: colors.border
  },
  settingsChipText: {
    fontSize: 13
  },
  settingsHint: {
    fontSize: 12,
    lineHeight: 18
  },
  settingsMetaCard: {
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
    padding: 14,
    gap: 12
  },
  settingsPresetRow: {
    flexDirection: 'row',
    gap: 12
  },
  settingsPresetRowCompact: {
    flexDirection: 'column'
  },
  settingsPreset: {
    flex: 1,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: 14,
    paddingVertical: 16,
    gap: 6
  },
  settingsPresetCompact: {
    flexGrow: 0,
    width: '100%'
  },
  settingsPresetActive: {
    borderColor: colors.primary,
    backgroundColor: '#F7FBFF'
  },
  settingsPresetDisabled: {
    opacity: 0.7
  },
  settingsPresetTitle: {
    fontSize: 14
  },
  settingsPresetTitleActive: {
    color: colors.primary
  },
  settingsPresetValue: {
    fontSize: 12
  },
  settingsPresetValueActive: {
    color: colors.primary
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12
  },
  infoRowValue: {
    flexShrink: 1,
    textAlign: 'right'
  },
  flex: {
    flex: 1,
    minWidth: 0
  },
  hiddenTab: { display: 'none' },
  errorText: {
    color: colors.red
  },
  settingsDivider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: 4
  },
  watchedLinksContent: {
    paddingTop: 16,
    gap: 12
  },
  watchedLinksIntro: {
    fontSize: 15,
    lineHeight: 22
  },
  watchedLinksForm: {
    gap: 10
  },
  watchedLinksFormTitle: {
    fontSize: 17,
    lineHeight: 22
  },
  watchedLinksFormHint: {
    fontSize: 13,
    lineHeight: 18
  },
  watchedLinksNotice: {
    borderWidth: 1,
    borderColor: colors.border
  },
  watchedLinksErrorText: {
    color: colors.red
  },
  watchedLinksHelp: {
    fontSize: 12,
    lineHeight: 18
  },
  watchedLinksEmpty: {
    alignItems: 'center'
  },
  watchedLinkCard: {
    gap: 8
  },
  watchedLinkHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8
  },
  watchedLinkTitleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    flex: 1,
    minWidth: 0
  },
  watchedLinkLabel: {
    fontSize: 16,
    lineHeight: 21
  },
  watchedLinkUrl: {
    fontSize: 11,
    lineHeight: 15
  },
  watchedLinkNewBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.blueSoft,
    borderRadius: radius.lg,
    paddingHorizontal: 8,
    paddingVertical: 4
  },
  watchedLinkNewBadgeText: {
    color: colors.primary,
    fontSize: 11
  },
  watchedLinkMeta: {
    fontSize: 12,
    lineHeight: 16
  },
  watchedLinkErrorRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6
  },
  watchedLinkErrorText: {
    flex: 1,
    color: colors.red,
    fontSize: 12,
    lineHeight: 17
  },
  watchedLinkActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    marginTop: 2
  },
  watchedLinkActionButton: {
    flexGrow: 1,
    minHeight: 44,
    paddingHorizontal: 12
  },
  watchedLinkRemoveButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface
  },
  watchedLinkProducts: {
    marginTop: 4,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingTop: 4
  },
  watchedProductRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10
  },
  watchedProductRowWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2
  },
  watchedProductRowMain: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10
  },
  watchedProductTrackButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    height: 36,
    borderRadius: radius.md,
    backgroundColor: colors.blueSoft
  },
  watchedProductTrackText: {
    fontSize: 12,
    color: colors.primary
  },
  watchedProductMoreButton: {
    width: layoutMetrics.touchTarget,
    height: layoutMetrics.touchTarget,
    alignItems: 'center',
    justifyContent: 'center'
  },
  watchedInlineProgress: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2
  },
  watchedViewBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2
  },
  watchedViewLabel: {
    fontSize: 13
  },
  watchedViewToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    padding: 3,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceMuted
  },
  watchedViewButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    minHeight: layoutMetrics.touchTarget,
    paddingHorizontal: 14,
    borderRadius: radius.md
  },
  watchedViewButtonActive: {
    backgroundColor: colors.surface
  },
  watchedViewButtonText: {
    fontSize: 12,
    color: colors.textMuted
  },
  watchedViewButtonTextActive: {
    color: colors.primary
  },
  watchedProductGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginHorizontal: -6
  },
  watchedGridCell: {
    padding: 6
  },
  watchedGridCellTwo: {
    width: '50%'
  },
  watchedGridCellThree: {
    width: '33.3333%'
  },
  watchedGridCellFour: {
    width: '25%'
  },
  watchedGridCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden'
  },
  watchedGridCardNew: {
    borderWidth: 2,
    borderColor: colors.primary
  },
  watchedGridMain: {
    backgroundColor: colors.surface
  },
  watchedGridImageWrap: {
    width: '100%',
    aspectRatio: 1,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative'
  },
  watchedGridImage: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0
  },
  watchedGridNewPill: {
    position: 'absolute',
    top: 8,
    left: 8,
    backgroundColor: colors.primary,
    borderRadius: radius.sm,
    paddingHorizontal: 6,
    paddingVertical: 2
  },
  watchedGridNewPillText: {
    color: '#FFFFFF',
    fontSize: 10
  },
  watchedGridCopy: {
    paddingHorizontal: 10,
    paddingTop: 8,
    gap: 2
  },
  watchedGridTitle: {
    fontSize: 13,
    lineHeight: 18
  },
  watchedGridBrand: {
    fontSize: 11,
    lineHeight: 15
  },
  watchedGridPrice: {
    fontSize: 15,
    lineHeight: 20,
    marginTop: 1
  },
  watchedGridActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 6,
    paddingTop: 6,
    paddingBottom: 6,
    marginTop: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border
  },
  watchedGridTrackButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    minHeight: layoutMetrics.touchTarget,
    paddingHorizontal: 8,
    borderRadius: radius.md,
    backgroundColor: colors.blueSoft
  },
  watchedGridTrackText: {
    fontSize: 12,
    color: colors.primary
  },
  watchedGridMoreButton: {
    width: layoutMetrics.touchTarget,
    height: layoutMetrics.touchTarget,
    alignItems: 'center',
    justifyContent: 'center'
  },
  watchedUndoSnackbarWrap: {
    bottom: 100
  },
  watchedProductStack: {
    gap: 12
  },
  watchedProductStackWide: {
    maxWidth: 760,
    width: '100%',
    alignSelf: 'center'
  },
  watchedProductSummaryCard: {
    gap: 10
  },
  watchedProductTitleLine: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    flexWrap: 'wrap',
    gap: 6
  },
  watchedProductTitleText: {
    flex: 1,
    minWidth: 0
  },
  watchedProductMetaRows: {
    gap: 3,
    marginTop: 3
  },
  watchedProductMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5
  },
  watchedProductMetaText: {
    fontSize: 12,
    lineHeight: 16
  },
  watchedProductTrackCard: {
    gap: 8,
    padding: 16
  },
  watchedProductTrackedCard: {
    gap: 8,
    padding: 16
  },
  watchedProductTrackedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8
  },
  watchedProductTrackedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.greenSoft,
    borderRadius: radius.sm,
    paddingHorizontal: 8,
    paddingVertical: 4
  },
  watchedProductTrackedBadgeText: {
    color: colors.green,
    fontSize: 12
  },
  watchedProductHelpText: {
    fontSize: 13,
    lineHeight: 19
  },
  watchedProductHistoryNote: {
    fontSize: 12,
    lineHeight: 18
  },
  watchedProductEmptyInsights: {
    paddingHorizontal: 16,
    paddingBottom: 14
  },
  watchedProductDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border
  },
  watchedProductRowPressed: {
    opacity: 0.65
  },
  watchedProductImage: {
    width: 46,
    height: 46,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceMuted
  },
  watchedProductImageFallback: {
    alignItems: 'center',
    justifyContent: 'center'
  },
  watchedProductTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6
  },
  watchedProductTitle: {
    fontSize: 14,
    lineHeight: 19,
    flexShrink: 1
  },
  watchedProductNewPill: {
    backgroundColor: colors.blueSoft,
    borderRadius: 4,
    paddingHorizontal: 5,
    paddingVertical: 2
  },
  watchedProductNewPillText: {
    color: colors.primary,
    fontSize: 10
  },
  watchedProductMeta: {
    fontSize: 12,
    lineHeight: 16
  },
  watchedShowAllButton: {
    paddingVertical: 10,
    alignItems: 'center'
  },
  watchedShowAllText: {
    color: colors.primary,
    fontSize: 14
  },
  watchedListSortSection: {
    gap: 8
  },
  watchedRestoreRow: {
    alignItems: 'center',
    paddingVertical: 10
  },
  emptyActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 10,
    marginTop: 18
  },
  watchedListsSection: {
    gap: 10
  },
  watchedListsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  watchedListsTitle: {
    fontSize: 17,
    lineHeight: 22
  },
  watchedListsAddButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 36,
    paddingHorizontal: 6
  },
  watchedListsAddText: {
    color: colors.primary,
    fontSize: 14
  },
  watchedListsEmpty: {
    borderWidth: 1,
    borderColor: colors.border
  },
  watchedListsEmptyText: {
    fontSize: 13,
    lineHeight: 18
  },
  watchedListCard: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderStrong,
    paddingVertical: 12,
    gap: 12
  },
  watchedListCardCompact: {
    flexDirection: 'column'
  },
  watchedListCardPressed: {
    opacity: 0.84
  },
  watchedListBrand: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden'
  },
  watchedListBrandCompact: {
    width: 44,
    height: 44,
    borderRadius: 12
  },
  watchedListNewImagesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4
  },
  watchedListNewImagesRowCompact: {
    gap: 6
  },
  watchedListNewImageTile: {
    width: 64,
    height: 64,
    borderRadius: 12,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden'
  },
  watchedListNewImageTileCompact: {
    width: 56,
    height: 56,
    borderRadius: 10
  },
  watchedListNewImage: {
    width: '88%',
    height: '88%'
  },
  watchedListNewMore: {
    position: 'absolute',
    right: 3,
    bottom: 3,
    minWidth: 24,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 8,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center'
  },
  watchedListNewMoreText: {
    color: colors.surface,
    fontSize: 11,
    lineHeight: 15
  },
  watchedListCardChevron: {
    marginLeft: 'auto',
    paddingLeft: 2
  },
  watchedListCardContent: {
    flex: 1,
    minWidth: 0,
    gap: 4
  },
  watchedListCardTitleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6
  },
  watchedListCardTitle: {
    flex: 1,
    fontSize: 16,
    lineHeight: 22
  },
  watchedListCardMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5
  },
  watchedListCardMeta: {
    fontSize: 12,
    lineHeight: 16
  },
  watchedListCardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 2
  },
  watchedListTile: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 10
  },
  watchedListTilePressed: {
    opacity: 0.7
  },
  watchedListTileHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10
  },
  watchedListTileLabel: {
    fontSize: 16,
    lineHeight: 21
  },
  watchedListTileMeta: {
    fontSize: 12,
    lineHeight: 16,
    marginTop: 2
  },
  watchedListTileBadgeRead: {
    backgroundColor: colors.surfaceMuted
  },
  watchedListUnreadDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: colors.red,
    marginRight: 5
  },
  watchedListPreviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.sm,
    padding: 8
  },
  watchedListPreviewThumbs: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4
  },
  watchedListPreviewThumb: {
    width: 38,
    height: 38,
    borderRadius: radius.sm,
    backgroundColor: colors.surface
  },
  watchedListPreviewTitle: {
    fontSize: 13,
    lineHeight: 17
  },
  watchedListPreviewMeta: {
    fontSize: 11,
    lineHeight: 15,
    marginTop: 2
  },
  trackChooserOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border
  },
  trackChooserIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.blueSoft
  },
  trackChooserTitle: {
    fontSize: 16,
    lineHeight: 21
  },
  trackChooserCopy: {
    fontSize: 12,
    lineHeight: 17,
    marginTop: 2
  },
  trackChooserCancel: {
    alignItems: 'center',
    paddingVertical: 14,
    marginTop: 8
  },
  listRemovalChoices: {
    maxHeight: 320
  },
  listRemovalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 48,
    paddingVertical: 8
  },
  watchedLinksInlineAction: {
    alignSelf: 'flex-start',
    paddingVertical: 4
  },
  watchedLinksInlineActionText: {
    color: colors.primary,
    fontSize: 14
  },
  watchedListStoreRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8
  },
  watchedListSourceChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: layoutMetrics.touchTarget,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface
  },
  watchedListSourceChipSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.blueSoft
  },
  watchedListSourceChipPressed: {
    opacity: 0.72
  },
  watchedListSourceChipText: {
    fontSize: 13
  },
  watchedListSourceChipTextSelected: {
    color: colors.primary
  },
  watchedListExamples: {
    gap: 8
  },
  watchedListExamplesTitle: {
    fontSize: 14
  },
  watchedListExample: {
    gap: 4,
    padding: 10,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface
  },
  watchedListExampleHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8
  },
  watchedListExampleKind: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: colors.surfaceMuted
  },
  watchedListExampleKindText: {
    fontSize: 10,
    lineHeight: 14,
    letterSpacing: 0.4,
    textTransform: 'uppercase'
  },
  watchedListExampleLabel: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18
  },
  watchedListExampleUrl: {
    fontSize: 11,
    lineHeight: 15
  },
  watchedListDetailContent: {
    paddingTop: 16,
    paddingBottom: 120,
    gap: 12
  },
  watchedListSummaryCard: {
    gap: 8
  },
  watchedListNotifyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 6,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border
  },
  watchedListSummaryHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10
  },
  watchedListSummaryTitle: {
    fontSize: 17,
    lineHeight: 22
  },
  watchedListSummarySource: {
    fontSize: 12,
    lineHeight: 16,
    marginTop: 2
  },
  watchedListSourceLink: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    paddingVertical: 4
  },
  watchedListSourceUrl: {
    flex: 1,
    color: colors.primary,
    fontSize: 12,
    lineHeight: 17
  },
  watchedListMissing: {
    alignItems: 'center',
    paddingTop: 48,
    gap: 10
  },
  watchedListSection: {
    gap: 8
  },
  watchedListSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  watchedListSectionTitle: {
    fontSize: 16,
    lineHeight: 22
  },
  watchedListCountPill: {
    minWidth: 24,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.blueSoft
  },
  watchedListCountText: {
    color: colors.primary,
    fontSize: 11
  },
  watchedListProductsCard: {
    overflow: 'hidden',
    paddingHorizontal: 12
  },
  watchedListNewCard: {
    borderWidth: 2,
    borderColor: colors.primary
  },
  watchedListActions: {
    flexDirection: 'row',
    gap: 12,
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 18,
    backgroundColor: colors.background,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border
  }
});

const onboardingStyles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 100,
    paddingHorizontal: 24
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    paddingVertical: 36,
    paddingHorizontal: 28,
    alignItems: 'center',
    gap: 14,
    width: '100%'
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.blueSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4
  },
  title: {
    fontSize: 22,
    textAlign: 'center',
    letterSpacing: -0.3
  },
  body: {
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
    paddingHorizontal: 8
  },
  dots: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 2
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.border
  },
  dotActive: {
    backgroundColor: colors.primary,
    width: 24,
    borderRadius: 4
  },
  actions: {
    gap: 6,
    width: '100%',
    marginTop: 8,
    alignItems: 'center'
  },
  skipBtn: {
    paddingVertical: 12,
    paddingHorizontal: 10
  },
  skipLabel: {
    color: colors.textMuted,
    fontSize: 15,
    fontWeight: '500'
  }
});
