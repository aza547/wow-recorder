import path from 'path';
import { getBaseConfig } from '../utils/configUtils';
import DiskSizeMonitor from '../storage/DiskSizeMonitor';
import ConfigService from '../config/ConfigService';
import {
  CharacterFilter,
  CloudMetadata,
  DiskStatus,
  Flavour,
  KillVideoQueueItem,
  KillVideoSegment,
  KillVideoStatus,
  Metadata,
  RendererVideo,
  SaveStatus,
  UploadQueueItem,
  VideoQueueItem,
} from './types';
import {
  writeMetadataFile,
  getMetadataForVideo,
  rendererVideoToMetadata,
  getFileInfo,
  fixPathWhenPackaged,
  logAxiosError,
  buildKillVideoMetadata,
  isSinglePovKillVideo,
  getOBSFormattedDate,
  redactSignedUrls,
} from './util';
import { getKillVideoFilter, getKillVideoInputs } from './killVideoGraph';
import CloudClient from '../storage/CloudClient';
import CurrentEncounters from './CurrentEncounters';
import {
  calibrationChamberEncounters,
  categoryRecordingSettings,
} from './constants';
import { VideoCategory } from '../types/VideoCategory';
import { send } from './main';
import ffmpeg from 'fluent-ffmpeg';
import axios from 'axios';
import DiskClient from 'storage/DiskClient';
import Recorder from './Recorder';
import { promises as fspromise } from 'fs';

const atomicQueue = require('atomic-queue');

const devMode = process.env.NODE_ENV === 'development';
const isDebug = devMode || process.env.DEBUG_PROD === 'true';

// Use the dynamically linked ffmpeg.exe we package with OBS in noobs. This
// allows us to avoid including a static ffmpeg.exe which is an extra 60MB.
const ffmpegPathRel = 'node_modules/noobs/dist/bin/ffmpeg.exe';

// The main bundle is in release/app/dist/main in both dev and prod.
let ffmpegPathAbs = path.resolve(__dirname, '../../', ffmpegPathRel);

ffmpegPathAbs = fixPathWhenPackaged(ffmpegPathAbs);
ffmpeg.setFfmpegPath(ffmpegPathAbs);

export { ffmpegPathAbs };

