import { FSWatcher } from 'fs';
import path from 'path';
import { setTimeout as sleep } from 'timers/promises';
import { ipcMain, powerMonitor } from 'electron';
import { uIOhook, UiohookKeyboardEvent } from 'uiohook-napi';
import EraLogHandler from '../parsing/EraLogHandler';
import {
  buildClipMetadata,
  checkAdvancedCombatLogging,
  getOBSFormattedDate,
  isConfiguredHotKey,
  nextKeyPressPromise,
  nextMousePressPromise,
  pushActivityStatus,
  resetInstantReplayState,
  refreshInstantReplayState,
  rendererVideoToMetadata,
  resetActivityStatus,
  getMostRecentCombatLogModifiedTime,
  startWatchingConfigWtf,
  redactSignedUrls,
  exists,
  pauseErrorReports,
  resumeErrorReports,
} from './util';
import { VideoCategory } from '../types/VideoCategory';
import Poller from '../utils/Poller';
import ClassicLogHandler from '../parsing/ClassicLogHandler';
import RetailLogHandler from '../parsing/RetailLogHandler';
import Recorder from './Recorder';
import ConfigService from '../config/ConfigService';
import {
  RecStatus,
  VideoQueueItem,
  MicStatus,
  WowProcessEvent,
  BaseConfig,
  CombatLoggingStatus,
  KillVideoQueueItem,
  RendererVideo,
  KillVideoSegment,
  KillVideoAudio,
  KillVideoSong,
  CombatLogPathStatus,
  Flavour,
} from './types';
import {
  getObsVideoConfig,
  getObsAudioConfig,
  getOverlayConfig,
  getBaseConfig,
  validateBaseConfig,
} from '../utils/configUtils';
import { ERecordingState } from './obsEnums';
import { killVideoMusicExtensions } from './constants';
import {
  runClassicRecordingTest,
  runForeverRecordingTest,
  runRetailRecordingTest,
} from '../utils/testButtonUtils';
import VideoProcessQueue from './VideoProcessQueue';
import { getAudioPeaks } from './audioPeaks';
import LogHandler from 'parsing/LogHandler';
import { PTTKeyPressEvent } from 'types/KeyTypesUIOHook';
import { send } from './main';
import DiskClient from 'storage/DiskClient';
import ForeverLogHandler from 'parsing/ForeverLogHandler';
import { log } from 'console';
import { isLinux, setAutostart } from './platform';

/**
 * Manager class.
 */
export default class Manager {
  /**
   * Quick references to a bunch of singletons.
   */
  private poller = Poller.getInstance();
  private recorder = Recorder.getInstance();
  private cfg = ConfigService.getInstance();

  /**
   * Log handlers.
   */
  private retailLogHandler: RetailLogHandler | undefined;
  private retailPtrLogHandler: RetailLogHandler | undefined;
  private classicLogHandler: ClassicLogHandler | undefined;
  private classicPtrLogHandler: ClassicLogHandler | undefined;
  private eraLogHandler: EraLogHandler | undefined;
  private foreverLogHandler: ForeverLogHandler | undefined;

  /**
   * If the config is valid or not.
   */
  private configValid = false;

  /**
   * The config message, typically used to show the user why their config is
   * invalid.
   */
  private configMessage = '';

  /**
   * If we are in the middle of a reconfigure or not.
   */
  private reconfiguring = false;

  /**
   * Timer for debouncing the redrawn. Because of the redraw delay, interacting with
   * controls that trigger redraws multiple times very quickly can trigger undefined behavior.
   */
  private redrawPreviewTimer: ReturnType<typeof setTimeout> | null = null;

  private wowStartCount = 0;

  /**
   * If the audio settings are open or not. We want the audio devices to
   * be attached to power the volmeters in the case they are on display,
   * even if WoW is closed. But we want the audio devices disconnected if
   * both the settings and WoW are closed to allow Windows to naturally sleep.
   */
  private audioSettingsOpen = false;

  /**
   * It's confusing if you try to change the hotkey to something similar and
   * it starts a recording mid changing it, so set this to true while doing so.
   */
  private hotKeysDisabled = false;

  /**
   * File watchers for Config.wtf files, used to detect changes to
   * the advanced combat logging setting.
   */
  private configWtfWatchers: FSWatcher[] = [];

  /**
   * Cached advanced logging status per flavour, pushed to the frontend.
   */
  private combatLoggingStatus: CombatLoggingStatus = {
    retail: { advanced: true, latestLogAgeMs: -1 },
    classic: { advanced: true, latestLogAgeMs: -1 },
    era: { advanced: true, latestLogAgeMs: -1 },
    retailPtr: { advanced: true, latestLogAgeMs: -1 },
    classicPtr: { advanced: true, latestLogAgeMs: -1 },
    forever: { advanced: true, latestLogAgeMs: -1 },
  };

