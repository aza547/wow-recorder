import { URL, pathToFileURL } from 'url';
import path from 'path';
import fs, {
  createReadStream,
  existsSync,
  promises as fspromise,
  Stats,
} from 'fs';
import { app, Display, screen, shell } from 'electron';
import {
  EventType,
  uIOhook,
  UiohookKeyboardEvent,
  UiohookMouseEvent,
} from 'uiohook-napi';
import checkDiskSpace from 'check-disk-space';
import {
  PTTEventType,
  PTTKeyPressEvent,
  UiohookModifierKeyMap,
} from '../types/KeyTypesUIOHook';
import {
  Metadata,
  FileInfo,
  FileSortDirection,
  OurDisplayType,
  RendererVideo,
  ObsAudioConfig,
  ErrorReport,
  CloudSignedMetadata,
  KillVideoSegment,
  KillVideoSong,
  ActivityStatus,
  InstantReplayData,
} from './types';
import { VideoCategory } from '../types/VideoCategory';
import ConfigService from 'config/ConfigService';
import { ConfigurationSchema } from 'config/configSchema';
import { AxiosError } from 'axios';
import { send } from './main';
import { Readable } from 'stream';
import { ESupportedEncoders } from './obsEnums';
import Recorder from './Recorder';
import { execFile } from 'child_process';
import { isWindows } from './platform';
import { specializationById, wowInstallSearchPaths } from './constants';
import {
  getPlayerName,
  getPlayerSpecID,
  secToMmSs,
} from 'renderer/rendererutils';
import { ZipArchive } from 'archiver';
import ChallengeModeDungeon from 'activitys/ChallengeModeDungeon';
import Activity from 'activitys/Activity';
import SoloShuffle from 'activitys/SoloShuffle';

/**
 * When packaged, we need to fix some paths
 */
const fixPathWhenPackaged = (p: string) => {
  return p.replace('app.asar', 'app.asar.unpacked');
};

/**
 * Resolve a renderer HTML file. In development, electron-vite serves the
 * renderer and provides its URL via ELECTRON_RENDERER_URL.
 */
export const resolveHtmlPath = (htmlFileName: string) => {
  if (!app.isPackaged && process.env.ELECTRON_RENDERER_URL) {
    return new URL(htmlFileName, `${process.env.ELECTRON_RENDERER_URL}/`).href;
  }

  return pathToFileURL(path.join(__dirname, '../renderer', htmlFileName)).href;
};

/**
 * Return information about a file needed for various parts of the application
 */
export const getFileInfo = async (pathSpec: string): Promise<FileInfo> => {
  const filePath = path.resolve(pathSpec);
  const fstats = await fspromise.stat(filePath);
  const mtime = fstats.mtime.getTime();
  const birthTime = fstats.birthtime.getTime();
  const { size } = fstats;
  return { name: filePath, size, mtime, birthTime };
};

/**
 * Asynchronously find and return a list of files in the given directory,
 * that matches the given pattern sorted by modification time according
 * to `sortDirection`. Ensure to properly escape patterns, e.g. ".*\\.mp4".
 */
const getSortedFiles = async (
  dir: string,
  pattern: string,
  sortDirection: FileSortDirection = FileSortDirection.NewestFirst,
): Promise<FileInfo[]> => {
  // We use fs.promises.readdir here instead of glob, which we used to
  // use but it caused problems with NFS paths, see this issue:
  // https://github.com/isaacs/node-glob/issues/74.
  const files = (await fs.promises.readdir(dir))
    .filter((f) => f.match(new RegExp(pattern)))
    .map((f) => path.join(dir, f));

  const mappedFileInfo: FileInfo[] = [];

  for (let i = 0; i < files.length; i++) {
    // This loop can take a bit of time so we're deliberately
    // awaiting inside the loop to not induce a 1000ms periodic
    // freeze on the frontend. Probably can do better here,
    // suspect something in getFileInfo isn't as async as it could be.
    // If that can be solved, then we can drop the await here and then
    // do an await Promises.all() on the following line.

    mappedFileInfo.push(await getFileInfo(files[i]));
  }

  if (sortDirection === FileSortDirection.NewestFirst) {
    return mappedFileInfo.sort((A: FileInfo, B: FileInfo) => B.mtime - A.mtime);
  }

  return mappedFileInfo.sort((A: FileInfo, B: FileInfo) => A.mtime - B.mtime);
};

/**
 * Get sorted video files. Shorthand for `getSortedFiles()` because it's used in quite a few places
 */
const getSortedVideos = async (
  storageDir: string,
  sortDirection: FileSortDirection = FileSortDirection.NewestFirst,
): Promise<FileInfo[]> => {
  return getSortedFiles(storageDir, '.*\\.mp4', sortDirection);
};

/**
 * Get the filename for the metadata file associated with the given video file.
 */
const getMetadataFileNameForVideo = (video: string) => {
  const videoFileName = path.basename(video, '.mp4');
  const videoDirName = path.dirname(video);
  return path.join(videoDirName, `${videoFileName}.json`);
};

/**
 * The Korean build of WCR had translated video categories. Now that
 * they are going to use the main build with the localisation feature,
 * this translates them back to english so we can process them. This is
 * purely to bridge the gap, and in theory could be removed in the future.
 */
