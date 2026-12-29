import path from 'path';
import {
  app,
  BrowserWindow,
  shell,
  ipcMain,
  dialog,
  Tray,
  Menu,
  clipboard,
  protocol,
} from 'electron';
import os from 'os';
import { uIOhook } from 'uiohook-napi';
import assert from 'assert';
import { getLocalePhrase, Language } from 'localisation/translations';
import {
  resolveHtmlPath,
  openSystemExplorer,
  getAvailableDisplays,
  getAssetPath,
  handleSafeVodRequest,
  runFirstTimeSetupActionsObs,
  runFirstTimeSetupActionsNoObs,
  createDiagsBundle,
} from './util';
import { OurDisplayType, SoundAlerts, VideoPlayerSettings } from './types';
import ConfigService from '../config/ConfigService';
import Manager from './Manager';
import AppUpdater from './AppUpdater';
import SeasonMonitor from './SeasonMonitor';
import MenuBuilder from './menu';
import { Phrase } from 'localisation/phrases';
import CloudClient from 'storage/CloudClient';
import DiskClient from 'storage/DiskClient';
import Poller from 'utils/Poller';
import Recorder from './Recorder';
import AsyncQueue from 'utils/AsyncQueue';
import { getApplicationLogDir, setupApplicationLogging } from './logging';
import { ensureAutostartPath, isLinux } from './platform';
import PlaybackTranscoder from './PlaybackTranscoder';
import { latestSeasonName } from './constants';

setupApplicationLogging();
const appVersion = app.getVersion();
const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
const tzOffset = new Date().getTimezoneOffset() * -1; // Offset is wrong direction so flip it.
const tzOffsetStr = `UTC${tzOffset >= 0 ? '+' : ''}${tzOffset / 60}`;

console.info('[Main] App starting, version:', appVersion);
console.info('[Main] Node version', process.versions.node);
console.info('[Main] Electron version:', process.versions.electron);
console.info('[Main] ICU version', process.versions.icu);
console.info('[Main] Timezone version:', process.versions.tz);
console.info('[Main] On OS:', os.platform(), os.release());
console.info('[Main] In timezone:', tz, tzOffsetStr);

let window: BrowserWindow | null = null;
let tray: Tray | null = null;
const manager = new Manager();

/**
 * Create a settings store to handle the config.
 * This defaults to a path like:
 *   - (prod) "C:\Users\alexa\AppData\Roaming\WarcraftRecorder\config-v3.json"
 *   - (dev)  "C:\Users\alexa\AppData\Roaming\Electron\config-v3.json"
 */
const cfg = ConfigService.getInstance();

// Don't bother to signal any changes to the frontend here, they Window isn't
// shown yet so they can't have opened the settings.
const firstTimeSetup = cfg.get<boolean>('firstTimeSetup');

if (firstTimeSetup) {
  // Things we want to do before we initialize OBS.
  console.info('[Main] Run first time setup actions');
  runFirstTimeSetupActionsNoObs();
  cfg.set('firstTimeSetup', false); // This gets done again when we default the encoder.
}

// Max storage of 0 is the old way of indicating unlimited storage. Migrate
// to the new representation of unlimited storage.
const migrateMaxStorage = cfg.get<number>('maxStorage') < 1;

if (migrateMaxStorage) {
  console.info('[Main] Migrating legacy max storage setting');
  cfg.set('storageLimit', false);
  cfg.set('maxStorage', 50); // This just matches the new default.
}

if (!cfg.get<string>('latestSeasonName')) {
  console.info('[Main] Initializing latest season name');
  cfg.set('latestSeasonName', latestSeasonName);
}

// It's a common problem that hardware acceleration causes rendering issues.
// Unclear why this happens and surely not an application bug but we can
// make it easy for users to disable it if they want to. This is applied on launch
// and while the config can be changed the setting is immutable for the remainder
// of the processes lifetime.
const hardwareAccelerationAtStartup = cfg.get<boolean>('hardwareAcceleration');

if (!hardwareAccelerationAtStartup) {
  console.info('[Main] Disabling hardware acceleration');
  app.disableHardwareAcceleration();
}

ipcMain.handle('getHardwareAcceleration', () => {
  return hardwareAccelerationAtStartup;
});

// Register the vod:// protocol as privileged. Required to securely play
// videos from disk.
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'vod',
    privileges: {
      bypassCSP: true,
      standard: true,
      stream: true,
      supportFetchAPI: true,
    },
  },
]);

/**
 * Default the video player settings on app start.
 */
const videoPlayerSettings: VideoPlayerSettings = {
  muted: false,
  volume: 1,
};

if (process.env.NODE_ENV === 'production') {
  process.setSourceMapsEnabled(true);
}