  /**
   * Constructor.
   */
  constructor() {
    console.info('[Manager] Creating manager');
    this.setupListeners();

    this.recorder.on('state-change', () => {
      setTimeout(() => this.refreshStatus(), 0);
    });

    this.poller
      .on(WowProcessEvent.STARTED, () => this.onWowStarted())
      .on(WowProcessEvent.STOPPED, () => this.onWowStopped());
  }

  /**
   * Run the startup configuration. Run once, on startup.
   */
  public async startup() {
    console.info('[Manager] Starting up');
    this.reconfiguring = true;
    let success = false;

    try {
      // This can fail.
      await this.configureBase(true);
      success = true;
    } catch (error) {
      console.error('[Manager] Failed to configure base on startup', error);
      this.setConfigInvalid(String(error));
    }

    // This stuff should never fail, and doesn't rely on the previous step
    // succeeding. We still want to apply as much as we can.
    await this.configureObsVideo();
    await this.configureObsAudio();
    await this.configureObsOverlay();

    if (success) {
      this.setConfigValid();
      this.poller.start();
      await this.watchConfigWtfFiles();
      await this.refreshCombatLoggingStatus();
    }

    this.reconfiguring = false;
  }

  /**
   * Reconfigure the base settings. This exists because we need the recorder
   * to be stopped to do this, and because the user can input invalid settings
   * which we want to catch.
   *
   * Be careful how you call this. While JavaScript is single-threaded, async
   * calls can overlap and cause race conditions. Do not run this concurrently.
   */
  public async reconfigureBase() {
    console.info('[Manager] Reconfiguring base');

    // Stop the poller for the duration of the reconfiguration. We don't want
    // it triggering any events and possibly restarting recording while here.
    const wowWasRunning = this.poller.isWowRunning();
    this.poller.stop();

    // The recording must be stopped to do this.
    await this.recorder.forceStop(true);

    if (wowWasRunning) {
      // Stopping the poller means we won't get a stopped event, so detach
      // here. This is all reattached when the poller restarts.
      this.recorder.clearFindWindowInterval();
      this.recorder.removeAudioSources();
    }

    this.reconfiguring = true;
    this.refreshStatus();
    let success = false;

    try {
      await this.configureBase(false);
      success = true;
    } catch (error) {
      console.error('[Manager] Failed to configure base on startup', error);
      this.setConfigInvalid(String(error));
    }

    if (success) {
      this.setConfigValid();
      this.poller.start();
    }

    // We're done, now make sure we refresh the frontend.
    this.reconfiguring = false;
    this.refreshStatus();

    // ...and for the disk client too.
    await DiskClient.getInstance().refreshStatus();
    await DiskClient.getInstance().refreshVideos();

    await this.watchConfigWtfFiles();
    await this.refreshCombatLoggingStatus();
  }

  /**
   * Configure the base config.
   */
  private async configureBase(startup: boolean) {
    const config = getBaseConfig(this.cfg);
    await validateBaseConfig(config);
    await this.applyBaseConfig(config, startup);
  }

  /**
   * Force a recording to stop regardless of the scenario.
   */
  public async forceStop() {
    if (!LogHandler.activity) {
      console.info('[Manager] No activity to force end');
      return;
    }

    console.info('[Manager] Force ending activity');
    LogHandler.forceEndActivity();
  }

  /**
   * Run a test for the given flavour of WoW. The category is only used for
   * retail, as the only classic test is a 2v2 and the only Forever one a raid.
   */
  public test(flavour: Flavour, category: VideoCategory, endTest: boolean) {
    if (flavour === Flavour.Retail) {
      const retail = this.retailLogHandler || this.retailPtrLogHandler;

      if (retail) {
        console.info('[Manager] Running retail test');
        runRetailRecordingTest(category, retail.combatLogWatcher, endTest);
        return;
      }
    }

    if (flavour === Flavour.Classic) {
      const classic = this.classicLogHandler || this.classicPtrLogHandler;

      if (classic) {
        console.info('[Manager] Running classic test');
        runClassicRecordingTest(classic.combatLogWatcher, endTest);
        return;
      }
    }

    if (flavour === Flavour.Forever && this.foreverLogHandler) {
      console.info('[Manager] Running forever test');
      runForeverRecordingTest(this.foreverLogHandler.combatLogWatcher, endTest);
      return;
    }

    console.warn('[Manager] Unable to run a test for', flavour);
  }