const convertKoreanVideoCategory = (
  metadata: Metadata | CloudSignedMetadata,
) => {
  const raw = metadata as any;

  if (raw.category === '연습전투') {
    raw.category = VideoCategory.Skirmish;
  } else if (raw.category === '1인전') {
    raw.category = VideoCategory.SoloShuffle;
  } else if (raw.category === '쐐기+') {
    raw.category = VideoCategory.MythicPlus;
  } else if (raw.category === '레이드') {
    raw.category = VideoCategory.Raids;
  } else if (raw.category === '전장') {
    raw.category = VideoCategory.Battlegrounds;
  } else if (raw.category === '클립') {
    raw.category = VideoCategory.Clips;
  }

  if (raw.parentCategory === '연습전투') {
    raw.parentCategory = VideoCategory.Skirmish;
  } else if (raw.parentCategory === '1인전') {
    raw.parentCategory = VideoCategory.SoloShuffle;
  } else if (raw.parentCategory === '쐐기+') {
    raw.parentCategory = VideoCategory.MythicPlus;
  } else if (raw.parentCategory === '레이드') {
    raw.parentCategory = VideoCategory.Raids;
  } else if (raw.parentCategory === '전장') {
    raw.parentCategory = VideoCategory.Battlegrounds;
  } else if (raw.parentCategory === '클립') {
    raw.parentCategory = VideoCategory.Clips;
  }
};

/**
 * Get the metadata object for a video from the accompanying JSON file.
 */
const getMetadataForVideo = async (video: string) => {
  const metadataFilePath = getMetadataFileNameForVideo(video);
  await fspromise.access(metadataFilePath);
  const metadataJSON = await fspromise.readFile(metadataFilePath);
  const metadata = JSON.parse(metadataJSON.toString()) as Metadata;
  convertKoreanVideoCategory(metadata);
  return metadata;
};

/**
 * Try to unlink a file and return a boolean indicating the success
 * Logs any errors to the console, if the file couldn't be deleted for some reason.
 */
const tryUnlink = async (file: string): Promise<boolean> => {
  try {
    console.info(`[Util] Deleting: ${file}`);
    await fspromise.access(file);
    await fs.promises.unlink(file);
    return true;
  } catch (e) {
    console.error(`[Util] Unable to delete file: ${file}.`);
    console.error((e as Error).message);
    return false;
  }
};

/**
 * Delete a video and its metadata file if it exists.
 */
const deleteVideoDisk = async (videoPath: string) => {
  console.info('[Util] Deleting video', videoPath);
  const deletedMp4 = await tryUnlink(videoPath);

  if (!deletedMp4) {
    return false;
  }

  const metadataPath = getMetadataFileNameForVideo(videoPath);
  const deletedJson = await tryUnlink(metadataPath);

  return deletedJson;
};

/**
 * Delete a video and it's accompanying files after a short delay. Use case
 * is when we are mid refresh of the frontend and spot a video marked for
 * deletion in its metadata.
 *
 * We can't always immediately delete the video because the frontend might
 * have it open, but once the refresh has kicked in we're safe as we won't
 * display a video marked for delete.
 *
 * The timeout of 2000 is somewhat arbitrary, don't want to be too long
 * in-case we go through multiple refreshes and set a bunch of timers
 * to delete the same file. Not the end of the world either way, just
 * looks ugly in logs.
 */
const delayedDeleteVideo = (video: RendererVideo) => {
  const src = video.videoSource;
  console.info('[Util] Will soon remove a video marked for deletion', src);

  setTimeout(() => {
    console.info('[Util] Removing a video marked for deletion', src);
    deleteVideoDisk(video.videoSource);
  }, 2000);
};

/**
 * Load video details from the metadata and add it to videoState.
 */
const loadVideoDetailsDisk = async (
  video: FileInfo,
): Promise<RendererVideo> => {
  try {
    const metadata = await getMetadataForVideo(video.name);
    const videoName = path.basename(video.name, '.mp4');
    const uniqueId = `${videoName}-disk`;

    return {
      ...metadata,
      videoName,
      mtime: video.mtime,
      videoSource: video.name,
      isProtected: Boolean(metadata.protected),
      cloud: false,
      multiPov: [],
      uniqueId,
    };
  } catch (error) {
    // Just log it and rethrow. Want this to be diagnosable.
    console.warn('[Util] Failed to load video:', video.name, String(error));
    throw error;
  }
};

/**
 * Writes video metadata asynchronously and returns a Promise
 */
const writeMetadataFile = async (videoPath: string, metadata: Metadata) => {
  console.info('[Util] Write Metadata file for video:', videoPath);

  const metadataFileName = getMetadataFileNameForVideo(videoPath);
  const jsonString = JSON.stringify(metadata, null, 2);

  await fspromise.writeFile(metadataFileName, jsonString, {
    encoding: 'utf-8',
  });
};

/**
 * Open a folder in system explorer.
 */
const openSystemExplorer = (filePath: string) => {
  shell.showItemInFolder(filePath);
};

/**
 * Get a text string that indicates the physical position of a display depending
 * on its index.
 */
const getDisplayPhysicalPosition = (count: number, index: number): string => {
  if (index === 0) return 'Left';
  if (index === count - 1) return 'Right';

  return `Middle #${index}`;
};

/**
 * Get and return a list of available displays on the system sorted by their
 * physical position.
 *
 * This makes no attempts at being perfect - it completely ignores the `bounds.y`
 * property for people who might have stacked their displays vertically rather than
 * horizontally. This is okay.
 */
