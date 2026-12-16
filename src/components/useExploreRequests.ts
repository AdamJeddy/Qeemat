import { useCallback, useEffect, useRef, useState } from 'react';

type Channel = 'feed' | 'search';
type Intent = 'initial' | 'refresh' | 'more';
type RequestStatus =
  | { phase: 'idle'; id: number }
  | { phase: 'queued'; id: number; intent: Intent }
  | { phase: 'running'; id: number; intent: Intent; published: boolean }
  | { phase: 'succeeded'; id: number; intent: Intent }
  | { phase: 'failed'; id: number; intent: Intent; message: string };
type RequestState = RequestStatus & { revision: number };
type Requests = Record<Channel, RequestState>;

export type ExploreRequestLease = {
  isCurrent: () => boolean;
  publish: (commit: () => void) => void;
  finish: () => void;
  fail: (message: string) => void;
  cancel: () => void;
};

const INITIAL: Requests = { feed: { phase: 'queued', id: 0, intent: 'initial', revision: 0 }, search: { phase: 'idle', id: 0, revision: 0 } };

/** Each callback owns one run. Superseded work cannot publish or release a newer run. */
export function useExploreRequests() {
  const [state, setState] = useState(INITIAL);
  const current = useRef(INITIAL);
  const nextId = useRef(0);
  const mounted = useRef(true);
  const replace = useCallback((channel: Channel, request: RequestStatus) => {
    // Keep the reservation revision stable while its run publishes or settles.
    // Effects can consume a new reservation even when the scope itself is unchanged.
    const revision = request.phase === 'queued' ? request.id : current.current[channel].revision;
    current.current = { ...current.current, [channel]: { ...request, revision } };
    if (mounted.current) { setState(current.current); }
  }, []);
  const cancel = useCallback((channel: Channel) => {
    replace(channel, { phase: 'idle', id: ++nextId.current });
  }, [replace]);
  const queue = useCallback((channel: Channel, intent: Intent) => {
    replace(channel, { phase: 'queued', id: ++nextId.current, intent });
  }, [replace]);
  const isBusy = useCallback((channel: Channel) => {
    const phase = current.current[channel].phase;
    return phase === 'queued' || phase === 'running';
  }, []);
  const pendingIntent = useCallback((channel: Channel): Intent => {
    const request = current.current[channel];
    return request.phase === 'queued' ? request.intent : 'initial';
  }, []);
  const begin = useCallback((channel: Channel, intent: Intent): ExploreRequestLease => {
    const id = ++nextId.current;
    replace(channel, { phase: 'running', id, intent, published: false });
    const isCurrent = () => mounted.current && current.current[channel].id === id && current.current[channel].phase === 'running';
    return {
      isCurrent,
      publish: (commit) => {
        if (!isCurrent()) { return; }
        replace(channel, { phase: 'running', id, intent, published: true });
        commit();
      },
      finish: () => { if (isCurrent()) { replace(channel, { phase: 'succeeded', id, intent }); } },
      fail: (message) => { if (isCurrent()) { replace(channel, { phase: 'failed', id, intent, message }); } },
      cancel: () => { if (isCurrent()) { cancel(channel); } }
    };
  }, [cancel, replace]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  return { ...state, begin, queue, cancel, isBusy, pendingIntent };
}
