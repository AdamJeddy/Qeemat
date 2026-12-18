import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, PanResponder, StyleSheet, View } from 'react-native';
import { RefreshCcw, Trash2 } from 'lucide-react-native';

import { AppText } from './AppText';
import { colors } from '../theme/theme';

export const SWIPE_CLAIM_DISTANCE = 14;
export const SWIPE_DOMINANCE = 1.6;
export const SWIPE_ARM_DISTANCE = 96;
export const SWIPE_MAX_TRANSLATION = 132;

export type SwipeDirection = 'left' | 'right';

export const SwipeGestureContext = React.createContext<{ shouldSuppressPress: () => boolean } | null>(null);

/** Claim the horizontal gesture only after clear horizontal movement. */
export function swipeDirectionFor(dx: number, dy: number): SwipeDirection | undefined {
  if (Math.abs(dx) < SWIPE_CLAIM_DISTANCE || Math.abs(dx) < Math.abs(dy) * SWIPE_DOMINANCE) {
    return undefined;
  }
  return dx > 0 ? 'right' : 'left';
}

/** Clamp translation to the direction locked at grant time; dragging back returns to zero. */
export function clampSwipeOffset(dx: number, direction: SwipeDirection): number {
  if (direction === 'right') {
    return Math.max(0, Math.min(dx, SWIPE_MAX_TRANSLATION));
  }
  return Math.min(0, Math.max(dx, -SWIPE_MAX_TRANSLATION));
}

export function isSwipeArmed(offset: number, direction: SwipeDirection): boolean {
  return direction === 'right' ? offset >= SWIPE_ARM_DISTANCE : offset <= -SWIPE_ARM_DISTANCE;
}

type SwipeableProductRowProps = {
  productId: number | string;
  disabled?: boolean;
  checking?: boolean;
  recheckBlocked?: boolean;
  recheckLabel?: string;
  checkingLabel?: string;
  blockedLabel?: string;
  onRecheck: () => void;
  onDelete: () => void;
  children: React.ReactNode;
};

/**
 * Swipe right to recheck one tracked product; swipe left to remove it.
 * Actions trigger on release once armed, so every visible armed state matches
 * the action that will happen. Vertical scrolling and card taps are untouched
 * until a clear horizontal drag claims the responder.
 */