  /**
   * Set member variables to reflect the config being valid.
   */
  private setConfigValid() {
    this.configValid = true;
    this.configMessage = '';
    this.refreshStatus();
  }

  /**
   * Set member variables to reflect the config being invalid.
   */
  private setConfigInvalid(reason: string) {
    this.configValid = false;
    this.configMessage = reason;
    this.refreshStatus();
  }

  /**
   * Refresh the recorder and mic status icons in the UI. This is the only
   * place that this should be done from to avoid any status icon confusion.
   */
  public refreshStatus() {
    if (this.reconfiguring) {
      this.refreshRecStatus(RecStatus.Reconfiguring);
      return;
    }

    if (!this.configValid) {
      this.refreshRecStatus(
        RecStatus.InvalidConfig,
        String(this.configMessage),
      );
      return;
    }

    const inOverrun = LogHandler.overrunning;

    if (inOverrun) {
      this.refreshRecStatus(RecStatus.Overrunning);
    } else if (LogHandler.activity) {
      this.refreshRecStatus(RecStatus.Recording);
    } else if (this.recorder.obsState === ERecordingState.Recording) {
      this.refreshRecStatus(RecStatus.ReadyToRecord);
    } else if (this.recorder.obsState === ERecordingState.None) {
      this.refreshRecStatus(RecStatus.WaitingForWoW);
    }

    this.refreshMicStatus(this.recorder.obsMicState);
    this.redrawPreview();

    if (LogHandler.activity) {
      refreshInstantReplayState(LogHandler.activity);
    } else if (!inOverrun) {
      resetInstantReplayState();
    }
  }

  private getManualRecordFlavour(): Flavour | null {
    const flavour = this.poller.getFlavor();

    if (!flavour) {
      console.warn('[Manager] WoW not running for manual recording');
      return null;
    }

    if (this.recorder.obsState !== ERecordingState.Recording) {
      console.warn('[Manager] Recorder not ready for manual recording');
      return null;
    }

    return flavour;
  }

  public async refreshCombatLoggingStatus() {
    const recordRetail = this.cfg.get<boolean>('recordRetail');
    const retailLogPath = this.cfg.get<string>('retailLogPath');

    const recordClassic = this.cfg.get<boolean>('recordClassic');
    const classicLogPath = this.cfg.get<string>('classicLogPath');

    const recordEra = this.cfg.get<boolean>('recordEra');
    const eraLogPath = this.cfg.get<string>('eraLogPath');

    const recordRetailPtr = this.cfg.get<boolean>('recordRetailPtr');
    const retailPtrLogPath = this.cfg.get<string>('retailPtrLogPath');

    const recordClassicPtr = this.cfg.get<boolean>('recordClassicPtr');
    const classicPtrLogPath = this.cfg.get<string>('classicPtrLogPath');

    const recordForever = this.cfg.get<boolean>('recordForever');
    const foreverLogPath = this.cfg.get<string>('foreverLogPath');

    const retail: CombatLogPathStatus = {
      latestLogAgeMs: recordRetail
        ? await getMostRecentCombatLogModifiedTime(retailLogPath)
        : -1,
      advanced:
        !recordRetail || (await checkAdvancedCombatLogging(retailLogPath)),
    };

    const classic: CombatLogPathStatus = {
      latestLogAgeMs: recordClassic
        ? await getMostRecentCombatLogModifiedTime(classicLogPath)
        : -1,
      advanced:
        !recordClassic || (await checkAdvancedCombatLogging(classicLogPath)),
    };

    const era: CombatLogPathStatus = {
      latestLogAgeMs: recordEra
        ? await getMostRecentCombatLogModifiedTime(eraLogPath)
        : -1,
      advanced: !recordEra || (await checkAdvancedCombatLogging(eraLogPath)),
    };

    const retailPtr: CombatLogPathStatus = {
      latestLogAgeMs: recordRetailPtr
        ? await getMostRecentCombatLogModifiedTime(retailPtrLogPath)
        : -1,
      advanced:
        !recordRetailPtr ||
        (await checkAdvancedCombatLogging(retailPtrLogPath)),
    };

    const classicPtr: CombatLogPathStatus = {
      latestLogAgeMs: recordClassicPtr
        ? await getMostRecentCombatLogModifiedTime(classicPtrLogPath)
        : -1,
      advanced:
        !recordClassicPtr ||
        (await checkAdvancedCombatLogging(classicPtrLogPath)),
    };

    const forever: CombatLogPathStatus = {
      latestLogAgeMs: recordForever
        ? await getMostRecentCombatLogModifiedTime(foreverLogPath)
        : -1,
      advanced:
        !recordForever || (await checkAdvancedCombatLogging(foreverLogPath)),
    };

    this.combatLoggingStatus = {
      retail,
      classic,
      era,
      retailPtr,
      classicPtr,
      forever,
    };

    console.info(
      '[Manager] Combat logging status is',
      this.combatLoggingStatus,
    );

    this.pushCombatLoggingStatus();
  }