const getAvailableDisplays = (): OurDisplayType[] => {
  const primaryDisplay = screen.getPrimaryDisplay();
  const allDisplays = screen.getAllDisplays();

  // Create an unsorted list of Display IDs to zero based monitor index
  // So we're can use that index later, after sorting the displays according
  // to their physical location.
  const displayIdToIndex: { [key: number]: number } = {};

  allDisplays.forEach((display: Display, index: number) => {
    displayIdToIndex[display.id] = index;
  });

  // Iterate over all available displays and make our own list with the
  // relevant attributes and some extra stuff to make it easier for the
  // frontend.
  const ourDisplays: OurDisplayType[] = [];
  const numberOfMonitors = allDisplays.length;

  allDisplays
    .sort((A: Display, B: Display) => A.bounds.x - B.bounds.x)
    .forEach((display: Display, index: number) => {
      const isPrimary = display.id === primaryDisplay.id;
      const displayIndex = displayIdToIndex[display.id];
      const { width, height } = display.size;

      ourDisplays.push({
        id: display.id,
        index: displayIndex,
        physicalPosition: getDisplayPhysicalPosition(numberOfMonitors, index),
        primary: isPrimary,
        displayFrequency: display.displayFrequency,
        depthPerComponent: display.depthPerComponent,
        size: display.size,
        scaleFactor: display.scaleFactor,
        aspectRatio: width / height,
        physicalSize: {
          width: Math.floor(width * display.scaleFactor),
          height: Math.floor(height * display.scaleFactor),
        },
      });
    });

  return ourDisplays;
};

const deferredPromiseHelper = <T>() => {
  let resolveHelper!: (value: T | PromiseLike<T>) => void;
  let rejectHelper!: (reason?: any) => void;

  const promise = new Promise<T>((resolve, reject) => {
    resolveHelper = resolve;
    rejectHelper = reject;
  });

  return { resolveHelper, rejectHelper, promise };
};

const getAssetPath = (...paths: string[]): string => {
  const RESOURCES_PATH = app.isPackaged
    ? path.join(process.resourcesPath, 'assets')
    : path.join(app.getAppPath(), 'assets');

  return path.join(RESOURCES_PATH, ...paths);
};

/**
 * Find and return the flavour of WoW that the log directory
 * belongs to by means of the '.flavor.info' file.
 */
const getWowFlavour = (pathSpec: string): string => {
  const flavourInfoFile = path.normalize(
    path.join(pathSpec, '../.flavor.info'),
  );

  // If this file doesn't exist, it's not a subdirectory of a WoW flavour.
  if (!fs.existsSync(flavourInfoFile)) {
    return 'unknown';
  }

  const content = fs.readFileSync(flavourInfoFile).toString().split('\n');

  return content.length > 1 ? content[1] : 'unknown';
};

/**
 * Check if advanced combat logging is enabled in the Config.wtf file for the given log path.
 */
const getConfigWtfPath = (logPath: string): string => {
  return path.normalize(path.join(logPath, '../WTF/Config.wtf'));
};

const checkAdvancedCombatLogging = async (
  logPath: string,
): Promise<boolean> => {
  const configWtfFile = getConfigWtfPath(logPath);

  if (!(await exists(configWtfFile))) {
    console.warn('[Util] Config.wtf not found at', configWtfFile);
    return false;
  }

  try {
    const content = (await fs.promises.readFile(configWtfFile)).toString();
    const match = content.match(/^SET advancedCombatLogging\s+"(\d+)"/m);

    if (match && match[1] === '1') {
      return true;
    }

    return false;
  } catch {
    console.warn('[Util] Failed to read Config.wtf at', configWtfFile);
    return true;
  }
};

let errorReportsPaused = false;
let errorReportResumeTimer: NodeJS.Timeout | undefined;

/**
 * Stop showing error reports to the user, they are still logged.
 */
const pauseErrorReports = () => {
  clearTimeout(errorReportResumeTimer);
  errorReportsPaused = true;
};

/**
 * Start showing error reports again, after a delay in milliseconds.
 */
const resumeErrorReports = (delayMs: number) => {
  clearTimeout(errorReportResumeTimer);

  errorReportResumeTimer = setTimeout(() => {
    errorReportsPaused = false;
  }, delayMs);
};

/**
 * Adds an error to the error report component.
 */
const emitErrorReport = (data: unknown) => {
  if (errorReportsPaused) {
    console.error('[Util] Not reporting error due to sleep', String(data));
    return;
  }

  console.error('[Util] Emitting error report', String(data));

  const report: ErrorReport = {
    date: new Date(),
    reason: String(data),
  };

  send('updateErrorReport', report);
};

const isPushToTalkHotkey = (
  config: ObsAudioConfig,
  event: PTTKeyPressEvent,
) => {
  const { keyCode, mouseButton, altKey, ctrlKey, shiftKey, metaKey } = event;
  const { pushToTalkKey, pushToTalkMouseButton, pushToTalkModifiers } = config;

  const buttonMatch =
    (keyCode > 0 && keyCode === pushToTalkKey) ||
    (mouseButton > 0 && mouseButton === pushToTalkMouseButton);

  if (event.type === PTTEventType.EVENT_KEY_RELEASED) {
    // If they release the button we ignore modifier config. That covers mainline
    // use of regular key and modifier but also naked modifier key as the PTT hoykey
    // which doesnt show a modifier on release.
    return buttonMatch;
  }

  // Deliberately permissive here, we check all the modifiers we have in
  // config are met but we don't enforce the inverse, i.e. we'll accept
  // an additional modifier present (so CTRL + SHIFT + E will trigger
  // a CTRL + E hotkey).
  const modifierMatch = pushToTalkModifiers.split(',').reduce((acc, mod) => {
    if (mod === 'alt') return acc && altKey;
    if (mod === 'ctrl') return acc && ctrlKey;
    if (mod === 'shift') return acc && shiftKey;
    if (mod === 'win') return acc && metaKey;
    return acc; // Ignore unknown modifiers
  }, true);

  return buttonMatch && modifierMatch;
};

/**
 * Check if a key event matches a hotkey stored in config.
 */
