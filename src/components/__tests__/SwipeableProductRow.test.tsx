import React from 'react';
import { Animated, PanResponder, View } from 'react-native';
import renderer, { act } from 'react-test-renderer';

import { AppText } from '../AppText';
import {
  SWIPE_ARM_DISTANCE,
  SWIPE_MAX_TRANSLATION,
  SwipeableProductRow,
  clampSwipeOffset,
  isSwipeArmed,
  swipeDirectionFor
} from '../SwipeableProductRow';

type PanConfig = {
  onStartShouldSetPanResponder?: (event: unknown, gesture: unknown) => boolean;
  onMoveShouldSetPanResponder?: (event: unknown, gesture: unknown) => boolean;
  onPanResponderGrant?: (event: unknown, gesture: unknown) => void;
  onPanResponderStart?: (event: unknown, gesture: unknown) => void;
  onPanResponderMove?: (event: unknown, gesture: unknown) => void;
  onPanResponderRelease?: (event: unknown, gesture: unknown) => void;
  onPanResponderTerminate?: (event: unknown, gesture: unknown) => void;
  onPanResponderTerminationRequest?: () => boolean;
};
const event = { nativeEvent: { touches: [{ identifier: 1 }] } };
const gesture = (dx: number, dy = 0) => ({ dx, dy, moveX: 100 + dx, moveY: 100 + dy });

function textOf(tree: renderer.ReactTestRenderer): string {
  return tree.root.findAllByType(AppText).map((node) => [node.props.children].flat().join('')).join(' ');
}

function setup(overrides: Partial<React.ComponentProps<typeof SwipeableProductRow>> = {}) {
  const create = jest.spyOn(PanResponder, 'create');
  create.mockClear();
  const spring = jest.spyOn(Animated, 'spring').mockImplementation((() => ({
    start: (callback?: (result: { finished: boolean }) => void) => callback?.({ finished: true }),
    stop: jest.fn(),
    reset: jest.fn()
  })) as unknown as typeof Animated.spring);
  const onRecheck = jest.fn();
  const onDelete = jest.fn();
  const props = { productId: 1, onRecheck, onDelete, ...overrides };
  let tree!: renderer.ReactTestRenderer;
  act(() => {
    tree = renderer.create(
      <SwipeableProductRow {...props}>
        <View><AppText>Running shoe</AppText></View>
      </SwipeableProductRow>
    );
  });
  const config = create.mock.calls[0][0] as unknown as PanConfig;
  return { tree, config, spring, create, onRecheck, onDelete, props };
}

function start(config: PanConfig, dx: number, dy = 0) {
  expect(config.onMoveShouldSetPanResponder?.(event, gesture(dx, dy))).toBe(true);
  act(() => {
    // Native can grant after a move with dx reset to 0; direction must come
    // from the move that claimed the gesture.
    config.onPanResponderGrant?.(event, gesture(0));
    config.onPanResponderMove?.(event, gesture(dx, dy));
  });
}

function move(config: PanConfig, dx: number, dy = 0) {
  act(() => {
    config.onPanResponderMove?.(event, gesture(dx, dy));
  });
}

afterEach(() => {
  jest.restoreAllMocks();
});

describe('swipe policy helpers', () => {
  it('claims only horizontal, single-direction movement past the threshold', () => {
    expect(swipeDirectionFor(10, 0)).toBeUndefined();
    expect(swipeDirectionFor(10, 20)).toBeUndefined();
    expect(swipeDirectionFor(30, 30)).toBeUndefined();
    expect(swipeDirectionFor(20, 2)).toBe('right');
    expect(swipeDirectionFor(-20, 2)).toBe('left');
  });

  it('clamps translation to the locked direction and arms at the release threshold', () => {
    expect(clampSwipeOffset(200, 'right')).toBe(SWIPE_MAX_TRANSLATION);
    expect(clampSwipeOffset(-200, 'left')).toBe(-SWIPE_MAX_TRANSLATION);
    expect(clampSwipeOffset(-50, 'right')).toBe(0);
    expect(clampSwipeOffset(50, 'left')).toBe(0);
    expect(isSwipeArmed(SWIPE_ARM_DISTANCE - 1, 'right')).toBe(false);
    expect(isSwipeArmed(SWIPE_ARM_DISTANCE, 'right')).toBe(true);
    expect(isSwipeArmed(-SWIPE_ARM_DISTANCE + 1, 'left')).toBe(false);
    expect(isSwipeArmed(-SWIPE_ARM_DISTANCE, 'left')).toBe(true);
  });
});

