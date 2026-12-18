import React from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, View } from 'react-native';
import { RefreshCcw, Trash2, X } from 'lucide-react-native';

import { AppText } from './AppText';
import { colors, layoutMetrics, radius, shadow, spacing } from '../theme/theme';

type WatchlistItemActionsSheetProps = {
  visible: boolean;
  title: string;
  checking?: boolean;
  recheckDisabled?: boolean;
  onClose: () => void;
  onRecheck: () => void;
  onRemove: () => void;
};

export function WatchlistItemActionsSheet({
  visible,
  title,
  checking = false,
  recheckDisabled = false,
  onClose,
  onRecheck,
  onRemove
}: WatchlistItemActionsSheetProps) {
  const recheckUnavailable = checking || recheckDisabled;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.overlay}>
        <Pressable accessible={false} importantForAccessibility="no" style={styles.backdrop} onPress={onClose} />
        <View testID="watchlist-item-actions-sheet" style={styles.sheet}>
          <View style={styles.header}>
            <View style={styles.headerCopy}>
              <AppText weight="bold" accessibilityRole="header" style={styles.title}>Product actions</AppText>
              <AppText muted numberOfLines={2} style={styles.productTitle}>{title}</AppText>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Close actions" onPress={onClose} style={styles.closeButton}>
              <X size={20} color={colors.text} />
            </Pressable>
          </View>

          <Pressable
            testID="watchlist-action-recheck"
            accessibilityRole="button"
            accessibilityLabel="Recheck price"
            accessibilityHint="Check this product only"
            accessibilityState={{ disabled: recheckUnavailable, busy: checking }}
            disabled={recheckUnavailable}
            onPress={() => { if (!recheckUnavailable) { onRecheck(); } }}
            style={({ pressed }) => [styles.option, pressed && !recheckUnavailable && styles.optionPressed, recheckUnavailable && styles.optionDisabled]}
          >
            <View style={styles.optionIcon}>
              {checking ? <ActivityIndicator size="small" color={colors.primary} /> : <RefreshCcw size={20} color={colors.primary} />}
            </View>
            <View style={styles.optionCopy}>
              <AppText weight="semibold" style={styles.optionTitle}>{checking ? 'Checking price…' : 'Recheck price'}</AppText>
              <AppText muted style={styles.optionHint}>
                {recheckDisabled && !checking ? 'Check all is running. Try again when it finishes.' : 'Check this product only.'}
              </AppText>
            </View>
          </Pressable>

          <Pressable
            testID="watchlist-action-remove"
            accessibilityRole="button"
            accessibilityLabel="Remove from watchlist"
            accessibilityHint="You can undo for a few seconds"
            onPress={onRemove}
            style={({ pressed }) => [styles.option, pressed && styles.optionPressed]}
          >
            <View style={[styles.optionIcon, styles.destructiveIcon]}>
              <Trash2 size={20} color={colors.red} />
            </View>
            <View style={styles.optionCopy}>
              <AppText weight="semibold" style={styles.destructiveTitle}>Remove from watchlist</AppText>
              <AppText muted style={styles.optionHint}>You can undo for a few seconds.</AppText>
            </View>
          </Pressable>

          <Pressable accessibilityRole="button" accessibilityLabel="Cancel" onPress={onClose} style={styles.cancelButton}>
            <AppText weight="semibold" style={styles.cancelLabel}>Cancel</AppText>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: colors.scrim,
    justifyContent: 'flex-end',
    alignItems: 'center'
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject
  },
  sheet: {
    width: '100%',
    maxWidth: 560,
    backgroundColor: colors.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: spacing.xl,
    paddingBottom: spacing.xxl,
    gap: spacing.md,
    ...shadow
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.md
  },
  headerCopy: {
    flex: 1,
    gap: 2
  },
  title: {
    fontSize: 20,
    lineHeight: 26
  },
  productTitle: {
    fontSize: 13,
    lineHeight: 18
  },
  closeButton: {
    width: layoutMetrics.touchTarget,
    height: layoutMetrics.touchTarget,
    borderRadius: layoutMetrics.touchTarget / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceMuted
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 58,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm
  },
  optionPressed: {
    backgroundColor: colors.surfaceMuted
  },
  optionDisabled: {
    opacity: 0.55
  },
  optionIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.blueSoft
  },
  destructiveIcon: {
    backgroundColor: colors.redSoft
  },
  optionCopy: {
    flex: 1,
    gap: 2
  },
  optionTitle: {
    fontSize: 15
  },
  destructiveTitle: {
    fontSize: 15,
    color: colors.red
  },
  optionHint: {
    fontSize: 12,
    lineHeight: 17
  },
  cancelButton: {
    minHeight: layoutMetrics.touchTarget,
    alignItems: 'center',
    justifyContent: 'center'
  },
  cancelLabel: {
    color: colors.textMuted,
    fontSize: 15
  }
});