const isConfiguredHotKey = (
  event: UiohookKeyboardEvent,
  keyField: keyof ConfigurationSchema,
  modifiersField: keyof ConfigurationSchema,
) => {
  const { keycode, altKey, ctrlKey, shiftKey, metaKey, type } = event;
  const cfg = ConfigService.getInstance();

  if (type !== EventType.EVENT_KEY_PRESSED) {
    // We should never hit this but just being safe.
    return false;
  }

  const hotKey = cfg.get<number>(keyField);
  const hotKeyModifiers = cfg.get<string>(modifiersField);

  const buttonMatch = keycode > 0 && keycode === hotKey;

  // Deliberately permissive here, we check all the modifiers we have in
  // config are met but we don't enforce the inverse, i.e. we'll accept
  // an additional modifier present (so CTRL + SHIFT + E will trigger
  // a CTRL + E hotkey).
  const modifierMatch = hotKeyModifiers.split(',').reduce((acc, mod) => {
    if (mod === 'alt') return acc && altKey;
    if (mod === 'ctrl') return acc && ctrlKey;
    if (mod === 'shift') return acc && shiftKey;
    if (mod === 'win') return acc && metaKey;
    return acc; // Ignore unknown modifiers
  }, true);

  return buttonMatch && modifierMatch;
};

const convertUioHookKeyPressEvent = (
  event: UiohookKeyboardEvent,
  type: PTTEventType,
): PTTKeyPressEvent => {
  return {
    altKey: event.altKey,
    ctrlKey: event.ctrlKey,
    metaKey: event.metaKey,
    shiftKey: event.shiftKey,
    keyCode: event.keycode,
    mouseButton: -1,
    type,
  };
};

const convertUioHookMousePressEvent = (
  event: UiohookMouseEvent,
  type: PTTEventType,
): PTTKeyPressEvent => {
  return {
    altKey: event.altKey,
    ctrlKey: event.ctrlKey,
    metaKey: event.metaKey,
    shiftKey: event.shiftKey,
    keyCode: -1,
    mouseButton: event.button as number,
    type,
  };
};

const convertUioHookEvent = (
  event: UiohookKeyboardEvent | UiohookMouseEvent,
): PTTKeyPressEvent => {
  if (event.type === EventType.EVENT_KEY_PRESSED) {
    return convertUioHookKeyPressEvent(
      event as UiohookKeyboardEvent,
      PTTEventType.EVENT_KEY_PRESSED,
    );
  }

  if (event.type === EventType.EVENT_KEY_RELEASED) {
    return convertUioHookKeyPressEvent(
      event as UiohookKeyboardEvent,
      PTTEventType.EVENT_KEY_RELEASED,
    );
  }

  if (event.type === EventType.EVENT_MOUSE_PRESSED) {
    return convertUioHookMousePressEvent(
      event as UiohookMouseEvent,
      PTTEventType.EVENT_MOUSE_PRESSED,
    );
  }

  if (event.type === EventType.EVENT_MOUSE_RELEASED) {
    return convertUioHookMousePressEvent(
      event as UiohookMouseEvent,
      PTTEventType.EVENT_MOUSE_RELEASED,
    );
  }

  return {
    altKey: false,
    shiftKey: false,
    ctrlKey: false,
    metaKey: false,
    keyCode: -1,
    mouseButton: -1,
    type: PTTEventType.UNKNOWN,
  };
};

const isModifierKey = (keycode: number) =>
  Object.values(UiohookModifierKeyMap).includes(keycode);

const nextKeyPressPromise = (): Promise<PTTKeyPressEvent> => {
  return new Promise((resolve) => {
    const cleanup = () => {
      uIOhook.off('keydown', onKeyDown);
      uIOhook.off('keyup', onKeyUp);
    };

    const onKeyDown = (event: UiohookKeyboardEvent) => {
      // Resolve on the first non-modifier key down, it carries the state of
      // any held modifiers. Waiting for a key up instead breaks if the user
      // releases the modifier before the key. See #918.
      if (isModifierKey(event.keycode)) {
        return;
      }

      cleanup();
      const converted = convertUioHookEvent(event);
      resolve(converted);
    };

    // A naked modifier key is only bound once released without any other
    // key having been pressed.
    const onKeyUp = (event: UiohookKeyboardEvent) => {
      cleanup();
      const converted = convertUioHookEvent(event);
      resolve(converted);
    };

    uIOhook.on('keydown', onKeyDown);
    uIOhook.on('keyup', onKeyUp);
  });
};

const nextMousePressPromise = (): Promise<PTTKeyPressEvent> => {
  return new Promise((resolve) => {
    // Deliberatly 'mousedown' else we fire on the initial click
    // and always get mouse button 1.
    uIOhook.once('mousedown', (event) => {
      resolve(convertUioHookEvent(event));
    });
  });
};

/**
 * Returns a promise that will reject after a given fuse time. Also provides
 * handlers to pause the timer, and also to reset the timer to the initial
 * fuse.
 */
const getPromiseBomb = (fuse: number, reason: string) => {
  return new Promise((resolve, reject) => {
    setTimeout(() => reject(reason), fuse * 1000);
  });
};

const buildClipMetadata = (
  initial: Metadata,
  duration: number,
  date: Date,
  offset: number,
  parentVideoName: string,
) => {
  const final = { ...initial };
  final.duration = duration;
  // Most clip metadata is copied from the source recording; parent-prefixed
  // fields are the trusted source navigation data added at clipping time.
  final.parentCategory = initial.category;
  final.parentVideoName = parentVideoName;
  final.parentVideoOffset = offset;
  final.category = VideoCategory.Clips;
  final.protected = true;
  final.clippedAt = date.getTime();
  return final;
};

const isSinglePovKillVideo = (segments: KillVideoSegment[]) =>
  segments.every((seg) => seg.video.videoName === segments[0].video.videoName);