  private async checkAdvancedCombatLoggingForGameType(
    key: keyof CombatLoggingStatus,
  ) {
    if (key === 'retail') {
      const recordRetail = this.cfg.get<boolean>('recordRetail');
      const retailLogPath = this.cfg.get<string>('retailLogPath');

      const enabled = recordRetail
        ? await checkAdvancedCombatLogging(retailLogPath)
        : false;

      if (this.combatLoggingStatus.retail.advanced !== enabled) {
        console.info('[Manager] Advanced logging status changed', key, enabled);
        this.combatLoggingStatus.retail.advanced = enabled;
        this.pushCombatLoggingStatus();
      }
    } else if (key === 'classic') {
      const recordClassic = this.cfg.get<boolean>('recordClassic');
      const classicLogPath = this.cfg.get<string>('classicLogPath');

      const enabled = recordClassic
        ? await checkAdvancedCombatLogging(classicLogPath)
        : false;

      if (this.combatLoggingStatus.classic.advanced !== enabled) {
        console.info('[Manager] Advanced logging status changed', key, enabled);
        this.combatLoggingStatus.classic.advanced = enabled;
        this.pushCombatLoggingStatus();
      }
    } else if (key === 'era') {
      const recordEra = this.cfg.get<boolean>('recordEra');
      const eraLogPath = this.cfg.get<string>('eraLogPath');

      const enabled = recordEra
        ? await checkAdvancedCombatLogging(eraLogPath)
        : false;

      if (this.combatLoggingStatus.era.advanced !== enabled) {
        console.info('[Manager] Advanced logging status changed', key, enabled);
        this.combatLoggingStatus.era.advanced = enabled;
        this.pushCombatLoggingStatus();
      }
    } else if (key === 'retailPtr') {
      const recordRetailPtr = this.cfg.get<boolean>('recordRetailPtr');
      const retailPtrLogPath = this.cfg.get<string>('retailPtrLogPath');

      const enabled = recordRetailPtr
        ? await checkAdvancedCombatLogging(retailPtrLogPath)
        : false;

      if (this.combatLoggingStatus.retailPtr.advanced !== enabled) {
        console.info('[Manager] Advanced logging status changed', key, enabled);
        this.combatLoggingStatus.retailPtr.advanced = enabled;
        this.pushCombatLoggingStatus();
      }
    } else if (key === 'classicPtr') {
      const recordClassicPtr = this.cfg.get<boolean>('recordClassicPtr');
      const classicPtrLogPath = this.cfg.get<string>('classicPtrLogPath');

      const enabled = recordClassicPtr
        ? await checkAdvancedCombatLogging(classicPtrLogPath)
        : false;

      if (this.combatLoggingStatus.classicPtr.advanced !== enabled) {
        console.info('[Manager] Advanced logging status changed', key, enabled);
        this.combatLoggingStatus.classicPtr.advanced = enabled;
        this.pushCombatLoggingStatus();
      }
    } else if (key === 'forever') {
      const recordForever = this.cfg.get<boolean>('recordForever');
      const foreverLogPath = this.cfg.get<string>('foreverLogPath');

      const enabled = recordForever
        ? await checkAdvancedCombatLogging(foreverLogPath)
        : false;

      if (this.combatLoggingStatus.forever.advanced !== enabled) {
        console.info('[Manager] Advanced logging status changed', key, enabled);
        this.combatLoggingStatus.forever.advanced = enabled;
        this.pushCombatLoggingStatus();
      }
    } else {
      console.error('[Manager] Invalid combat logging status key', key);
      throw new Error('Invalid combat logging status key');
    }
  }

  /**
   * Push the cached combat logging status to the frontend.
   */
  public pushCombatLoggingStatus() {
    send('updateCombatLoggingStatus', this.combatLoggingStatus);
  }