const isDebug =
  process.env.NODE_ENV === 'development' || process.env.DEBUG_PROD === 'true';

if (isDebug) {
  void import('electron-debug')
    .then(({ default: debug }) => debug())
    .catch(console.error);
}

const installExtensions = async () => {
  const { installExtension, REACT_DEVELOPER_TOOLS } = await import(
    'electron-devtools-installer'
  );

  return installExtension(REACT_DEVELOPER_TOOLS, {
    forceDownload: !!process.env.UPGRADE_EXTENSIONS,
  }).catch(console.info);
};

/**
 * Setup tray icon, menu and event listeners.
 */
const setupTray = () => {
  tray = new Tray(getAssetPath('./icon/small-icon.png'));

  // This wont update without an app restart but whatever.
  const language = cfg.get<string>('language') as Language;

  const contextMenu = Menu.buildFromTemplate([
    {
      label: getLocalePhrase(language, Phrase.SystemTrayOpen),
      click() {
        console.info('[Main] User clicked open on tray icon');
        if (window) window.show();
      },
    },
    {
      label: getLocalePhrase(language, Phrase.SystemTrayQuit),
      click() {
        console.info('[Main] User clicked close on tray icon');

        if (window) {
          window.close();
        }
      },
    },
  ]);

  tray.setToolTip('Warcraft Recorder');
  tray.setContextMenu(contextMenu);

  tray.on('double-click', () => {
    console.info('[Main] User double clicked tray icon');

    if (window) {
      window.show();
    }
  });
};

/**
 * Creates the main window.
 */
const createWindow = async () => {
  if (isDebug) {
    await installExtensions();
  }

  window = new BrowserWindow({
    show: false,
    height: 1020 * 0.9,
    width: 1980 * 0.8,
    icon: getAssetPath('./icon/small-icon.png'),
    frame: false,
    title: `Warcraft Recorder v${appVersion}`,
    webPreferences: {
      sandbox: true, // Good security practice.
      preload: path.join(__dirname, '../preload/preload.js'),
    },
  });

  // Prevent Windows from opening the native window menu on draggable regions.
  window.on('system-context-menu', (event) => event.preventDefault());

  // We need to do this AFTER creating the window as it's used by the preview.
  Recorder.getInstance().initializeObs();
  await manager.startup();

  // [linux] ensure autostart points to the current appimage
  ensureAutostartPath(cfg.get<boolean>('startUp'));

  if (firstTimeSetup) {
    console.info('[Main] Run first time setup actions');
    runFirstTimeSetupActionsObs();
    cfg.set('firstTimeSetup', false);
  }

  // This gets hit on a user triggering refresh with CTRL-R.
  window.on('ready-to-show', async () => {
    console.info('[Main] Ready to show');

    try {
      const status = app.getGPUFeatureStatus();
      const info = await app.getGPUInfo('complete');
      console.info('[Main] GPU info', { status, info });
    } catch (error) {
      console.error('[Main] Failed to get GPU info', error);
    }

    if (!window) {
      throw new Error('window is not defined');
    }

    // This shows the correct version on a release build, not during development.
    window.webContents.send(
      'updateVersionDisplay',
      `Warcraft Recorder v${appVersion}`,
    );

    const startMinimized = cfg.get<boolean>('startMinimized');
    if (!startMinimized) window.show();

    // Important to refresh status and videos after a user triggered
    // refresh, otherwise the frontend will be in its default state
    // which may not reflect reality.
    const disk = DiskClient.getInstance();
    const cloud = CloudClient.getInstance();

    await Promise.all([
      manager.refreshStatus(),
      disk.refreshStatus(),
      disk.refreshVideos(),
      cloud.refreshStatus(),
      cloud.refreshVideos(),
    ]);

    manager.pushCombatLoggingStatus();
  });

  window.on('focus', () => {
    window?.webContents.send('window-focus-status', true);
  });

  window.on('blur', () => {
    window?.webContents.send('window-focus-status', false);
  });

  window.on('closed', () => {
    window = null;
  });

  await window.loadURL(resolveHtmlPath('index.html'));
  setupTray();

  // Open urls in the user's browser
  window.webContents.setWindowOpenHandler((edata) => {
    shell.openExternal(edata.url);
    return { action: 'deny' };
  });

  uIOhook.start();

  // Runs the auto-updater, which checks GitHub for new releases
  // and will prompt the user if any are available.
  new AppUpdater(window);

  // Infrequently polls the API to detect the start of a new retail season,
  // and triggers a dialog to notify the user if it does.
  new SeasonMonitor();
};

/**
 * window event listeners.
 */