const buildKillVideoMetadata = (
  initial: Metadata,
  segments: KillVideoSegment[],
  songs: KillVideoSong[],
) => {
  const final = { ...initial };
  const singlePov = isSinglePovKillVideo(segments);
  final.duration = segments[segments.length - 1].stop;
  final.parentCategory = initial.category;
  final.category = VideoCategory.Clips;
  final.protected = true;
  final.clippedAt = Date.now();
  final.tag = singlePov ? '' : 'Multipov Kill Video\n';

  // Build a tag for the video like this:
  //
  //   Multipov Kill Video
  //   Created by WCR at: 2025-10-29 20-38-50
  //   A YouTube compatible description timeline is below.
  //
  //   00:00 - Imprvedziniq (Destruction)
  //   01:06 - Visk (Arcane)
  //   02:12 - Phrixosdk (Frost)
  //   03:18 - Titzy (Elemental)
  //   04:24 - Alextides (Restoration)
  //   05:29 - Catza (Restoration)
  //   06:35 - Meraned (Beast Mastery)
  //   07:41 - Rubiscodrage (Devastation)
  //
  //   Music:
  //   Song One
  //   Song Two
  //
  // With a single viewpoint there's no title or timeline, just when it was
  // created and the music.

  if (initial.start) {
    // All modern videos have this. It is possible legacy videos might not.
    final.tag += `Created by WCR at: ${getOBSFormattedDate(new Date(initial.start))}\n`;
  }

  if (!singlePov) {
    final.tag += `A YouTube compatible description timeline is below.\n`;

    segments.forEach((segment) => {
      let playerName = getPlayerName(segment.video);
      const playerSpecID = getPlayerSpecID(segment.video);

      if (!playerName) {
        // Should basically never happen but guard for it anyway.
        playerName = 'Unknown';
      }

      const spec =
        playerSpecID < 1 ? 'Unknown' : specializationById[playerSpecID].name;

      final.tag += '\n';
      final.tag += `${secToMmSs(segment.start)} - ${playerName} (${spec})`;
    });
  }

  if (songs.length > 0) {
    // Handy for crediting the songs when uploading somewhere. No times:
    // YouTube would read timestamped lines as a second set of chapters.
    final.tag += singlePov ? '\nMusic:' : '\n\nMusic:';

    [...songs]
      .sort((a, b) => a.start - b.start)
      .forEach((song) => {
        const name = path.basename(song.path, path.extname(song.path));
        final.tag += `\n${name}`;
      });
  }

  if (singlePov) {
    final.tag = final.tag.trim();

    // It's still that player's viewpoint, so keep them as the player, and
    // link back to the source video as for any other clip.
    final.parentVideoName = segments[0].video.videoName;
    final.parentVideoOffset = 0;
    return final;
  }

  final.player = {
    _GUID: 'WCR MultiPov GUID',
    _teamID: -1,
    _specID: -1,
    _name: 'WCR Multipov Name',
    _realm: 'WCR Multipov Realm',
    _region: 'WCR Multipov Region',
  };

  return final;
};

const getOBSFormattedDate = (date: Date) => {
  const toFixedDigits = (n: number, d: number) =>
    n.toLocaleString('en-US', { minimumIntegerDigits: d, useGrouping: false });

  const day = toFixedDigits(date.getDate(), 2);
  const month = toFixedDigits(date.getMonth() + 1, 2);
  const year = toFixedDigits(date.getFullYear(), 4);

  const secs = toFixedDigits(date.getSeconds(), 2);
  const mins = toFixedDigits(date.getMinutes(), 2);
  const hours = toFixedDigits(date.getHours(), 2);

  return `${year}-${month}-${day} ${hours}-${mins}-${secs}`;
};

/**
 * Check a disk has the required free space, including any files in the
 * directory currently.
 * @param dir folder to check
 * @param req size required in GB
 */
const checkDisk = async (dir: string, req: number) => {
  const files = await getSortedFiles(dir, '.*');
  let inUseBytes = 0;

  files.forEach((file) => {
    inUseBytes += file.size;
  });

  let space;

  try {
    space = await checkDiskSpace(dir);
  } catch (error) {
    // If we fail to check how much space is free then just log a warning and
    // return, we don't want to fail config validation in this case. See issue 478.
    console.warn('[Util] Failed to get free disk space from OS');
    console.warn(String(error));
    return;
  }

  const disk = space.diskPath;
  const freeBytes = space.free;
  const reqBytes = req * 1024 ** 3 - inUseBytes;

  if (freeBytes < reqBytes) {
    const msg = `Disk '${disk}' does not have enough free space, needs ${reqBytes / 1024 ** 3}GB but got ${freeBytes / 1024 ** 3}GB.`;
    console.error(`Disk check failed: ${msg}`);
    throw new Error(msg);
  }
};

const getWindowsRoot = (targetPath: string) => {
  return path.win32.parse(path.win32.resolve(targetPath)).root;
};

const getDriveFormatWindows = (
  targetPath: string,
): Promise<string | undefined> => {
  const root = getWindowsRoot(targetPath);

  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-Command',
        `[System.IO.DriveInfo]::new("${root}").DriveFormat`,
      ],
      { windowsHide: true },
      (error, stdout, stderr) => {
        if (error) {
          console.warn(
            '[Util] Failed to get drive format',
            targetPath,
            String(error),
            String(stderr).trim(),
          );

          resolve(undefined);
          return;
        }

        const driveFormat = String(stdout).trim();

        if (!driveFormat) {
          console.warn('[Util] Empty drive format returned', targetPath);
          resolve(undefined);
          return;
        }

        console.info('[Util] Drive format', driveFormat, 'for', targetPath);
        resolve(driveFormat);
      },
    );
  });
};

const getDriveFormat = async (
  targetPath: string,
): Promise<string | undefined> => {
  // this is only used on windows.
  // if this is needed on other platforms (eg, linux) in the future
  // this can be accomplished via shelling out to findmnt
  if (isWindows) {
    return getDriveFormatWindows(targetPath);
  }
  console.error('[Util] getDriveFormat called on non-Windows platform');
  return undefined;
};