const shouldUpload = (cfg: ConfigService, metadata: Metadata) => {
  const { category, flavour } = metadata;

  const upload = cfg.get<boolean>('cloudUpload');

  if (!upload) {
    console.info('[configUtils] Cloud upload is disabled');
    return false;
  }

  if (flavour === Flavour.Retail && !cfg.get<boolean>('cloudUploadRetail')) {
    console.info('[configUtils] Retail upload is disabled');
    return false;
  }

  if (flavour === Flavour.Classic && !cfg.get<boolean>('cloudUploadClassic')) {
    console.info('[configUtils] Classic upload is disabled');
    return false;
  }

  if (flavour === Flavour.Forever && !cfg.get<boolean>('cloudUploadForever')) {
    console.info('[configUtils] Forever upload is disabled');
    return false;
  }

  if (category === VideoCategory.Clips) {
    const uploadClips = cfg.get<boolean>('cloudUploadClips');
    console.info('[configUtils] Upload clip?', uploadClips);
    return uploadClips;
  }

  if (
    category === VideoCategory.Raids &&
    metadata.encounterID &&
    calibrationChamberEncounters.includes(metadata.encounterID)
  ) {
    const uploadCalibrationChamber = cfg.get<boolean>(
      'cloudUploadCalibrationChamber',
    );

    console.info(
      '[configUtils] Upload calibration chamber?',
      uploadCalibrationChamber,
    );

    return uploadCalibrationChamber;
  }

  const categoryConfig = categoryRecordingSettings[category];

  if (!categoryConfig) {
    console.info('[configUtils] Unrecognised category', category);
    return false;
  }

  const categoryAllowed = cfg.get<boolean>(categoryConfig.autoUploadKey);

  if (!categoryAllowed) {
    console.info('[configUtils] Configured to not upload:', category);
    return false;
  }

  if (category === VideoCategory.Raids) {
    const { difficulty, encounterID } = metadata;

    const uploadCurrentRaidOnly =
      flavour === Flavour.Retail &&
      cfg.get<boolean>('uploadCurrentRaidEncountersOnly');

    if (
      encounterID !== undefined &&
      uploadCurrentRaidOnly &&
      !CurrentEncounters.getInstance().isCurrent(encounterID)
    ) {
      console.warn('[configUtils] Wont upload, not a current encounter');
      return;
    }

    const orderedDifficulty = ['lfr', 'normal', 'heroic', 'mythic'];
    const orderedDifficultyIDs = ['LFR', 'N', 'HC', 'M'];

    const minDifficultyToUpload = cfg
      .get<string>('cloudUploadRaidMinDifficulty')
      .toLowerCase();

    if (difficulty === undefined) {
      console.info('[configUtils] Undefined difficulty, not blocking');
      return true;
    }

    const configuredIndex = orderedDifficulty.indexOf(minDifficultyToUpload);
    const actualIndex = orderedDifficultyIDs.indexOf(difficulty);

    if (actualIndex < 0) {
      console.info('[configUtils] Unrecognised difficulty, not blocking');
      return true;
    }

    if (actualIndex < configuredIndex) {
      console.info('[configUtils] Raid encounter below  upload threshold');
      return false;
    }
  }

  if (category === VideoCategory.MythicPlus) {
    const minKeystoneLevel = cfg.get<number>('cloudUploadDungeonMinLevel');
    const { keystoneLevel } = metadata;

    if (keystoneLevel === undefined) {
      console.info('[configUtils] Keystone level undefined, not blocking');
      return true;
    }

    if (keystoneLevel < minKeystoneLevel) {
      console.info('[configUtils] Keystone too low for upload');
      return false;
    }
  }

  const characterFilters = cfg.get<CharacterFilter[]>('characterUploadFilters');

  if (characterFilters.length > 0) {
    const { player } = metadata;

    if (!player) {
      console.info(
        '[configUtils] Not uploading as character filter enabled but player undefined',
      );
      return false;
    }

    const { _name, _realm } = player;

    if (!_name || !_realm) {
      console.info(
        '[configUtils] Not uploading as character filter enabled but player name or realm falsy',
        _name,
        _realm,
      );
      return false;
    }

    const matched = characterFilters.some((filter) => {
      return (
        filter.name.toLowerCase() === _name.toLowerCase() &&
        filter.realm.toLowerCase() === _realm.toLowerCase()
      );
    });

    if (!matched) {
      console.info(
        '[configUtils] Not uploading as',
        _name,
        _realm,
        'did not match any of the configured character filters.',
      );
      return false;
    }
  }

  console.info('[configUtils] Good to upload:', category);
  return true;
};

/**
 * A queue for cutting videos to size.
 */
export default class VideoProcessQueue {
  /**
   * Singleton instance.
   */
  private static instance: VideoProcessQueue;

  /**
   * Singleton instance accessor.
   */
  public static getInstance() {
    if (!this.instance) this.instance = new this();
    return this.instance;
  }

  /**
   * Atomic queue object for queueing cutting of videos.
   */
  private videoQueue: any;

  /**
   * Atomic queue object for queuing upload of videos, seperated from the
   * video queue as this can take a long time and we don't want to block further
   * video cuts behind uploads.
   */
  private uploadQueue: any;

  /**
   * Atomic queue object for queuing download of videos.
   */
  private downloadQueue: any;

  /**
   * The kill video queue re-encoder a video from multiple perspectives into a
   * single video file. This is naturally computationally expensive.
   */
  private killVideoQueue: any;

  /**
   * Config service handle.
   */
  private cfg = ConfigService.getInstance();

  /**
   * List of video file paths currently in the upload queue, or in
   * progress. Used to block subsequent attempts to queue the same
   * operation.
   */
  private inProgressUploads: string[] = [];

  /**
   * List of video names currently in the download queue, or in
   * progress. Used to block subsequent attempts to queeue the same
   * operation.
   */
  private inProgressDownloads: string[] = [];

  /**
   * List of kill video job uuids currently in in the queue for
   * processing, or in progress currently.
   */
  private inProgressKillVideos: string[] = [];

  /**
   * Constructor.
   */
  private constructor() {
    this.videoQueue = this.createVideoQueue();
    this.uploadQueue = this.createUploadQueue();
    this.downloadQueue = this.createDownloadQueue();
    this.killVideoQueue = this.createKillVideoQueue();
  }