  /**
   * Watch Config.wtf files for changes so the advanced logging status
   * updates reactively when the user toggles the setting in WoW.
   */
  private watchConfigWtfFiles() {
    console.info('[Manager] Close any existing Config.wtf file watchers');
    this.configWtfWatchers.forEach((w) => w.close());
    this.configWtfWatchers = [];

    const recordRetail = this.cfg.get<boolean>('recordRetail');
    const recordClassic = this.cfg.get<boolean>('recordClassic');
    const recordEra = this.cfg.get<boolean>('recordEra');
    const recordRetailPtr = this.cfg.get<boolean>('recordRetailPtr');
    const recordClassicPtr = this.cfg.get<boolean>('recordClassicPtr');
    const recordForever = this.cfg.get<boolean>('recordForever');

    if (recordRetail) {
      const logPath = this.cfg.get<string>('retailLogPath');
      const key: keyof CombatLoggingStatus = 'retail';

      const watcher = startWatchingConfigWtf(logPath, () => {
        this.checkAdvancedCombatLoggingForGameType(key);
      });

      if (watcher) {
        console.info('[Manager] Watching Config.wtf for', key, logPath);
        this.configWtfWatchers.push(watcher);
      }
    }

    if (recordClassic) {
      const logPath = this.cfg.get<string>('classicLogPath');
      const key: keyof CombatLoggingStatus = 'classic';

      const watcher = startWatchingConfigWtf(logPath, () => {
        this.checkAdvancedCombatLoggingForGameType(key);
      });

      if (watcher) {
        console.info('[Manager] Watching Config.wtf for', key, logPath);
        this.configWtfWatchers.push(watcher);
      }
    }

    if (recordEra) {
      const logPath = this.cfg.get<string>('eraLogPath');
      const key: keyof CombatLoggingStatus = 'era';

      const watcher = startWatchingConfigWtf(logPath, () => {
        this.checkAdvancedCombatLoggingForGameType(key);
      });

      if (watcher) {
        console.info('[Manager] Watching Config.wtf for', key, logPath);
        this.configWtfWatchers.push(watcher);
      }
    }

    if (recordRetailPtr) {
      const logPath = this.cfg.get<string>('retailPtrLogPath');
      const key: keyof CombatLoggingStatus = 'retailPtr';

      const watcher = startWatchingConfigWtf(logPath, () => {
        this.checkAdvancedCombatLoggingForGameType(key);
      });

      if (watcher) {
        console.info('[Manager] Watching Config.wtf for', key, logPath);
        this.configWtfWatchers.push(watcher);
      }
    }

    if (recordClassicPtr) {
      const logPath = this.cfg.get<string>('classicPtrLogPath');
      const key: keyof CombatLoggingStatus = 'classicPtr';

      const watcher = startWatchingConfigWtf(logPath, () => {
        this.checkAdvancedCombatLoggingForGameType(key);
      });

      if (watcher) {
        console.info('[Manager] Watching Config.wtf for', key, logPath);
        this.configWtfWatchers.push(watcher);
      }
    }

    if (recordForever) {
      const logPath = this.cfg.get<string>('foreverLogPath');
      const key: keyof CombatLoggingStatus = 'forever';

      const watcher = startWatchingConfigWtf(logPath, () => {
        this.checkAdvancedCombatLoggingForGameType(key);
      });

      if (watcher) {
        console.info('[Manager] Watching Config.wtf for', key, logPath);
        this.configWtfWatchers.push(watcher);
      }
    }
  }

  /**
   * Send a message to the frontend to update the recorder status icon.
   */
  private refreshRecStatus(status: RecStatus, msg = '') {
    send('updateRecStatus', status, msg);

    if (LogHandler.activity && status === RecStatus.Recording) {
      pushActivityStatus(LogHandler.activity);
    } else {
      resetActivityStatus();
    }
  }

  /**
   * Send a message to the frontend to update the mic status icon.
   */
  private refreshMicStatus(status: MicStatus) {
    send('updateMicStatus', status);
  }

  /**
   * Trigger the frontend to redraw the preview if it's open.
   */
  private redrawPreview() {
    // cancel any pending redraws to debounce
    if (this.redrawPreviewTimer) {
      clearTimeout(this.redrawPreviewTimer);
    }

    // Really don't understand the need for the timeout here but it sometimes
    // gets stale data otherwise. A caching thing in libobs maybe? Noobs will
    // send a source signal to the recorder if the size of sources change, but
    // for other changes we need to manually trigger a redraw.
    this.redrawPreviewTimer = setTimeout(() => {
      send('redrawPreview');
      this.redrawPreviewTimer = null;
    }, 100);
  }