/**
 * We use start as the preference here: the genuine start date of the activity.
 * It was only added for cloud support, so if it doesn't exist, fallback to
 * the mtime which is particularly worse on cloud storage. It worked fine on
 * disk storage where there is no upload delay.
 */
const reverseChronologicalVideoSort = (A: RendererVideo, B: RendererVideo) => {
  const metricA = A.start ? A.start : A.mtime;
  const metricB = B.start ? B.start : B.mtime;
  return metricB - metricA;
};

/**
 * Check if two dates are within sec of each other.
 */
const areDatesWithinSeconds = (d1: Date, d2: Date, sec: number) => {
  const differenceMilliseconds = Math.abs(d1.getTime() - d2.getTime());
  const millisecondsInMinute = sec * 1000; // 60 seconds * 1000 milliseconds
  return differenceMilliseconds <= millisecondsInMinute;
};

/**
 * Re-write the metadata file on disk with a flag saying the video should
 * NOT be loaded, and should be deleted at earliest conviencence.
 *
 * This helps us avoid any scenario where we attempt and fail to delete a
 * video open by the player.
 */
const markForVideoForDelete = async (videoPath: string) => {
  const metadata = await getMetadataForVideo(videoPath);
  metadata.delete = true;
  await writeMetadataFile(videoPath, metadata);
};

/**
 * Convert a RendererVideo type to a Metadata type, used when downloading
 * videos from cloud to disk.
 */
const rendererVideoToMetadata = (video: RendererVideo) => {
  const data = video as any;
  delete data.videoSource;
  delete data.videoName;
  delete data.mtime;
  delete data.isProtected;
  delete data.cloud;
  delete data.multiPov;
  delete data.uniqueId;
  return data as Metadata;
};

/**
 * Convert a CloudSignedMetadata object to a RendererVideo object.
 */
const cloudSignedMetadataToRendererVideo = (metadata: CloudSignedMetadata) => {
  // For cloud videos, the signed URLs are the sources.
  const videoSource = metadata.signedVideoKey;
  const uniqueId = `${metadata.videoName}-cloud`;

  // We don't want the signed properties themselves.
  const mutable: any = metadata;
  delete mutable.signedVideoKey;

  const video: RendererVideo = {
    ...mutable,
    videoSource,
    multiPov: [],
    cloud: true,
    isProtected: Boolean(mutable.protected),
    mtime: 0,
    uniqueId,
  };

  return video;
};

/**
 * Check if a file or folder exists.
 */
const exists = async (file: string) => {
  try {
    await fs.promises.access(file);
    return true;
  } catch {
    return false;
  }
};

/**
 * Check if the folder contains the managed.txt file indicating it is owned
 * by Warcraft Recorder.
 */
const isFolderOwned = async (dir: string) => {
  const file = path.join(dir, 'managed.txt');

  if (await exists(file)) {
    console.info('[Util] Ownership file exists in', dir);
    return true;
  }

  console.info('[Util] Ownership file does not exist in', dir);
  return false;
};

/**
 * Take ownership of a directory as the storage directory by writing a file to
 * indicate our ownership. This does the necessary checks that it doesn't contain
 * files we don't recognise first, to avoid the case where a user sets a storage
 * path that contains other files which Warcraft Recorder may go on to delete.
 * More context: https://github.com/aza547/wow-recorder/issues/400.
 */
const takeOwnershipStorageDir = async (dir: string) => {
  const helptext =
    'If you are setting up Warcraft Recorder for the first time, this folder should be empty.';

  const content = `
This folder is managed by Warcraft Recorder, files in it may be automatically 
created, modified or deleted. You should not manually modify or delete files in
this folder.

If you want to modify files outwith the Warcraft Recorder program, copy the
video files to another folder and operate on them there to avoid unexpected
side effects.
    `;

  const files = await fs.promises.readdir(dir);

  // Check for any files that don't match the extensions Warcraft
  // Recorder creates. We won't take ownership of a directory with
  // other files in it.
  const unexpected = files
    .filter((file) => !file.endsWith('.mp4'))
    .filter((file) => !file.endsWith('.json'))
    .filter((file) => !file.endsWith('.png'))
    .filter((file) => file !== '.temp')
    .filter((file) => file !== '.playback-cache')
    .filter((file) => file !== 'managed.txt')
    .filter((file) => file !== 'desktop.ini');

  if (unexpected.length > 0) {
    console.warn(
      '[Util] Found',
      unexpected.length,
      'unexpected files in storage dir',
      dir,
      unexpected,
    );

    throw new Error(`Can not take ownership of ${dir}. ${helptext}`);
  }

  // Ensure that every MP4 file we saw has a corresponding JSON and PNG file,
  // this covers the case that we've seen before where someone was otherwise
  // recording MP4s to the same directory as they configured Warcraft Recorder
  // to use.
  const mp4s = files.filter((file) => file.endsWith('.mp4'));

  for (let i = 0; i < mp4s.length; i++) {
    const mp4 = mp4s[i];
    const base = path.basename(mp4, '.mp4');

    const metadata = `${base}.json`;

    if (!files.includes(metadata)) {
      console.warn('[Util] Mismatch of files in storage dir', base);
      throw new Error(`Can not take ownership of ${dir}. ${helptext}`);
    }
  }

  const file = path.join(dir, 'managed.txt');
  await fs.promises.writeFile(file, content);
};

/**
 * Take ownership of a directory as the buffer directory by writing a file to
 * indicate our ownership. This does the necessary checks that it doesn't contain
 * files we don't recognise first, to avoid the case where a user sets a buffer
 * storage path that contains other files which Warcraft Recorder may go on to delete.
 * More context: https://github.com/aza547/wow-recorder/issues/400.
 */