  private createVideoQueue() {
    const worker = this.processVideoQueueItem.bind(this);
    const settings = { concurrency: 1 };
    const queue = atomicQueue(worker, settings);

    queue
      .on('error', (err: unknown) => {
        VideoProcessQueue.errorProcessingVideo(err);
      })
      .on('idle', () => {
        this.videoQueueEmpty();
      });

    queue.pool
      .on('start', (data: VideoQueueItem) => {
        this.startedProcessingVideo(data);
      })
      .on(
        'finish',
        (saved: VideoCategory | undefined, data: VideoQueueItem) => {
          this.finishProcessingVideo(data, saved);
        },
      );
    return queue;
  }

  private createUploadQueue() {
    const worker = this.processUploadQueueItem.bind(this);
    const settings = { concurrency: 1 };
    const queue = atomicQueue(worker, settings);

    /* eslint-disable prettier/prettier */
    queue
      .on('error', VideoProcessQueue.errorUploadingVideo)
      .on('idle', () => { this.uploadQueueEmpty() });

    queue.pool
      .on('start', (item: UploadQueueItem) => { this.startedUploadingVideo(item) })
      .on('finish', async (_: unknown, item: UploadQueueItem) => { await this.finishUploadingVideo(item) });
    /* eslint-enable prettier/prettier */

    return queue;
  }

  private createDownloadQueue() {
    const worker = this.processDownloadQueueItem.bind(this);
    const settings = { concurrency: 1 };
    const queue = atomicQueue(worker, settings);

    /* eslint-disable prettier/prettier */
    queue
      .on('error', VideoProcessQueue.errorDownloadingVideo)
      .on('idle', () => { this.downloadQueueEmpty() });

    queue.pool
      .on('start', (video: RendererVideo) => { this.startedDownloadingVideo(video) })
      .on('finish', async (_: unknown, video: RendererVideo) => { await this.finishDownloadingVideo(video) });
    /* eslint-enable prettier/prettier */

    return queue;
  }

  private createKillVideoQueue() {
    const worker = this.processKillVideoQueueItem.bind(this);
    const settings = { concurrency: 1 };
    const queue = atomicQueue(worker, settings);

    /* eslint-disable prettier/prettier */
    queue
      .on('error', VideoProcessQueue.errorKillVideo)
      .on('idle', () => { this.videoQueueEmpty() });

    queue.pool
      .on('start', (item: KillVideoQueueItem) => { this.startedProcessingKillVideo(item) })
      .on('finish', (saved: VideoCategory | undefined, item: KillVideoQueueItem) => { this.finishProcessingKillVideo(item, saved) });
    /* eslint-enable prettier/prettier */

    return queue;
  }

  /**
   * Add a video to the queue for processing, the processing it undergoes is
   * dictated by the input. This is the only public method on this class.
   */
  public queueVideo = async (item: VideoQueueItem) => {
    console.info('[VideoProcessQueue] Queuing video for processing', item);
    this.videoQueue.write(item);
  };

  /**
   * Queue a video for upload.
   */
  public queueUpload = async (item: UploadQueueItem) => {
    const alreadyQueued = this.inProgressUploads.includes(item.path);

    if (alreadyQueued) {
      console.warn('[VideoProcessQueue] Upload already queued', item.path);
      return;
    }

    console.info('[VideoProcessQueue] Queuing video for upload', item.path);
    this.inProgressUploads.push(item.path);
    this.uploadQueue.write(item);

    const queued = Math.max(0, this.inProgressUploads.length);
    send('updateUploadQueueLength', queued);
  };

  /**
   * Queue a video for download.
   */
  public queueDownload = async (video: RendererVideo) => {
    const { videoName } = video;
    const alreadyQueued = this.inProgressDownloads.includes(video.videoName);

    if (alreadyQueued) {
      console.warn('[VideoProcessQueue] Download already queued', videoName);
      return;
    }

    console.info('[VideoProcessQueue] Queuing video for download', videoName);
    this.inProgressDownloads.push(videoName);
    this.downloadQueue.write(video);

    const queued = Math.max(0, this.inProgressDownloads.length);
    send('updateDownloadQueueLength', queued);
  };

  /**
   * Queue up a kill video for creation.
   */
  public queueCreateKillVideo = async (item: KillVideoQueueItem) => {
    console.info('[VideoProcessQueue] Queue kill video for processing');
    this.inProgressKillVideos.push(item.uuid);
    this.killVideoQueue.write(item);
  };

