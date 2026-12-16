import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { useExploreRequests } from '../useExploreRequests';

type Requests = ReturnType<typeof useExploreRequests>;
type Lease = ReturnType<Requests['begin']>;
const trees: renderer.ReactTestRenderer[] = [];

function renderRequests() {
  let current!: Requests;
  function Harness() {
    current = useExploreRequests();
    return null;
  }
  let tree!: renderer.ReactTestRenderer;
  act(() => { tree = renderer.create(<Harness />); });
  trees.push(tree);
  return { get current() { return current; } };
}

afterEach(() => {
  act(() => { for (const tree of trees.splice(0)) { tree.unmount(); } });
});

describe('Explore request ownership', () => {
  it('reserves the first feed load while leaving search idle', () => {
    const requests = renderRequests();

    expect(requests.current.feed).toEqual(expect.objectContaining({ phase: 'queued', intent: 'initial' }));
    expect(requests.current.search.phase).toBe('idle');
    expect(requests.current.isBusy('feed')).toBe(true);
    expect(requests.current.isBusy('search')).toBe(false);
  });

  it.each(['running', 'queued'] as const)('ignores every late callback from a superseded lease while newer work is %s', (phase) => {
    const requests = renderRequests();
    let old!: Lease;
    act(() => { old = requests.current.begin('feed', 'refresh'); });
    act(() => {
      if (phase === 'running') { requests.current.begin('feed', 'more'); }
      else { requests.current.queue('feed', 'more'); }
    });
    const currentState = requests.current.feed;
    const obsoleteCommit = jest.fn();

    act(() => {
      old.publish(obsoleteCommit);
      old.finish();
      old.fail('Obsolete request failed');
      old.cancel();
    });

    expect(old.isCurrent()).toBe(false);
    expect(obsoleteCommit).not.toHaveBeenCalled();
    expect(requests.current.feed).toEqual(currentState);
    expect(requests.current.feed).toEqual(expect.objectContaining({ phase, intent: 'more' }));
    expect(requests.current.isBusy('feed')).toBe(true);
  });

  it('reserves pagination synchronously so a second bottom event sees it before rerender', () => {
    const requests = renderRequests();
    let initial!: Lease;
    act(() => { initial = requests.current.begin('feed', 'initial'); });
    act(() => { initial.finish(); });
    expect(requests.current.isBusy('feed')).toBe(false);
    const handlersFromCurrentRender = requests.current;

    act(() => {
      handlersFromCurrentRender.queue('feed', 'more');
      expect(handlersFromCurrentRender.isBusy('feed')).toBe(true);
      expect(handlersFromCurrentRender.pendingIntent('feed')).toBe('more');
    });

    expect(requests.current.feed).toEqual(expect.objectContaining({ phase: 'queued', intent: 'more' }));
  });

  it('publishes cached results while keeping their revalidation running', () => {
    const requests = renderRequests();
    let lease!: Lease;
    let visibleProducts: string[] = [];
    act(() => { lease = requests.current.begin('feed', 'refresh'); });

    act(() => { lease.publish(() => { visibleProducts = ['Cached product']; }); });

    expect(visibleProducts).toEqual(['Cached product']);
    expect(requests.current.feed).toEqual(expect.objectContaining({ phase: 'running', published: true }));
    expect(requests.current.isBusy('feed')).toBe(true);
    act(() => { lease.finish(); });
    expect(requests.current.feed.phase).toBe('succeeded');
    expect(requests.current.isBusy('feed')).toBe(false);
  });

  it('settles a failed request and allows a later retry to publish successfully', () => {
    const requests = renderRequests();
    let failed!: Lease;
    let retry!: Lease;
    act(() => { failed = requests.current.begin('search', 'initial'); });
    act(() => { failed.fail('Search unavailable'); });

    expect(requests.current.search.phase).toBe('failed');
    expect(requests.current.isBusy('search')).toBe(false);
    const commit = jest.fn();
    act(() => {
      retry = requests.current.begin('search', 'refresh');
      retry.publish(commit);
      retry.finish();
    });

    expect(commit).toHaveBeenCalledTimes(1);
    expect(requests.current.search.phase).toBe('succeeded');
    expect(requests.current.isBusy('search')).toBe(false);
  });

  it('cancels feed work without releasing or invalidating the active search', () => {
    const requests = renderRequests();
    let feed!: Lease;
    let search!: Lease;
    act(() => {
      feed = requests.current.begin('feed', 'refresh');
      search = requests.current.begin('search', 'initial');
    });
    act(() => { requests.current.cancel('feed'); });

    expect(feed.isCurrent()).toBe(false);
    expect(search.isCurrent()).toBe(true);
    expect(requests.current.isBusy('feed')).toBe(false);
    expect(requests.current.isBusy('search')).toBe(true);
    const commit = jest.fn();
    act(() => { search.publish(commit); search.finish(); });
    expect(commit).toHaveBeenCalledTimes(1);
    expect(requests.current.search.phase).toBe('succeeded');
  });

  it('invalidates both channels on unmount so late callbacks cannot publish', () => {
    const requests = renderRequests();
    let feed!: Lease;
    let search!: Lease;
    act(() => {
      feed = requests.current.begin('feed', 'refresh');
      search = requests.current.begin('search', 'initial');
    });
    const tree = trees.pop()!;
    act(() => tree.unmount());
    const commit = jest.fn();

    feed.publish(commit);
    search.publish(commit);
    feed.finish();
    search.fail('Late failure');

    expect(feed.isCurrent()).toBe(false);
    expect(search.isCurrent()).toBe(false);
    expect(commit).not.toHaveBeenCalled();
  });
});
