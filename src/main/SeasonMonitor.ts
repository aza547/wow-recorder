import CloudClient from 'storage/CloudClient';
import ConfigService from '../config/ConfigService';
import { send } from './main';

/**
 * Periodically checks the WCR API for the current retail season, and tells the
 * frontend when a new one has started so it can remind the user to update and
 * review their settings.
 *
 * The frontend writes the season to the config once the user dismisses the
 * reminder. That way it isn't lost if the app closes before they see it, for
 * example when minimized to the tray.
 */
export default class SeasonMonitor {
  /**
   * Wait this long after a successful check before checking again.
   */
  private static readonly checkIntervalMs = 24 * 60 * 60 * 1000;

  /**
   * Wait this long before trying again if a check failed, or wasn't relevant
   * to the user at the time.
   */
  private static readonly retryIntervalMs = 60 * 60 * 1000;

  constructor(private readonly isConfigValid: () => boolean) {}

  /**
   * Check now, then keep checking on a timer.
   */
  public async start() {
    let next = SeasonMonitor.retryIntervalMs;

    try {
      if (this.isRelevant()) {
        await this.check();
        next = SeasonMonitor.checkIntervalMs;
      }
    } catch (error) {
      console.warn('[SeasonMonitor] Failed to check season', String(error));
    }

    setTimeout(() => this.start(), next);
  }

  /**
   * A new season only matters to users who are set up to record retail.
   */
  private isRelevant() {
    const cfg = ConfigService.getInstance();
    return this.isConfigValid() && cfg.get<boolean>('recordRetail');
  }

  private async check() {
    const cfg = ConfigService.getInstance();
    const season = await CloudClient.getInstance().getCurrentRetailSeason();
    const previous = cfg.get<string>('latestSeasonKey');

    if (season.key === previous) {
      return;
    }

    if (!previous) {
      // First ever check, so we can't say that the season is new.
      console.info('[SeasonMonitor] Initialize season to', season.key);
      cfg.set('latestSeasonKey', season.key);
      return;
    }

    console.info('[SeasonMonitor] New season', season.key, 'was', previous);
    send('newSeasonStarted', season);
  }
}