  /**
   * Process a video by cutting it to size and saving it to disk, also
   * writes out the metadata JSON file.
   */
  private async processVideoQueueItem(
    data: VideoQueueItem,
    done: (err: unknown, saved?: VideoCategory) => void,
  ): Promise<void> {
    let saved: VideoCategory | undefined;

    try {
      const outputDir = this.cfg.get<string>('storagePath');

      // In a lot of cases this is basically just a copy. But this also
      // covers the cases where we're cutting a section off the end of
      // the video due to a timeout.
      const videoPath = await this.cutVideo(data, outputDir);

      // Add the size of the newly cut video. We can't do this earlier
      // as the size will change when we cut/remux.
      const stat = await fspromise.stat(videoPath);
      data.metadata.size = stat.size;

      await writeMetadataFile(videoPath, data.metadata);

      const readyToUpload = await CloudClient.getInstance().ready();
      const upload = readyToUpload && shouldUpload(this.cfg, data.metadata);

      if (upload) {
        const item: UploadQueueItem = { path: videoPath };
        this.queueUpload(item);
      }

      saved = data.metadata.category;
    } catch (error) {
      console.error(
        '[VideoProcessQueue] Error processing video:',
        String(error),
      );
    }

    // The category, if saved, is handed to the pool's finish event.
    done(undefined, saved);
  }

  /**
   * Upload a video to the cloud store.
   */
  private async processUploadQueueItem(
    item: UploadQueueItem,
    done: () => void,
  ): Promise<void> {
    let lastProgress = 0;

    // Decide if we need to use a rate limit or not. Setting to -1 is unlimited.
    const rateLimit = this.cfg.get<boolean>('cloudUploadRateLimit')
      ? this.cfg.get<number>('cloudUploadRateLimitMbps')
      : -1;

    const progressCallback = (progress: number) => {
      if (progress === lastProgress) {
        return;
      }

      send('updateUploadProgress', progress);
      lastProgress = progress;
    };

    const client = CloudClient.getInstance();

    try {
      // Upload the video first, this can take a bit of time, and don't want
      // to confuse the frontend by having metadata without video.
      await client.putFile(item.path, rateLimit, progressCallback);
      progressCallback(100);

      // Now add the metadata.
      const metadata = await getMetadataForVideo(item.path);

      const cloudMetadata: CloudMetadata = {
        ...metadata,
        start: metadata.start || 0,
        uniqueHash: metadata.uniqueHash || '',
        videoName: path.basename(item.path, '.mp4'),
        videoKey: path.basename(item.path),
      };

      if (cloudMetadata.level) {
        // The string "level" isn't a valid SQL column name, in new videos we
        // use the keystoneLevel entry in the metadata, but if we're uploading
        // an old video correct it here at the point of upload.
        cloudMetadata.keystoneLevel = cloudMetadata.level;
        delete cloudMetadata.level;
      }

      if (cloudMetadata.start === 0) {
        // Another "old videos don't have..." bug, this time for the start
        // parameter, which causes dates to be wrong in the UI. Grab the date
        // from the video file on disk.
        const stats = await getFileInfo(item.path);
        cloudMetadata.start = stats.mtime;
      }

      await client.postVideo(cloudMetadata);
    } catch (error) {
      if (axios.isAxiosError(error)) {
        const msg = '[CloudClient] Axios error processing video';
        logAxiosError(msg, error);
      } else {
        console.error('[CloudClient] Error processing video', error);
      }

      progressCallback(100);
    }

    done();
  }

  /**
   * Download a video from the cloud store to disk. This won't remove it from
   * the cloud store.
   */
  private async processDownloadQueueItem(
    video: RendererVideo,
    done: () => void,
  ): Promise<void> {
    const storageDir = this.cfg.get<string>('storagePath');
    const { videoName, videoSource } = video;

    let lastProgress = 0;

    const progressCallback = (progress: number) => {
      if (progress === lastProgress) {
        return;
      }

      send('updateDownloadProgress', progress);
      lastProgress = progress;
    };

    const client = CloudClient.getInstance();

    try {
      await client.getAsFile(
        `${videoName}.mp4`,
        videoSource,
        storageDir,
        progressCallback,
      );

      // Spread to force this to be cloned, avoiding modifying the original input,
      // which is used again later. This manifested as a bug that prevented us clearing
      // the entry from the inProgressDownloads when done, meaning that a repeated
      // attempt to download would fail.
      const metadata = rendererVideoToMetadata({ ...video });
      const videoPath = path.join(storageDir, `${videoName}.mp4`);
      await writeMetadataFile(videoPath, metadata);
    } catch (error) {
      console.error(
        '[VideoProcessQueue] Error downloading video:',
        String(error),
      );
    }

    done();
  }