export function SwipeableProductRow({
  productId,
  disabled = false,
  checking = false,
  recheckBlocked = false,
  recheckLabel: recheckLabelProp = 'Recheck',
  checkingLabel = 'Checking…',
  blockedLabel = 'Checking all…',
  onRecheck,
  onDelete,
  children
}: SwipeableProductRowProps) {
  const translateX = useRef(new Animated.Value(0)).current;
  const [activeSide, setActiveSide] = useState<SwipeDirection>();
  const [armed, setArmed] = useState(false);
  const mounted = useRef(true);
  const suppressPressUntilRef = useRef(0);

  const disabledRef = useRef(disabled);
  const checkingRef = useRef(checking);
  const recheckBlockedRef = useRef(recheckBlocked);
  const onRecheckRef = useRef(onRecheck);
  const onDeleteRef = useRef(onDelete);
  const directionRef = useRef<SwipeDirection | undefined>(undefined);
  const pendingDirectionRef = useRef<SwipeDirection | undefined>(undefined);
  const armedRef = useRef(false);
  const gestureIdRef = useRef(0);

  disabledRef.current = disabled;
  checkingRef.current = checking;
  recheckBlockedRef.current = recheckBlocked;
  onRecheckRef.current = onRecheck;
  onDeleteRef.current = onDelete;

  const swipeGestureContext = useMemo(() => ({
    shouldSuppressPress: () => Date.now() < suppressPressUntilRef.current
  }), []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      translateX.stopAnimation();
    };
  }, [translateX]);

  const panResponder = useMemo(() => {
    const setArmedValue = (next: boolean) => {
      if (armedRef.current === next) {
        return;
      }
      armedRef.current = next;
      if (mounted.current) {
        setArmed(next);
      }
    };

    const applyOffset = (dx: number, direction: SwipeDirection) => {
      const offset = clampSwipeOffset(dx, direction);
      translateX.setValue(offset);
      const canRecheck = direction === 'right' && !checkingRef.current && !recheckBlockedRef.current;
      setArmedValue(isSwipeArmed(offset, direction) && (direction === 'left' || canRecheck));
    };

    const snapBack = () => {
      const gestureId = gestureIdRef.current;
      suppressPressUntilRef.current = Date.now() + 350;
      directionRef.current = undefined;
      setArmedValue(false);
      Animated.spring(translateX, {
        toValue: 0,
        useNativeDriver: true,
        speed: 20,
        bounciness: 0
      }).start(({ finished }) => {
        if (finished && mounted.current && gestureIdRef.current === gestureId) {
          setActiveSide(undefined);
        }
      });
    };

    return PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (event, gesture) => {
        if (disabledRef.current || (event.nativeEvent.touches?.length ?? 0) > 1) {
          pendingDirectionRef.current = undefined;
          return false;
        }
        const direction = swipeDirectionFor(gesture.dx, gesture.dy);
        pendingDirectionRef.current = direction;
        return direction !== undefined;
      },
      onPanResponderGrant: (_event, gesture) => {
        if (disabledRef.current) {
          pendingDirectionRef.current = undefined;
          return;
        }
        // Native PanResponder can grant with dx reset to 0. The claiming move
        // already established direction, so prefer that over the zero delta.
        const direction = pendingDirectionRef.current
          ?? swipeDirectionFor(gesture.dx, gesture.dy)
          ?? (gesture.moveX < gesture.x0 ? 'left' : 'right');
        pendingDirectionRef.current = undefined;
        gestureIdRef.current += 1;
        suppressPressUntilRef.current = Date.now() + 350;
        directionRef.current = direction;
        translateX.stopAnimation();
        setArmedValue(false);
        setActiveSide(direction);
        applyOffset(gesture.dx, direction);
      },
      onPanResponderStart: (event) => {
        if ((event.nativeEvent.touches?.length ?? 0) > 1) {
          snapBack();
        }
      },
      onPanResponderMove: (event, gesture) => {
        if ((event.nativeEvent.touches?.length ?? 0) > 1) {
          snapBack();
          return;
        }
        if (disabledRef.current || !directionRef.current) {
          return;
        }
        applyOffset(gesture.dx, directionRef.current);
      },
      onPanResponderRelease: (_event, gesture) => {
        const direction = directionRef.current;
        if (direction && !disabledRef.current) {
          const offset = clampSwipeOffset(gesture.dx, direction);
          if (isSwipeArmed(offset, direction)) {
            if (direction === 'left') {
              onDeleteRef.current();
            } else if (!checkingRef.current && !recheckBlockedRef.current) {
              onRecheckRef.current();
            }
          }
        }
        snapBack();
      },
      onPanResponderTerminate: () => {
        snapBack();
      },
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true
    });
  }, [translateX]);

  const animatedStyle = useMemo(() => ({ transform: [{ translateX }] }), [translateX]);
  const recheckArmed = armed && activeSide === 'right';
  const deleteArmed = armed && activeSide === 'left';
  const recheckLabel = checking ? checkingLabel : recheckBlocked ? blockedLabel : armed ? 'Release' : recheckLabelProp;
  const deleteLabel = armed ? 'Release' : 'Remove';

  return (
    <SwipeGestureContext.Provider value={swipeGestureContext}>
      <View testID={`watchlist-swipe-row-${productId}`} style={styles.row}>
      {activeSide === 'right' ? (
        <View
          testID={`swipe-recheck-pane-${productId}`}
          pointerEvents="none"
          accessible={false}
          importantForAccessibility="no-hide-descendants"
          style={[styles.pane, styles.paneStart, styles.recheckPane, recheckArmed && styles.recheckPaneArmed]}
        >
          {checking || recheckBlocked ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <RefreshCcw size={20} color={recheckArmed ? '#FFFFFF' : colors.primary} />
          )}
          <AppText weight="semibold" style={[styles.paneLabel, recheckArmed && styles.paneLabelArmed]}>
            {recheckLabel}
          </AppText>
        </View>
      ) : null}
      {activeSide === 'left' ? (
        <View
          testID={`swipe-delete-pane-${productId}`}
          pointerEvents="none"
          accessible={false}
          importantForAccessibility="no-hide-descendants"
          style={[styles.pane, styles.paneEnd, styles.deletePane, deleteArmed && styles.deletePaneArmed]}
        >
          <AppText weight="semibold" style={[styles.paneLabel, styles.deleteLabel, deleteArmed && styles.paneLabelArmed]}>
            {deleteLabel}
          </AppText>
          <Trash2 size={20} color={deleteArmed ? '#FFFFFF' : colors.red} />
        </View>
      ) : null}
      <Animated.View {...panResponder.panHandlers} style={[styles.slidingContent, animatedStyle]}>
        {children}
      </Animated.View>
      </View>
    </SwipeGestureContext.Provider>
  );
}

const styles = StyleSheet.create({
  row: {
    position: 'relative',
    overflow: 'hidden',
    backgroundColor: colors.surface
  },
  slidingContent: {
    backgroundColor: colors.surface
  },
  pane: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: SWIPE_MAX_TRANSLATION,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  paneStart: {
    left: 0,
    justifyContent: 'flex-start',
    paddingLeft: 18
  },
  paneEnd: {
    right: 0,
    justifyContent: 'flex-end',
    paddingRight: 18
  },
  recheckPane: {
    backgroundColor: colors.blueSoft
  },
  recheckPaneArmed: {
    backgroundColor: colors.primary
  },
  deletePane: {
    backgroundColor: colors.redSoft
  },
  deletePaneArmed: {
    backgroundColor: colors.red
  },
  paneLabel: {
    fontSize: 13,
    color: colors.primary
  },
  deleteLabel: {
    color: colors.red
  },
  paneLabelArmed: {
    color: '#FFFFFF'
  }
});
