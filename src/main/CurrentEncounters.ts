import CloudClient from 'storage/CloudClient';
import {
  calibrationChamberEncounters,
  currentRetailEncounters,
} from './constants';

/**
 * Caches the list of current retail raid encounter IDs, fetched from the WCR
 * API so that a new tier doesn't require a client upgrade. The list compiled
 * into the client is used until (and if) a fetch succeeds.
 *
 * Fetching runs on its own timer, started by the retail log handler, so
 * checking an encounter never waits on or triggers a network request. The
 * timer counts from when each client started rather than a fixed time of
 * day, so requests are spread out across clients.
 *
 * Calibration chamber encounters are always treated as current. They are
 * compiled into the client rather than fetched, as they are not expected to
 * change.
 */
export default class CurrentEncounters {
  /**
   * Singleton instance.
   */
  private static instance: CurrentEncounters;

  /**
   * Singleton instance accessor.
   */
  public static getInstance() {
    if (!this.instance) this.instance = new this();
    return this.instance;
  }

  /**
   * Wait this long after a successful fetch before fetching again.
   */
  private static readonly refreshIntervalMs = 24 * 60 * 60 * 1000;

  /**
   * Wait this long after a failed fetch before trying again.
   */
  private static readonly retryIntervalMs = 60 * 60 * 1000;

  private encounters = new Set<number>(currentRetailEncounters);

  private static readonly calibrationChamber = new Set<number>(
    calibrationChamberEncounters,
  );

  /**
   * Whether the refresh timer has been started. Guards against starting it
   * twice, as the retail log handler is recreated on reconfigure.
   */
  private started = false;

  private constructor() {}

  /**
   * Fetch the list now, then keep it refreshed on a timer. Does nothing if
   * already started.
   */
  public startRefreshTimer() {
    if (this.started) return;
    this.started = true;
    this.refresh();
  }

  /**
   * Check if an encounter is part of current retail content, using the cached
   * list, or is a calibration chamber encounter.
   */
  public isCurrent(encounterID: number): boolean {
    return (
      this.encounters.has(encounterID) ||
      CurrentEncounters.calibrationChamber.has(encounterID)
    );
  }

  /**
   * Fetch the list from the API and schedule the next fetch. On failure the
   * existing list is kept.
   */
  private async refresh() {
    let next = CurrentEncounters.refreshIntervalMs;

    try {
      const ids = await CloudClient.getInstance().getCurrentRetailEncounters();
      this.encounters = new Set(ids);
    } catch (error) {
      next = CurrentEncounters.retryIntervalMs;

      console.warn(
        '[CurrentEncounters] Failed to fetch, keeping existing list',
        String(error),
      );
    }

    setTimeout(() => this.refresh(), next);
  }
}