  /**
   * Create a kill video. This is CPU intensive and involves re-encoding. We
   * build a complex filter graph to stitch together the different perspectives
   * with video and audio transitions.
   */
  private async processKillVideoQueueItem(
    item: KillVideoQueueItem,
    done: (err: unknown, saved?: VideoCategory) => void,
  ): Promise<void> {
    if (item.segments.length < 1) {
      // Programmer error. Can't make a kill video from nothing.
      console.error('[VideoProcessQueue] No segments for kill video');
      done(undefined);
      return;
    }

    const first = item.segments[0].video;
    const videoPath = VideoProcessQueue.prepareKillVideoPath(item.segments);
    const audioMap = VideoProcessQueue.prepareKillVideoAudioMap();
    const inputs = getKillVideoInputs(item);
    const filter = getKillVideoFilter(item, inputs);
    console.info('[VideoProcessQueue] Generated filter:', filter);

    const fn = ffmpeg()
      .complexFilter(filter)
      .outputOption('-movflags +faststart')
      .outputOption('-map [v]')
      .outputOptions(audioMap)
      .outputOption('-shortest')
      .outputOption('-c:v libx264')
      .outputOption('-crf 22') // Matches "Ultra" in the Recorder.
      .outputOption('-c:a aac')
      .outputOption('-preset fast')
      .outputOption('-pix_fmt yuv420p')
      .outputOption('-xerror') // Die on error.
      .output(videoPath);

    // The order inputs are added in is the input index the filter graph
    // refers to them by: the videos, then the music.
    inputs.videos.forEach((src) => {
      console.info(
        '[VideoProcessQueue] Adding source to ffmpeg:',
        redactSignedUrls(src),
      );

      fn.input(src);

      if (src.startsWith('https://')) {
        // A cloud video, read straight from storage over HTTP.
        fn.inputOptions(VideoProcessQueue.remoteInputOptions);
      }
    });

    inputs.songs.forEach(({ song }) => {
      console.info('[VideoProcessQueue] Adding song to ffmpeg:', song);
      fn.input(song.path);
    });

    let saved: VideoCategory | undefined;

    try {
      console.time(`[VideoProcessQueue] Create ${item.uuid} kill video`);

      // The ffmpeg command is constructed so now do the actual work. A
      // reminder: this is a full re-encode and is computationally expensive.
      await VideoProcessQueue.ffmpegWrapper(
        fn,
        'Make kill Video',
        (progress: number) => this.onKillVideoProgress(progress),
      );

      console.timeEnd(`[VideoProcessQueue] Create ${item.uuid} kill video`);

      // Ffmpeg is done. Write out the metadata for the newly generated clip.
      const baseMetadata = rendererVideoToMetadata({ ...first }); // Close as will mutate.
      const metadata = buildKillVideoMetadata(
        baseMetadata,
        item.segments,
        inputs.songs.map(({ song }) => song),
      );
      await writeMetadataFile(videoPath, metadata);
      saved = metadata.category;

      const readyToUpload = await CloudClient.getInstance().ready();
      const upload = readyToUpload && shouldUpload(this.cfg, metadata);

      if (upload) {
        const item: UploadQueueItem = { path: videoPath };
        this.queueUpload(item);
      }
    } finally {
      // The category, if saved, is handed to the pool's finish event.
      done(undefined, saved);
    }
  }

  /**
   * Push kill video encoding progress to the frontend.
   */
  private onKillVideoProgress(progress: number) {
    const queued = Math.max(0, this.inProgressKillVideos.length);
    const perc = Math.round(progress);
    const status: KillVideoStatus = { queued, perc };
    send('updateKillVideoStatus', status);
  }

  /**
   * Log an error processing the video.
   */
  private static errorProcessingVideo(err: unknown) {
    console.error('[VideoProcessQueue] Error processing video', String(err));
  }

  /**
   * Log an error uploading the video.
   */
  private static errorUploadingVideo(err: unknown) {
    console.error('[VideoProcessQueue] Error uploading video', String(err));
  }

  /**
   * Log an error downloading the video.
   */
  private static errorDownloadingVideo(err: unknown) {
    console.error('[VideoProcessQueue] Error downloading video', String(err));
  }