const takeOwnershipBufferDir = async (dir: string) => {
  const helptext =
    'If you are setting up Warcraft Recorder for the first time, this folder should be empty.';

  const content =
    'This folder is managed by Warcraft Recorder, files in it may be automatically created, modified or deleted.';

  const files = await fs.promises.readdir(dir);

  const unexpected = files
    .filter((file) => !file.endsWith('.mp4'))
    .filter((file) => !file.endsWith('.mkv'))
    .filter((file) => file !== 'managed.txt');

  if (unexpected.length > 0) {
    console.warn(
      '[Util] Found',
      unexpected.length,
      'unexpected files in buffer dir',
      dir,
      unexpected,
    );

    throw new Error(`Can not take ownership of ${dir}. ${helptext}`);
  }

  const regex = /^\d{4}-\d{2}-\d{2} \d{2}-\d{2}-\d{2}.(mp4|mkv)$/;

  files
    .filter((file) => file.endsWith('.mp4') || file.endsWith('.mkv'))
    .forEach((file) => {
      const match = regex.test(file);

      if (!match) {
        console.warn('[Util] Unrecognized file in buffer dir', file);
        throw new Error(`Can not take ownership of ${dir}. ${helptext}`);
      }
    });

  const file = path.join(dir, 'managed.txt');
  await fs.promises.writeFile(file, content);
};

/**
 * Convience method to log an axios error.
 */
const logAxiosError = (msg: string, error: AxiosError) => {
  console.error(msg, {
    message: error.message,
    status: error.status,
    code: error.code,
    cause: error.cause,
    url: error.config?.url,
    rspStatus: error.response?.status,
    rspData: error.response?.data,
  });
};

/**
 * Custom protocol that enables the frontend to request MP4 files from disk.
 */