ipcMain.on('window', (_event, args) => {
  if (window === null) return;

  if (args[0] === 'minimize') {
    console.info('[Main] User clicked minimize');

    if (cfg.get<boolean>('minimizeToTray')) {
      console.info('[Main] Minimize main window to tray');
      window.webContents.send('pausePlayer');
      window.hide();
    } else {
      console.info('[Main] Minimize main window to taskbar');
      window.minimize();
    }
  }

  if (args[0] === 'resize') {
    console.info('[Main] User clicked resize');

    if (window.isMaximized()) {
      window.unmaximize();
    } else {
      window.maximize();
    }
  }

  if (args[0] === 'quit') {
    console.info('[Main] User clicked quit button');

    if (cfg.get<boolean>('minimizeOnQuit')) {
      console.info('[Main] Hiding main window');
      window.webContents.send('pausePlayer');
      window.hide();
    } else {
      console.info('[Main] Closing main window');
      window.close();
    }
  }
});

/**
 * Opens a system explorer window to select a path.
 */
ipcMain.handle('selectPath', async (_event, args: unknown[]) => {
  if (!window) {
    return '';
  }

  const [defaultPath] = args;

  const result = await dialog.showOpenDialog(window, {
    properties: ['openDirectory'],
    defaultPath:
      typeof defaultPath === 'string' && defaultPath ? defaultPath : undefined,
  });

  if (result.canceled) {
    console.info('[Main] User cancelled path selection');
    return '';
  }

  return result.filePaths[0];
});

/**
 * Opens a system explorer window to select a path.
 */
ipcMain.handle('selectFile', async () => {
  if (!window) {
    return '';
  }

  const result = await dialog.showOpenDialog(window);

  if (result.canceled) {
    console.info('[Main] User cancelled file selection');
    return '';
  }

  return result.filePaths[0];
});

/**
 * Opens a system explorer window to select a path.
 */
ipcMain.handle('selectImage', async () => {
  if (!window) {
    return '';
  }

  const result = await dialog.showOpenDialog(window, {
    properties: ['openFile'],
    filters: [
      {
        name: 'Images',
        extensions: ['gif', 'png', ...(isLinux ? ['jpg'] : [])],
      },
    ],
  });

  if (result.canceled) {
    console.info('[Main] User cancelled file selection');
    return '';
  }

  return result.filePaths[0];
});

/**
 * Listener to open the folder containing the Warcraft Recorder logs.
 */
ipcMain.on('logPath', (_event, args) => {
  if (args[0] === 'open') {
    const logDir = getApplicationLogDir();
    openSystemExplorer(logDir);
  }
});

/**
 * Zips a diags bundle up in the log folder and return the path.
 */
ipcMain.handle('createDiagsBundle', async () => {
  const logDir = getApplicationLogDir();
  return createDiagsBundle(logDir);
});

/**
 * Generic open a file in system explorer listener.
 */
ipcMain.on('systemExplorer', (_event, target) => {
  const targetPath = target as string;
  openSystemExplorer(targetPath);
});

/**
 * Listener to write to clipboard.
 */
ipcMain.on('writeClipboard', (_event, args) => {
  clipboard.writeText(args[0] as string);
});

// Enforces serial execution of calls to reconfigureBase. Also has a limit
// of 1 queued task and will drop any extra tasks, which is appropriate for
// deduplicating reconfigure work.
const reconfigureBaseQueue = new AsyncQueue(1);

/**
 * A reconfig is triggered when a base setting changes.
 */
ipcMain.on('reconfigureBase', () => {
  console.info('[Main] Queue a reconfigure');
  reconfigureBaseQueue.add(() => manager.reconfigureBase());
});

/**
 * Opens a URL in the default browser.
 */
ipcMain.on('openURL', (event, args) => {
  event.preventDefault();
  require('electron').shell.openExternal(args[0]);
});

/**
 * Get all displays.
 */
ipcMain.handle('getAllDisplays', (): OurDisplayType[] => {
  return getAvailableDisplays();
});

/**
 * Get the current platform and make it available to the renderer.
 */
ipcMain.on('getPlatform', (event) => {
  event.returnValue = process.platform;
});

const refreshCloudGuilds = async () => {
  console.info('[Main] Frontend triggered cloud guilds refresh');
  const client = CloudClient.getInstance();
  await client.fetchAffiliations(true);
  client.refreshStatus();
};

ipcMain.on('refreshCloudGuilds', refreshCloudGuilds);

ipcMain.handle('getOrCreateChatCorrelator', async (event, video) => {
  const client = CloudClient.getInstance();
  return client.getOrCreateChatCorrelator(video);
});

ipcMain.handle('getChatMessages', async (event, correlator) => {
  const client = CloudClient.getInstance();
  return client.getChatMessages(correlator);
});