  /**
   * Log an error processing a kill video.
   */
  private static errorKillVideo(err: unknown) {
    console.error('[VideoProcessQueue] Error creating kill video', String(err));
  }

  /**
   * Log we are starting the processing and update the saving status icon.
   */
  private startedProcessingVideo(item: VideoQueueItem) {
    console.info('[VideoProcessQueue] Now processing video', item.source);
    send('updateSaveStatus', SaveStatus.Saving);
  }

  /**
   * Log we are done, and update the saving status icon and refresh the
   * frontend. If the video saved, tell the frontend which category it went
   * to, after the refresh so the new count is already showing.
   */
  private async finishProcessingVideo(
    item: VideoQueueItem,
    saved: VideoCategory | undefined,
  ) {
    console.info('[VideoProcessQueue] Finished processing video', item.source);
    send('updateSaveStatus', SaveStatus.NotSaving);
    DiskClient.getInstance().refreshStatus();
    await DiskClient.getInstance().refreshVideos();

    if (saved) {
      send('videoSaved', saved);
    }
  }

  /**
   * Actions on starting the processing of a kill video.
   */
  private startedProcessingKillVideo(item: KillVideoQueueItem) {
    console.info('[VideoProcessQueue] Now processing kill video');

    const status: KillVideoStatus = {
      queued: Math.max(0, this.inProgressKillVideos.length),
      perc: 0,
    };

    send('updateKillVideoStatus', status);
  }

  /**
   * Actions on finishing processing a kill video. If it saved, tell the
   * frontend which category it went to, after the refresh so the new count
   * is already showing.
   */
  private async finishProcessingKillVideo(
    item: KillVideoQueueItem,
    saved: VideoCategory | undefined,
  ) {
    console.info('[VideoProcessQueue] Finished processing kill video');

    this.inProgressKillVideos = this.inProgressKillVideos.filter(
      (id) => id !== item.uuid,
    );

    const status: KillVideoStatus = {
      perc: 0,
      queued: Math.max(0, this.inProgressKillVideos.length),
    };

    send('updateKillVideoStatus', status);
    DiskClient.getInstance().refreshStatus();
    await DiskClient.getInstance().refreshVideos();

    if (saved) {
      send('videoSaved', saved);
    }
  }

  /**
   * Called on the start of an upload. Set the upload bar to zero and log.
   */
  private startedUploadingVideo(item: UploadQueueItem) {
    console.info('[VideoProcessQueue] Now uploading video', item.path);
    const queued = Math.max(0, this.inProgressUploads.length);
    send('updateUploadProgress', 0);
    send('updateUploadQueueLength', queued);
  }

  /**
   * Called on the end of an upload.
   */
  private finishUploadingVideo(item: UploadQueueItem) {
    console.info('[VideoProcessQueue] Finished uploading video', item.path);

    this.inProgressUploads = this.inProgressUploads.filter(
      (p) => p !== item.path,
    );

    const queued = Math.max(0, this.inProgressUploads.length);
    send('updateUploadQueueLength', queued);
  }

  /**
   * Called on the start of a download. Set the download bar to zero and log.
   */
  private startedDownloadingVideo(video: RendererVideo) {
    const { videoName } = video;
    console.info('[VideoProcessQueue] Now downloading video', videoName);
    const queued = Math.max(0, this.inProgressDownloads.length);
    send('updateDownloadProgress', 0);
    send('updateDownloadQueueLength', queued);
  }

  /**
   * Called on the end of an upload.
   */
  private async finishDownloadingVideo(video: RendererVideo) {
    const { videoName } = video;
    console.info('[VideoProcessQueue] Finished downloading video', videoName);

    this.inProgressDownloads = this.inProgressDownloads.filter(
      (p) => p !== videoName,
    );

    const queued = Math.max(0, this.inProgressDownloads.length);
    send('updateDownloadQueueLength', queued);

    DiskClient.getInstance().refreshStatus();
    DiskClient.getInstance().refreshVideos();
  }

  /**
   * Run actions on the queue being empty.
   */
  private async videoQueueEmpty() {
    console.info('[VideoProcessQueue] Video processing queue empty');

    // Run the size monitor.
    const sizeMonitor = new DiskSizeMonitor();
    await sizeMonitor.run();

    // Tidy the recording dir.
    const cfg = ConfigService.getInstance();
    const { obsPath } = getBaseConfig(cfg);
    await Recorder.getInstance().cleanup(obsPath);

    // Update the frontend with the new usage.
    const usage = await sizeMonitor.usage();

    const limit = cfg.get<boolean>('storageLimit')
      ? cfg.get<number>('maxStorage') * 1024 ** 3
      : 0; // Historically we used 0 to indicate no limit.

    const status: DiskStatus = {
      usage,
      limit,
    };

    send('updateDiskStatus', status);
  }

