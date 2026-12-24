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

  public start() {
    this.check();
    setInterval(() => this.check(), SeasonMonitor.checkIntervalMs);
  }

  private async check() {
    const cfg = ConfigService.getInstance();
    const recordRetail = cfg.get<boolean>('recordRetail');

    if (!recordRetail) {
      console.info('[SeasonMonitor] Skipping check, not recording retail');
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
    } catch (error) {
      console.error('[SeasonMonitor] Failed to check season', String(error));
    }
  }
}
