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
  private static readonly checkIntervalMs = 24 * 60 * 60 * 1000;

  /**
   * Check now, then keep checking on a timer.
   */
  public start() {
    this.tryCheck();
    setInterval(() => this.tryCheck(), SeasonMonitor.checkIntervalMs);
  }

  private async tryCheck() {
    // A new season only matters to users who record retail.
    if (!ConfigService.getInstance().get<boolean>('recordRetail')) return;

    try {
      await this.check();
    } catch (error) {
      console.warn('[SeasonMonitor] Failed to check season', String(error));
    }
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
