import { useSyncExternalStore } from 'react';

/**
 * The playhead position, in seconds. It changes every frame during playback,
 * so it lives outside React state: only the components that show it
 * subscribe, rather than the whole dialog re-rendering at 60fps.
 */
export class Clock {
  private time = 0;

  private listeners = new Set<() => void>();

  public get = () => this.time;

  public set = (time: number) => {
    if (time === this.time) return;
    this.time = time;
    this.listeners.forEach((listener) => listener());
  };

  public subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
}

/**
 * Subscribe to something derived from the clock. Only re-renders when the
 * derived value changes, so derive something coarse (like which segment is
 * playing) where possible.
 */
export const useClock = <T>(clock: Clock, select: (time: number) => T): T =>
  useSyncExternalStore(clock.subscribe, () => select(clock.get()));

export const useClockTime = (clock: Clock) => useClock(clock, (t) => t);
