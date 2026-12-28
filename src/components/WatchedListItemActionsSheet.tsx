import React from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, View } from 'react-native';
import { ExternalLink, Plus, RefreshCcw, Trash2, X } from 'lucide-react-native';

import { AppText } from './AppText';
import { colors, layoutMetrics, radius, shadow, spacing } from '../theme/theme';

type WatchedListItemActionsSheetProps = {
  visible: boolean;
  title: string;
  checking?: boolean;
  removeDisabled?: boolean;
  onClose: () => void;
  onCheckList: () => void;
  onTrack: () => void;
  onOpenLink: () => void;
  onRemove: () => void;
};

export function WatchedListItemActionsSheet({
  visible,
  title,
  checking = false,
  removeDisabled = false,
  onClose,
  onCheckList,
  onTrack,
  onOpenLink,
  onRemove
}: WatchedListItemActionsSheetProps) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.overlay}>
        <Pressable accessible={false} importantForAccessibility="no" style={styles.backdrop} onPress={onClose} />
        <View testID="watched-item-actions-sheet" style={styles.sheet}>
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
            testID="watched-action-check"
            accessibilityRole="button"
            accessibilityLabel="Check list prices"
            accessibilityHint="Refreshes all prices in this watched list"
            accessibilityState={{ disabled: checking, busy: checking }}
            disabled={checking}
            onPress={() => { if (!checking) { onCheckList(); } }}
            style={({ pressed }) => [styles.option, pressed && !checking && styles.optionPressed, checking && styles.optionDisabled]}
          >
            <View style={styles.optionIcon}>
              {checking ? <ActivityIndicator size="small" color={colors.primary} /> : <RefreshCcw size={20} color={colors.primary} />}
            </View>
            <View style={styles.optionCopy}>
              <AppText weight="semibold" style={styles.optionTitle}>{checking ? 'Checking list…' : 'Check list prices'}</AppText>
              <AppText muted style={styles.optionHint}>
                {checking ? 'Refreshing prices now.' : 'Refreshes all prices in this watched list.'}
              </AppText>
            </View>
          </Pressable>

          <Pressable
            testID="watched-action-track"
            accessibilityRole="button"
            accessibilityLabel="Track this product"
            accessibilityHint="Add it to your Watchlist with its own price history and alerts"
            onPress={onTrack}
            style={({ pressed }) => [styles.option, pressed && styles.optionPressed]}
          >
            <View style={styles.optionIcon}>
              <Plus size={20} color={colors.primary} />
            </View>
            <View style={styles.optionCopy}>
              <AppText weight="semibold" style={styles.optionTitle}>Track this product</AppText>
              <AppText muted style={styles.optionHint}>Add it to your Watchlist with its own price history and alerts.</AppText>
            </View>
          </Pressable>

          <Pressable
            testID="watched-action-open"
            accessibilityRole="button"
            accessibilityLabel="Open product link"
            accessibilityHint="Opens the retailer page"
            onPress={onOpenLink}
            style={({ pressed }) => [styles.option, pressed && styles.optionPressed]}
          >
            <View style={styles.optionIcon}>
              <ExternalLink size={20} color={colors.primary} />
            </View>
            <View style={styles.optionCopy}>
              <AppText weight="semibold" style={styles.optionTitle}>Open product link</AppText>
              <AppText muted style={styles.optionHint}>Opens the retailer page in your browser.</AppText>
            </View>
          </Pressable>

          <Pressable
            testID="watched-action-remove"
            accessibilityRole="button"
            accessibilityLabel="Remove from this list"
            accessibilityHint={removeDisabled ? 'Wait for the current check to finish' : 'You can undo for a few seconds'}
            accessibilityState={{ disabled: removeDisabled }}
            disabled={removeDisabled}
            onPress={() => { if (!removeDisabled) { onRemove(); } }}
            style={({ pressed }) => [styles.option, pressed && !removeDisabled && styles.optionPressed, removeDisabled && styles.optionDisabled]}
          >
            <View style={[styles.optionIcon, styles.destructiveIcon]}>
              <Trash2 size={20} color={colors.red} />
            </View>
            <View style={styles.optionCopy}>
              <AppText weight="semibold" style={styles.destructiveTitle}>Remove from this list</AppText>
              <AppText muted style={styles.optionHint}>
                {removeDisabled ? 'Wait for the current check to finish.' : 'You can undo for a few seconds.'}
              </AppText>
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
    gap: spacing.sm,
    ...shadow
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.md,
    marginBottom: spacing.xs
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
    justifyContent: 'center',
    marginTop: 2
  },
  cancelLabel: {
    color: colors.textMuted,
    fontSize: 15
  }
});
