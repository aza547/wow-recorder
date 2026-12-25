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
 *
 * Retries sooner on failure to avoid an error case where the network is not
 * yet available right after app launch, and we don't want to rely on the app
 * running for 24 hours to the next check.
 */
export default class SeasonMonitor {
  private static readonly checkIntervalMs = 24 * 60 * 60 * 1000;
  private static readonly retryIntervalMs = 10 * 60 * 1000;

  public constructor() {
    this.check();
  }

  private schedule(ms: number) {
    setTimeout(() => this.check(), ms);
  }

  private async check() {
    const cfg = ConfigService.getInstance();
    const recordRetail = cfg.get<boolean>('recordRetail');

    if (!recordRetail) {
      console.info('[SeasonMonitor] Skipping check, not recording retail');
      this.schedule(SeasonMonitor.checkIntervalMs);
      return;
    }

    console.info('[SeasonMonitor] Running for retail season check');

    try {
      const current = await CloudClient.getInstance().getCurrentRetailSeason();
      const previous = cfg.get<string>('latestSeasonName');

      if (current !== previous) {
        console.info('[SeasonMonitor] New season', current, 'was', previous);
        send('newSeasonStarted', current);
      }

      this.schedule(SeasonMonitor.checkIntervalMs);
    } catch (error) {
      console.error('[SeasonMonitor] Failed to check season', String(error));
      this.schedule(SeasonMonitor.retryIntervalMs);
    }
  }
}