describe('SwipeableProductRow', () => {
  it('does not claim vertical or diagonal scrolling gestures', () => {
    const { config } = setup();
    expect(config.onStartShouldSetPanResponder?.(event, gesture(0))).toBe(false);
    expect(config.onMoveShouldSetPanResponder?.(event, gesture(0, 80))).toBe(false);
    expect(config.onMoveShouldSetPanResponder?.(event, gesture(30, 30))).toBe(false);
    expect(config.onMoveShouldSetPanResponder?.(event, gesture(16, 2))).toBe(true);
  });

  it('rechecks only after a full right swipe and snaps back', () => {
    const { config, spring, onRecheck, onDelete, tree } = setup();
    start(config, 20);
    move(config, 60);
    expect(textOf(tree)).toContain('Recheck');
    expect(textOf(tree)).not.toContain('Release');
    act(() => { config.onPanResponderRelease?.(event, gesture(60)); });
    expect(onRecheck).not.toHaveBeenCalled();
    expect(spring).toHaveBeenCalled();

    start(config, 20);
    move(config, SWIPE_ARM_DISTANCE);
    expect(textOf(tree)).toContain('Release');
    act(() => { config.onPanResponderRelease?.(event, gesture(SWIPE_ARM_DISTANCE)); });
    expect(onRecheck).toHaveBeenCalledTimes(1);
    expect(onDelete).not.toHaveBeenCalled();
  });

  it('removes only after a full left swipe', () => {
    const { config, onRecheck, onDelete, tree } = setup();
    start(config, -20);
    move(config, -60);
    expect(textOf(tree)).toContain('Remove');
    act(() => { config.onPanResponderRelease?.(event, gesture(-60)); });
    expect(onDelete).not.toHaveBeenCalled();

    start(config, -20);
    move(config, -SWIPE_ARM_DISTANCE);
    expect(textOf(tree)).toContain('Release');
    act(() => { config.onPanResponderRelease?.(event, gesture(-SWIPE_ARM_DISTANCE)); });
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(onRecheck).not.toHaveBeenCalled();
  });

  it('keeps direction locked and cancels on termination', () => {
    const { config, onRecheck, onDelete } = setup();
    start(config, 20);
    move(config, -SWIPE_ARM_DISTANCE);
    act(() => { config.onPanResponderRelease?.(event, gesture(-SWIPE_ARM_DISTANCE)); });
    expect(onRecheck).not.toHaveBeenCalled();
    expect(onDelete).not.toHaveBeenCalled();

    start(config, -20);
    move(config, -SWIPE_ARM_DISTANCE);
    act(() => { config.onPanResponderTerminate?.(event, gesture(-SWIPE_ARM_DISTANCE)); });
    expect(onDelete).not.toHaveBeenCalled();
    expect(config.onPanResponderTerminationRequest?.()).toBe(false);
  });

  it('blocks recheck while checking, while check-all runs, and when disabled', () => {
    const checking = setup({ checking: true });
    start(checking.config, 20);
    move(checking.config, SWIPE_ARM_DISTANCE);
    expect(textOf(checking.tree)).toContain('Checking');
    act(() => { checking.config.onPanResponderRelease?.(event, gesture(SWIPE_ARM_DISTANCE)); });
    expect(checking.onRecheck).not.toHaveBeenCalled();

    const blocked = setup({ recheckBlocked: true });
    start(blocked.config, 20);
    move(blocked.config, SWIPE_ARM_DISTANCE);
    expect(textOf(blocked.tree)).toContain('Checking all');
    act(() => { blocked.config.onPanResponderRelease?.(event, gesture(SWIPE_ARM_DISTANCE)); });
    expect(blocked.onRecheck).not.toHaveBeenCalled();

    const disabled = setup({ disabled: true });
    expect(disabled.config.onMoveShouldSetPanResponder?.(event, gesture(20))).toBe(false);
  });

  it('allows removal while a recheck is in progress and hides transient panes from accessibility', () => {
    const { config, onDelete, tree } = setup({ checking: true });
    start(config, -20);
    move(config, -SWIPE_ARM_DISTANCE);
    const pane = tree.root.findAllByProps({ testID: 'swipe-delete-pane-1' })[0];
    expect(pane).toBeDefined();
    expect(pane.props.accessible).toBe(false);
    expect(pane.props.importantForAccessibility).toBe('no-hide-descendants');
    act(() => { config.onPanResponderRelease?.(event, gesture(-SWIPE_ARM_DISTANCE)); });
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it('cancels an active swipe if a second touch joins mid-gesture', () => {
    const { config, tree, onDelete, onRecheck } = setup();
    start(config, -20);
    move(config, -SWIPE_ARM_DISTANCE);
    expect(textOf(tree)).toContain('Release');

    act(() => {
      config.onPanResponderMove?.(
        { nativeEvent: { touches: [{ identifier: 1 }, { identifier: 2 }] } },
        gesture(-SWIPE_ARM_DISTANCE)
      );
    });
    expect(textOf(tree)).not.toContain('Release');
    act(() => { config.onPanResponderRelease?.(event, gesture(-SWIPE_ARM_DISTANCE)); });
    expect(onDelete).not.toHaveBeenCalled();
    expect(onRecheck).not.toHaveBeenCalled();
  });

  it('cancels an armed swipe if a second finger only touches down and lifts', () => {
    const { config, tree, onDelete } = setup();
    start(config, -20);
    move(config, -SWIPE_ARM_DISTANCE);
    expect(textOf(tree)).toContain('Release');

    act(() => {
      config.onPanResponderStart?.(
        { nativeEvent: { touches: [{ identifier: 1 }, { identifier: 2 }] } },
        gesture(-SWIPE_ARM_DISTANCE)
      );
    });
    expect(textOf(tree)).not.toContain('Release');
    act(() => { config.onPanResponderRelease?.(event, gesture(-SWIPE_ARM_DISTANCE)); });
    expect(onDelete).not.toHaveBeenCalled();
  });

  it('supports custom recheck labels for watched-list rows and string product ids', () => {
    const { config, tree, onRecheck } = setup({
      productId: 'sku-42',
      recheckLabel: 'Check list',
      checkingLabel: 'Checking list…',
      blockedLabel: 'Checking list…'
    });
    expect(tree.root.findAllByProps({ testID: 'watchlist-swipe-row-sku-42' }).length).toBeGreaterThan(0);
    start(config, 20);
    move(config, 40);
    expect(textOf(tree)).toContain('Check list');
    move(config, SWIPE_ARM_DISTANCE);
    expect(textOf(tree)).toContain('Release');
    act(() => { config.onPanResponderRelease?.(event, gesture(SWIPE_ARM_DISTANCE)); });
    expect(onRecheck).toHaveBeenCalledTimes(1);
  });
});