  /**
   * Called when the WoW process is detected, which may be either on launch
   * of the App if WoW is open, or the user has genuinely opened WoW. Attaches
   * the audio sources and starts the buffer recording.
   */
  private async onWowStarted() {
    console.info('[Manager] Detected WoW is running');
    if (isLinux) {
      // Wait for the DE to map a window for wow. Without this, pipewire
      // rejects the restore token and triggers the portal. This applies
      // both when wow was already running at app launch and when the user
      // starts wow after the app is already running.
      this.wowStartCount++;
      const startCount = this.wowStartCount;
      await sleep(10_000);

      if (!this.poller.isWowRunning() || startCount !== this.wowStartCount) {
        console.info('[Manager] Ignoring stale WoW start');
        return;
      }

      const videoConfig = getObsVideoConfig(this.cfg);
      await this.recorder.configureVideoSources(videoConfig);
    } else {
      this.recorder.attachCaptureSource();
    }

    const audioConfig = getObsAudioConfig(this.cfg);
    this.recorder.configureAudioSources(audioConfig);

    try {
      await this.recorder.startBuffer();
    } catch (error) {
      console.error('[Manager] OBS failed to record when WoW started', error);
    }
  }

  /**
   * Called when the WoW process is detected to have exited. Ends any
   * recording that is still ongoing. We detach audio sources here to
   * allow Windows to go to sleep with WCR running.
   */
  private async onWowStopped() {
    console.info('[Manager] Detected WoW not running');
    const inActivity = Boolean(LogHandler.activity);

    if (inActivity) {
      console.info('[Manager] Force ending activity');
      LogHandler.forceEndActivity();
    } else {
      await this.recorder.forceStop(true);
    }

    this.recorder.clearFindWindowInterval();

    if (!this.audioSettingsOpen) {
      // Only remove the audio sources if the audio settings window is not open.
      // We want to keep them attached to show the volmeter bars if it is.
      this.recorder.removeAudioSources();
    }
  }

  /**
   * Configure the base OBS config. We need to stop the recording to do this.
   */
  private async applyBaseConfig(config: BaseConfig, startup: boolean) {
    await this.recorder.configureBase(config, startup);

    LogHandler.activity = undefined;
    LogHandler.overrunning = false;
    LogHandler.setStateChangeCallback(() => this.refreshStatus());

    if (!startup) {
      console.info('[Manager] Not startup, so reset log handlers');

      const logHandlers = [
        this.retailLogHandler,
        this.retailPtrLogHandler,
        this.classicLogHandler,
        this.classicPtrLogHandler,
        this.eraLogHandler,
        this.foreverLogHandler,
      ];

      logHandlers
        .filter((lh) => lh !== undefined)
        .forEach((lh) => lh.destroy());

      this.retailLogHandler = undefined;
      this.retailPtrLogHandler = undefined;
      this.classicLogHandler = undefined;
      this.classicPtrLogHandler = undefined;
      this.eraLogHandler = undefined;
      this.foreverLogHandler = undefined;
    }

    if (config.recordRetail) {
      console.info('[Manager] Creating retail log handler');
      this.retailLogHandler = new RetailLogHandler(config.retailLogPath);
    }

    if (config.recordClassic) {
      console.info('[Manager] Creating classic log handler');
      this.classicLogHandler = new ClassicLogHandler(config.classicLogPath);
    }

    if (config.recordClassicPtr) {
      console.info('[Manager] Creating classic ptr log handler');
      this.classicPtrLogHandler = new ClassicLogHandler(
        config.classicPtrLogPath,
      );
    }

    if (config.recordEra) {
      console.info('[Manager] Creating era log handler');
      this.eraLogHandler = new EraLogHandler(config.eraLogPath);
    }

    if (config.recordRetailPtr) {
      console.info('[Manager] Creating retail ptr log handler');
      this.retailPtrLogHandler = new RetailLogHandler(config.retailPtrLogPath);
      this.retailPtrLogHandler.setIsPtr();
    }

    if (config.recordForever) {
      console.info('[Manager] Creating forever log handler');
      this.foreverLogHandler = new ForeverLogHandler(config.foreverLogPath);
    }
  }

  /**
   * Configure video settings in OBS. This can all be changed live.
   */
  private async configureObsVideo() {
    const isWowRunning = this.poller.isWowRunning();

    // on linux, the wow window needs to exist, otherwise we'll trigger the pipewire portal
    // due to the window assocaited with the restore token not existing
    if (isLinux && !isWowRunning) {
      console.info("[Manager] Won't configure video sources, WoW not running");
      return;
    }

    const config = getObsVideoConfig(this.cfg);
    await this.recorder.configureVideoSources(config);
  }