ipcMain.on('postChatMessage', (event, correlator, message) => {
  const client = CloudClient.getInstance();
  client.postChatMessage(correlator, message);
});

ipcMain.on('deleteChatMessage', (event, id) => {
  const client = CloudClient.getInstance();
  client.deleteChatMessage(id);
});

/**
 * Resolve a playable source for the renderer. On Linux, HEVC sources are
 * transcoded to H.264 in a disk cache and a vod:// URL to the cache file is
 * returned. On other platforms, this is a no-op that wraps the original source in vod://
 * or returns the https:// URL verbatim.
 *
 * The renderer is the source of truth for whether the video is HEVC, derived
 * from `RendererVideo.encoder` via `isHevcEncoder`. Old videos predating the
 * encoder metadata field are passed in as `isHevc=false` and will skip the
 * transcode.
 *
 * In-progress transcodes status is published on the
 * 'videoTranscodeProgress' channel.
 */
ipcMain.handle('videoPrepareForPlayback', async (_event, args) => {
  if (!Array.isArray(args) || typeof args[0] !== 'string') {
    console.error('[Main] videoPrepareForPlayback bad args:', args);
    return { playableSource: '', error: 'bad args' };
  }
  const source = args[0] as string;
  const cacheKey = (typeof args[1] === 'string' ? args[1] : source) as string;
  const isHevc = args[2] === true;
  try {
    return await PlaybackTranscoder.getInstance().prepareForPlayback(
      source,
      cacheKey,
      isHevc,
    );
  } catch (err) {
    console.error('[Main] videoPrepareForPlayback failed:', err);
    // Fall back to a best-effort source rather than crashing
    const fallback = source.startsWith('https://')
      ? source
      : `vod://wcr/${source}`;
    return {
      playableSource: fallback,
      error: err instanceof Error ? err.message : String(err),
    };
  }
});

/**
 * Cancel an in progress playback transcode. Used when a
 * video selection is chaganged mid-transcode.
 */
ipcMain.on('videoCancelTranscode', (_event, args) => {
  if (!Array.isArray(args) || typeof args[0] !== 'string') return;
  PlaybackTranscoder.getInstance().cancel(args[0]);
});

// Cancel all in-flight playback transcodes. Fires when HEVC transcoding is toggled off.
ipcMain.on('hevcTranscodeCancelAll', () => {
  PlaybackTranscoder.getInstance().cancelAll();
});

/**
 * Set/get global video player settings.
 */
ipcMain.on('videoPlayerSettings', (event, args) => {
  const action = args[0];

  if (action === 'get') {
    event.returnValue = videoPlayerSettings;
    return;
  }

  if (action === 'set') {
    const settings = args[1] as VideoPlayerSettings;
    videoPlayerSettings.muted = settings.muted;
    videoPlayerSettings.volume = settings.volume;
  }
});

/**
 * Shutdown the app if all windows closed.
 */
app.on('window-all-closed', async () => {
  console.info('[Main] User closed app');
  app.quit();
});

/**
 * Before quit events, also called invoked the automatic quit on upgrade.
 */
app.on('before-quit', () => {
  console.info('[Main] Running before-quit actions');

  if (tray) {
    console.info('[Main] Destroy tray icon');
    tray.destroy();
    tray = null;
  }

  Poller.getInstance().stop();
  uIOhook.stop();
  Recorder.getInstance().shutdownOBS();
});

/**
 * App start-up.
 */
app
  .whenReady()
  .then(() => {
    console.info('[Main] App ready');
    const singleInstanceLock = app.requestSingleInstanceLock();

    if (!singleInstanceLock) {
      console.warn('[Main] Blocked attempt to launch a second instance');
      app.quit();
      return;
    }

    app.on('second-instance', () => {
      console.info('[Main] Second instance attempted, will restore app');
      if (!window) return;
      if (window.isMinimized()) window.restore();
      window.show();
      window.focus();
    });

    new MenuBuilder().buildMenu();

    // Required by the video player to safely play files from disk.
    protocol.handle('vod', handleSafeVodRequest);

    createWindow();
  })
  .catch(console.error);

const send = (channel: string, ...args: unknown[]) => {
  if (!window || window.isDestroyed()) return; // Can happen on shutdown.
  window.webContents.send(channel, ...args);
};

const playSoundAlert = (alert: SoundAlerts) => {
  if (!window || window.isDestroyed()) return; // Can happen on shutdown.
  console.info('[Main] Playing sound alert', alert);
  send('playAudio', alert);
};

const getNativeWindowHandle = () => {
  assert(window);
  assert(!window.isDestroyed()); // Can't tolerate this here. But this shouldn't be possible.
  return window.getNativeWindowHandle();
};

export { send, getNativeWindowHandle, playSoundAlert };