const handleSafeVodRequest = async (request: Request) => {
  try {
    const sliced = request.url.toString().slice('vod://wcr/'.length);
    const requestUrl = decodeURIComponent(sliced);

    if (!requestUrl) {
      console.error('[Util] Bad URL:', requestUrl);

      return new Response('', {
        status: 400,
        statusText: 'Bad URL',
      });
    }

    const filePath = Buffer.from(requestUrl)
      .toString('utf-8')
      .split('#')[0] // Remove any timestamps, the frontend handles those.
      .split('?')[0]; // Instant replay uses a param as a cache buster.

    if (!filePath.endsWith('.mp4')) {
      console.error('[Util] Not an MP4 file:', filePath);

      return new Response('', {
        status: 400,
        statusText: 'Must be MP4',
      });
    }

    let stats: Stats;

    try {
      // This will throw if the file doesn't exist.
      stats = await fspromise.stat(filePath);
    } catch (err) {
      console.error('[Util] Error stating file:', err, filePath);

      return new Response('', {
        status: 404,
        statusText: 'File Not Found',
      });
    }

    const fileSize = stats.size;
    const rangeHeader = request.headers.get('Range');

    if (rangeHeader) {
      const rangeParts = rangeHeader.replace(/bytes=/, '').split('-');
      const start = parseInt(rangeParts[0], 10);
      const end = rangeParts[1] ? parseInt(rangeParts[1], 10) : fileSize - 1;

      const chunkSize = end - start + 1;
      const stream = createReadStream(filePath, { start, end });
      const body = Readable.toWeb(stream);

      return new Response(body as ReadableStream<Uint8Array>, {
        status: 206,
        statusText: 'Partial Content',
        headers: {
          'Content-Range': `bytes ${start}-${end}/${fileSize}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': chunkSize.toString(),
          'Content-Type': 'video/mp4',
          'Cache-Control': 'no-cache',
        },
      });
    } else {
      const stream = createReadStream(filePath);
      const body = Readable.toWeb(stream);

      return new Response(body as ReadableStream<Uint8Array>, {
        status: 200,
        headers: {
          'Content-Length': fileSize.toString(),
          'Accept-Ranges': 'bytes',
          'Content-Type': 'video/mp4',
          'Cache-Control': 'no-cache',
        },
      });
    }
  } catch (error) {
    console.error('[Util] Protocol handler error:', error);

    return new Response('Internal Server Error', {
      status: 500,
      statusText: 'Internal Server Error',
    });
  }
};

const runFirstTimeSetupActionsObs = () => {
  const cfg = ConfigService.getInstance();

  const defaultEncoder =
    cfg.get<string>('obsRecEncoder') === ESupportedEncoders.OBS_X264;

  if (defaultEncoder) {
    // If this is first time setup, auto-pick an encoder for the user. Only do it
    // if the current value is the software encoder, as this is new in 7.0.0, all
    // users would be subject to it. This way, only the few people who really do
    // prefer the software encoder will be inconvenienced.
    console.info('[Util] Picking sensible OBS recorder encoder');
    const encoder = Recorder.getInstance().getSensibleEncoderDefault();
    cfg.set('obsRecEncoder', encoder);
  }
};

const runFirstTimeSetupActionsNoObs = () => {
  const cfg = ConfigService.getInstance();

  const isRetailConfigured =
    cfg.get<boolean>('recordRetail') && cfg.get<string>('retailLogPath');

  if (!isRetailConfigured) {
    console.info('[Util] Attempt to first time configure retail installation');

    for (let i = 0; i < wowInstallSearchPaths.length; i++) {
      const installPath = wowInstallSearchPaths[i] + '\\_retail_\\Logs';
      const installExists = existsSync(installPath);

      if (installExists) {
        console.info('[Util] Found retail WoW installation at', installPath);
        cfg.set('retailLogPath', installPath);
        cfg.set('recordRetail', true);
        break;
      }
    }
  }

  const isClassicConfigured =
    cfg.get<boolean>('recordClassic') && cfg.get<string>('classicLogPath');

  if (!isClassicConfigured) {
    console.info('[Util] Attempt to first time configure classic installation');

    for (let i = 0; i < wowInstallSearchPaths.length; i++) {
      const installPath = wowInstallSearchPaths[i] + '\\_classic_\\Logs';
      const installExists = existsSync(installPath);

      if (installExists) {
        console.info('[Util] Found classic WoW installation at', installPath);
        cfg.set('classicLogPath', installPath);
        cfg.set('recordClassic', true);
        break;
      }
    }
  }

  if (!cfg.get<string>('storagePath')) {
    console.info('[Util] Setting up default storage path');
    const baseVideoPath = app.getPath('userData');

    const initialStorageDir = path.join(
      baseVideoPath,
      'Warcraft Recorder Videos',
    );

    fs.mkdirSync(initialStorageDir, { recursive: true });
    cfg.set('storagePath', initialStorageDir);
  }
};

const createDiagsBundle = async (logPath: string): Promise<string> => {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');

  const timestamp =
    `${pad(now.getDate())}-${pad(now.getMonth() + 1)}-${String(now.getFullYear()).slice(-2)}-` +
    `${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;

  const bundleName = `wcr-diag-bundle-${timestamp}.zip`;
  const bundlePath = path.join(logPath, bundleName);

  const archive = new ZipArchive({ zlib: { level: 9 } });
  const output = fs.createWriteStream(bundlePath);

  return new Promise((resolve, reject) => {
    output.once('close', () => {
      console.info(
        `[Util] Created diagnostics bundle: ${bundleName} (${archive.pointer()} bytes)`,
      );
      resolve(bundlePath); // <-- return path here
    });

    archive.once('error', reject);
    output.once('error', reject);

    archive.pipe(output);
    archive.glob('**/*', { cwd: logPath, ignore: ['*.zip'] });
    archive.finalize();
  });
};

const resetActivityStatus = () => {
  send('updateActivityStatus', null);
};

const pushActivityStatus = (activity: Activity) => {
  const activityStatus: ActivityStatus = {
    category: activity.category,
    start: activity.startDate.getTime(),
  };

  send('updateActivityStatus', activityStatus);
};

const resetInstantReplayState = () => {
  send('updateInstantReplayState', null);
};

const refreshInstantReplayState = (activity: Activity) => {
  const recorder = Recorder.getInstance();
  const instantReplayFile = recorder.instantReplayFile;

  if (!instantReplayFile) {
    resetInstantReplayState();
    return;
  }

  const category = activity.category;

  const current: InstantReplayData = {
    path: instantReplayFile,
    flavour: activity.flavour,
    deaths: activity.deaths,
    category,
  };

  if (category === VideoCategory.MythicPlus) {
    const cm = activity as ChallengeModeDungeon;
    current.challengeModeTimeline = cm.timeline.map((s) => s.getRaw());
  } else if (category === VideoCategory.SoloShuffle) {
    const ss = activity as SoloShuffle;
    current.soloShuffleTimeline = ss.getTimelineSegments();
  }

  send('updateInstantReplayState', current);
};

const redactSignedUrls = (text: string) => {
  return text.replace(/(https?:\/\/[^\s?'"]+)\?[^\s'"]*/g, '$1?<redacted>');
};

const getMostRecentCombatLogModifiedTime = async (
  logPath: string,
): Promise<number> => {
  const logFiles = await getSortedFiles(
    logPath,
    'WoWCombatLog.*.txt',
    FileSortDirection.NewestFirst,
  );

  return logFiles.length > 0 ? logFiles[0].mtime : -1;
};

const startWatchingConfigWtf = (logPath: string, callback: () => void) => {
  const configPath = getConfigWtfPath(logPath);

  try {
    const watcher = fs.watch(configPath, callback);
    return watcher;
  } catch (err) {
    console.error('[Util] Failed to watch Config.wtf:', configPath, err);
  }

  return null;
};

export {
  writeMetadataFile,
  deleteVideoDisk,
  openSystemExplorer,
  fixPathWhenPackaged,
  getSortedVideos,
  getAvailableDisplays,
  getSortedFiles,
  tryUnlink,
  getMetadataForVideo,
  deferredPromiseHelper,
  getAssetPath,
  getWowFlavour,
  isPushToTalkHotkey,
  nextKeyPressPromise,
  nextMousePressPromise,
  convertUioHookEvent,
  getPromiseBomb,
  emitErrorReport,
  pauseErrorReports,
  resumeErrorReports,
  buildClipMetadata,
  buildKillVideoMetadata,
  isSinglePovKillVideo,
  getOBSFormattedDate,
  checkDisk,
  getMetadataFileNameForVideo,
  loadVideoDetailsDisk,
  reverseChronologicalVideoSort,
  areDatesWithinSeconds,
  markForVideoForDelete,
  rendererVideoToMetadata,
  cloudSignedMetadataToRendererVideo,
  exists,
  isFolderOwned,
  takeOwnershipStorageDir,
  takeOwnershipBufferDir,
  convertKoreanVideoCategory,
  isConfiguredHotKey,
  delayedDeleteVideo,
  logAxiosError,
  handleSafeVodRequest,
  runFirstTimeSetupActionsObs,
  runFirstTimeSetupActionsNoObs,
  checkAdvancedCombatLogging,
  getConfigWtfPath,
  getDriveFormat,
  createDiagsBundle,
  resetActivityStatus,
  pushActivityStatus,
  resetInstantReplayState,
  refreshInstantReplayState,
  getMostRecentCombatLogModifiedTime,
  startWatchingConfigWtf,
  redactSignedUrls,
};