  /**
   * Configure audio settings in OBS. This can all be changed live.
   */
  private configureObsAudio() {
    const isWowRunning = this.poller.isWowRunning();
    const shouldConfigure = isWowRunning || this.audioSettingsOpen;

    if (!shouldConfigure) {
      console.info("[Manager] Won't configure audio sources, WoW not running");
      return;
    }

    const config = getObsAudioConfig(this.cfg);
    this.recorder.configureAudioSources(config);
  }

  /**
   * Configure chat overlay in OBS. This can all be changed live.
   */
  private configureObsOverlay() {
    const config = getOverlayConfig(this.cfg);
    this.recorder.configureOverlayImageSource(config);
  }

  /**
   * Setup event listeneres the app relies on.
   */
  private setupListeners() {
    // Config change listener we use to tweak the app settings in the OS env if
    // the user enables/disables run on start-up.
    this.cfg.on('change', (key: string, value: unknown) => {
      if (key === 'startUp') {
        const isStartUp = value === true;
        console.info('[Main] OS level set start-up behaviour:', isStartUp);

        setAutostart(isStartUp);
      }
    });

    // Test listener, to enable the test dialog to start a test.
    ipcMain.on('test', (_event, args) => {
      const flavour = args[0] as Flavour;
      const testCategory = args[1] as VideoCategory;
      const endTest = Boolean(args[2]);
      this.test(flavour, testCategory, endTest);
    });

    // Clipping listener.
    ipcMain.on(
      'clip',
      async (
        _event,
        video: RendererVideo,
        offset: number,
        duration: number,
      ) => {
        console.info(
          '[Manager] Clip request received with args',
          video.videoSource,
          offset,
          duration,
        );

        const sourceMetadata = rendererVideoToMetadata({ ...video });
        const now = new Date();

        const clipMetadata = buildClipMetadata(
          sourceMetadata,
          duration,
          now,
          offset,
          video.videoName,
        );

        const clipQueueItem: VideoQueueItem = {
          name: video.videoName,
          source: video.videoSource,
          suffix: `Clipped at ${getOBSFormattedDate(now)}`,
          offset,
          duration,
          clip: true,
          metadata: clipMetadata,
        };

        VideoProcessQueue.getInstance().queueVideo(clipQueueItem);
      },
    );

    ipcMain.on(
      'createKillVideo',
      async (
        _event,
        width: number,
        height: number,
        fps: number,
        segments: KillVideoSegment[],
        audio: KillVideoAudio,
      ) => {
        console.info(
          '[Manager] Creating kill video with settings:',
          `${width}x${height} at ${fps} fps`,
        );

        if (segments.length < 1) {
          console.warn('[Manager] No videos for kill video');
          return;
        }

        console.info(
          '[Manager] Have segments for kill video',
          segments.map((seg) => ({
            videoName: seg.video.videoName,
            videoSource: redactSignedUrls(seg.video.videoSource),
            cloud: seg.video.cloud,
            start: seg.start,
            stop: seg.stop,
          })),
        );

        const songs: KillVideoSong[] = [];

        for (const song of audio.songs) {
          const ext = path.extname(song.path).toLowerCase();

          const valid =
            killVideoMusicExtensions.includes(ext) &&
            song.songStop > song.songStart &&
            (await exists(song.path));

          if (valid) {
            songs.push(song);
          } else {
            console.warn('[Manager] Ignoring invalid kill video song', song);
          }
        }

        console.info('[Manager] Have audio settings for kill video', {
          ...audio,
          songs,
        });

        const item: KillVideoQueueItem = {
          uuid: crypto.randomUUID(),
          width,
          height,
          fps,
          segments,
          audio: { ...audio, songs },
        };

        VideoProcessQueue.getInstance().queueCreateKillVideo(item);
      },
    );

    // The kill video creator draws the waveform of each viewpoint's audio.
    ipcMain.handle('getAudioPeaks', (_event, videoPath: string) =>
      getAudioPeaks(videoPath),
    );

    // Listens for a manual recording being started via the button. The
    // hotkey listener is handled separately.
    ipcMain.on('toggleManualRecording', async () => {
      const manualRecordEnabled = this.cfg.get('manualRecord');

      if (!manualRecordEnabled) {
        console.info('[Manager] Manual recording is not enabled');
        return;
      }

      const flavour = this.getManualRecordFlavour();

      if (flavour) {
        LogHandler.handleManualRecordingHotKey(flavour);
      }
    });

    // Listens for the save buffer button. Saves the replay buffer to disk.
    // This doesn't require manual recording to be enabled.
    ipcMain.on('saveReplayBuffer', async () => {
      const flavour = this.getManualRecordFlavour();

      if (flavour) {
        LogHandler.saveReplayBuffer(flavour);
      }
    });

    // Listens for the start manual recording from the replay buffer button.
    ipcMain.on('startManualFromReplayBuffer', async () => {
      const manualRecordEnabled = this.cfg.get('manualRecord');

      if (!manualRecordEnabled) {
        console.info('[Manager] Manual recording is not enabled');
        return;
      }

      const flavour = this.getManualRecordFlavour();

      if (flavour) {
        LogHandler.startManualFromReplayBuffer(flavour);
      }
    });

    // Handles a click of the force stop button.
    ipcMain.on('forceStopRecording', async () => {
      LogHandler.forceEndActivity();
    });

    /**
     * Get the next key pressed by the user. This can be modifier keys, so if
     * you want to catch the next non-modifier key you may need to call this
     * a few times back to back. The event returned includes modifier details.
     *
     * Probably should rename the PTTKeyPressEvent, it's generic and not
     * specific to Push to Talk, it's just like that for historical reasons.
     */
    ipcMain.handle('getNextKeyPress', async (): Promise<PTTKeyPressEvent> => {
      this.hotKeysDisabled = true;

      const event = await Promise.race([
        nextKeyPressPromise(),
        nextMousePressPromise(),
      ]);

      this.hotKeysDisabled = false;
      return event;
    });

    ipcMain.on('refreshCombatLogStatus', () => {
      this.refreshCombatLoggingStatus();
    });

    ipcMain.on('refreshDiskStatus', async () => {
      await DiskClient.getInstance().refreshStatus();
    });

    uIOhook.on('keydown', (event: UiohookKeyboardEvent) => {
      if (this.hotKeysDisabled) {
        console.info(
          '[Manager] Hotkey suppressed as user is editing their settings',
          { event },
        );

        return;
      }

      const isManualRecordHotKey = isConfiguredHotKey(
        event,
        'manualRecordHotKey',
        'manualRecordHotKeyModifiers',
      );

      if (isManualRecordHotKey) {
        const manualEnabled = this.cfg.get<boolean>('manualRecord');
        const flavour = this.getManualRecordFlavour();

        if (!manualEnabled || !flavour) {
          console.info(
            '[Manager] Manual record hotkey pressed but conditions not met.',
            { manualEnabled, flavour },
          );

          return;
        }

        console.info('[Manager] Manual record hotkey pressed');
        LogHandler.handleManualRecordingHotKey(flavour);
        return;
      }

      const isStartFromReplayBufferHotKey = isConfiguredHotKey(
        event,
        'startFromReplayBufferHotKey',
        'startFromReplayBufferHotKeyModifiers',
      );

      if (isStartFromReplayBufferHotKey) {
        const manualEnabled = this.cfg.get<boolean>('manualRecord');
        const flavour = this.getManualRecordFlavour();

        if (!manualEnabled || !flavour) {
          console.info(
            '[Manager] Start from replay buffer hotkey pressed but conditions not met.',
            { manualEnabled, flavour },
          );

          return;
        }

        console.info('[Manager] Start from replay buffer hotkey pressed');
        LogHandler.startManualFromReplayBuffer(flavour);
        return;
      }

      const isSaveReplayBufferHotKey = isConfiguredHotKey(
        event,
        'saveReplayBufferHotKey',
        'saveReplayBufferHotKeyModifiers',
      );

      if (isSaveReplayBufferHotKey) {
        const flavour = this.getManualRecordFlavour();

        if (!flavour) {
          console.info(
            '[Manager] Save replay buffer hotkey pressed but but conditions not met',
            { flavour },
          );
          return;
        }

        console.info('[Manager] Save replay buffer hotkey pressed');
        LogHandler.saveReplayBuffer(flavour);
        return;
      }
    });

    // If Windows is going to sleep, we don't want to confuse OBS. It would be
    // unusual for someone to sleep windows while WoW is open AND while in an
    // activity, all we can do is drop the activity and stop the recorder.
    powerMonitor.on('suspend', async () => {
      console.info('[Manager] Detected Windows is going to sleep.');
      pauseErrorReports();
      LogHandler.dropActivity();
      this.poller.stop();
      await this.recorder.forceStop(false); // No timeout on this.
    });

    powerMonitor.on('resume', async () => {
      console.info('[Manager] Detected Windows waking up from a sleep.');
      resumeErrorReports(60 * 1000); // Give OBS time to settle.
      await this.recorder.forceStop(true);
      this.poller.start();
    });
  }
}