  /**
   * Run actions on the upload queue being empty.
   */
  private async uploadQueueEmpty() {
    console.info('[VideoProcessQueue] Upload processing queue empty');
  }

  /**
   * Run actions on the download queue being empty.
   */
  private async downloadQueueEmpty() {
    console.info('[VideoProcessQueue] Download processing queue empty');
    const sizeMonitor = new DiskSizeMonitor();
    sizeMonitor.run();
    const usage = await sizeMonitor.usage();

    const cfg = ConfigService.getInstance();

    const limit = cfg.get<boolean>('storageLimit')
      ? cfg.get<number>('maxStorage') * 1024 ** 3
      : 0; // Historically we used 0 to indicate no limit.

    const status: DiskStatus = {
      usage,
      limit,
    };

    send('updateDiskStatus', status);
  }

  /**
   * Sanitize a filename and replace all invalid characters with a space.
   *
   * Multiple consecutive invalid characters will be replaced by a single space.
   * Multiple consecutive spaces will be replaced by a single space.
   */
  private static sanitizeFilename(filename: string): string {
    return filename
      .replace(/[<>:"/|?*]/g, ' ') // Replace all invalid characters with space
      .replace(/ +/g, ' '); // Replace multiple spaces with a single space
  }

  /**
   * Returns the full path for a video cut operation's output file.
   */
  private static getOutputVideoPath(data: VideoQueueItem, outputDir: string) {
    let videoName = data.name;

    if (data.suffix) {
      videoName += ' - ';
      videoName += data.suffix;
    }

    videoName = VideoProcessQueue.sanitizeFilename(videoName);

    // Always output MP4. MKV is just an intermediate format.
    return path.join(outputDir, `${videoName}.mp4`);
  }

  /**
   * This can be called either to cut a clip, or to cut a video on
   * finishing. Keep in mind that a video finishing may have a duration
   * less than the source video, if the recording was stopped by a log
   * timeout.
   */
  private async cutVideo(
    data: VideoQueueItem,
    outputDir: string,
  ): Promise<string> {
    console.info('[VideoProcessQueue] Cutting video:', {
      name: data.name,
      source: data.source,
      outputDir,
      suffix: data.suffix,
      offset: data.offset,
      duration: data.duration,
    });

    let start = data.offset;

    if (data.offset < 0) {
      console.warn('[VideoProcessQueue] Negative offset set to zero');
      start = 0; // Sanity check.
    }

    const outputPath = VideoProcessQueue.getOutputVideoPath(data, outputDir);

    const fn = ffmpeg(data.source)
      .setStartTime(start)
      .setDuration(data.duration)
      // Crucially we copy the video and audio, so we don't do any
      // re-encoding which would take time and CPU.
      .withVideoCodec('copy')
      .withAudioCodec('copy')
      // This argument is "map all streams as they are from the 0th input".
      // FFmpeg otherwise selects only one audio stream. Modern WCR recordings
      // contain six, but historically the noobs library only included one so
      // we need to handle both cases.
      .outputOption('-map 0')
      // Avoid any negative timestamps, which can cause issues with
      // some players, but does extend the video slightly depending on
      // the keyframe alignment.
      .outputOption('-avoid_negative_ts make_zero')
      .outputOption('-movflags +faststart')
      .output(outputPath);

    let timemark: string | undefined;

    if (data.interrupted) {
      // The activity can continue after OBS stops writing the recording.
      fn.on('progress', (progress: { timemark: string }) => {
        timemark = progress.timemark;
      });
    }

    console.time('[VideoProcessQueue] Video cut took:');
    await VideoProcessQueue.ffmpegWrapper(fn, 'Video cut');
    console.timeEnd('[VideoProcessQueue] Video cut took:');

    if (data.interrupted) {
      const outputDuration = timemark
        ? timemark
            .split(':')
            .reduce((seconds, part) => seconds * 60 + Number(part), 0)
        : NaN;

      if (!Number.isFinite(outputDuration) || outputDuration <= 0) {
        throw new Error(
          `[VideoProcessQueue] Failed to determine interrupted recording duration for ${outputPath}: invalid FFmpeg timemark ${timemark ?? 'none'}`,
        );
      }

      const duration = Math.min(data.duration, outputDuration);

      if (duration !== data.metadata.duration) {
        console.info(
          `[VideoProcessQueue] Adjust interrupted recording duration for ${outputPath} from ${data.metadata.duration} to ${duration} seconds`,
        );
      }

      data.metadata.duration = duration;
    }

    return outputPath;
  }

  /**
   * Input options for a video read over HTTP, to survive the connection
   * dropping part way through a long encode.
   */
  private static remoteInputOptions = [
    '-reconnect 1',
    '-reconnect_on_network_error 1',
    '-reconnect_on_http_error 5xx',
    '-reconnect_delay_max 7',
    '-rw_timeout 15000000',
  ];

  /**
   * An async wrapper around ffmpeg-fluent to avoid a bunch of horrible promise
   * wrapping indented code being repeated.
   *
   * @param fn the ffmpeg function to wrap
   * @param descr a description of the command for logging
   */
  private static async ffmpegWrapper(
    fn: ffmpeg.FfmpegCommand,
    descr: string,
    progressCallback?: (progress: number) => void,
  ): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const handleErr = (err: unknown) => {
        const msg = `[VideoProcessQueue] ${descr} failed! ${redactSignedUrls(String(err))}`;
        console.error(msg);
        reject(msg);
      };

      const handleEnd = async (err: unknown) => {
        if (err) handleErr(err);
        resolve();
      };

      const handleStart = (cmd: string) =>
        console.info(
          '[VideoProcessQueue] FFmpeg command:',
          redactSignedUrls(cmd),
        );

      const handleStderr = (cmd: string) => {
        // This is very verbose, so just do it if we're in debug mode.
        if (isDebug) {
          console.info(
            '[VideoProcessQueue] FFmpeg stderr:',
            redactSignedUrls(cmd),
          );
        }
      };

      const onProgress = (progress: {
        frames: number;
        currentFps: number;
        currentKbps: number;
        targetSize: number;
        timemark: string;
        percent?: number | undefined;
      }) => {
        console.info(
          '[VideoProcessQueue] Ffmpeg task:',
          descr,
          'progress:',
          progress.percent?.toFixed(0),
          '%',
        );

        if (
          progressCallback &&
          progress.percent !== undefined && // Technically covered by isFinite but typescript is dumb.
          Number.isFinite(progress.percent) // Sometimes ffmpeg-fluent gives NaN.
        ) {
          progressCallback(progress.percent);
        }
      };

      fn.on('start', handleStart)
        .on('end', handleEnd)
        .on('error', handleErr)
        .on('stderr', handleStderr)
        .on('progress', onProgress)
        .run();
    });
  }

  /**
   * Prepare and return the output path for a kill video.
   */
  private static prepareKillVideoPath(segments: KillVideoSegment[]) {
    // We checked earlier that segments isn't empty so not
    // worrying about checking for undefined here.
    const { video } = segments[0];
    let videoName: string;

    if (isSinglePovKillVideo(segments)) {
      // Just the one viewpoint, so keep the name of the original.
      videoName = video.videoName;
    } else {
      const videoDate = video.start ?? video.mtime;
      videoName = getOBSFormattedDate(new Date(videoDate));
      videoName += ` - Multi-viewpoint`;

      if (video.encounterName && video.difficulty) {
        // We should always have these fields for raids, and raids are
        // the only supported kill video category.
        videoName += ` - ${video.encounterName}`;
        videoName += ` [${video.difficulty}]`;
      }
    }

    videoName += ` - Rendered at ${getOBSFormattedDate(new Date())}`;
    // Encounter metadata can contain characters Windows rejects in filenames,
    // so apply the same sanitizer used for normal video cuts.
    videoName = VideoProcessQueue.sanitizeFilename(videoName);
    const storageDir = ConfigService.getInstance().get<string>('storagePath');
    const videoPath = path.join(storageDir, `${videoName}.mp4`);

    console.info('[VideoProcessQueue] Kill video path:', videoPath);
    return videoPath;
  }

  /**
   * Prepare and return the audio map for a kill video.
   */
  private static prepareKillVideoAudioMap() {
    const map = Array.from({ length: 6 }, (_, track) => `-map [a${track}]`);
    console.info('[VideoProcessQueue] Audio map filter:', map);
    return map;
  }
}
