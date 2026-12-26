import noobs, { PerformanceStats } from 'noobs';
import { RecorderPerformance, RecorderPerformanceSample } from './types';

type Sample = Omit<RecorderPerformanceSample, 'secondsAgo'> & { time: number };

/**
 * Monitors how well OBS is keeping up, for display in the UI and for logging.
 *
 * The history covers either the replay buffer, or if there is a recording in
 * progress, that recording. It excludes any footage a recording takes from the
 * replay buffer.
 */
export default class PerformanceMonitor {
  private sampleIntervalMs = 1000;

  /**
   * The most samples to send to the UI. A long recording has far more than can
   * be sensibly drawn.
   */
  private maxDisplaySamples = 120;

  private timer?: NodeJS.Timeout;

  private bufferSeconds = 60;

  /**
   * One sample per second, oldest first.
   */
  private history: Sample[] = [];

  /**
   * The frame counts from OBS are cumulative, so these are the baselines we
   * compare to. The first two are null if there is no output or recording.
   */
  private outputStart: PerformanceStats | null = null;
  private recordingStart: PerformanceStats | null = null;
  private lastSample: PerformanceStats | null = null;

  /**
   * Start monitoring. OBS must be initialized.
   */
  public start() {
    this.timer = setInterval(() => this.sample(), this.sampleIntervalMs);
  }

  /**
   * Stop monitoring. This must be called before OBS is shutdown.
   */
  public stop() {
    clearInterval(this.timer);
    this.timer = undefined;
  }

  public setBufferSeconds(seconds: number) {
    this.bufferSeconds = seconds;
    this.trimHistory();
  }

  /**
   * Call when OBS starts writing to the replay buffer.
   */
  public onOutputStart() {
    this.outputStart = noobs.GetPerformanceStats();
    this.lastSample = this.outputStart;
    this.history = [];
  }

  /**
   * Call when the replay buffer is converted to a recording.
   */
  public onRecordingStart() {
    this.recordingStart = noobs.GetPerformanceStats();
    this.lastSample = this.recordingStart;
    this.history = [];
  }

  /**
   * Call when OBS has stopped, regardless of if there was a recording.
   */
  public onOutputStop() {
    this.outputStart = null;
    this.recordingStart = null;
    this.lastSample = null;
    this.trimHistory();
  }

  /**
   * Log how many frames were lost during a recording, to help diagnose reports
   * of choppy videos. No-op if there is no recording in progress.
   */
  public logRecording() {
    if (!this.recordingStart) {
      return;
    }

    const stats = noobs.GetPerformanceStats();

    console.info('[PerformanceMonitor] Recording performance:', {
      ...PerformanceMonitor.getFrameCounts(this.recordingStart, stats),
      targetFps: stats.targetFps,
      activeFps: stats.activeFps,
      renderTimeMs: stats.averageFrameTimeMs,
    });
  }

  /**
   * Get the current performance and the history. Returns null if we're not
   * monitoring.
   */
  public getPerformance(): RecorderPerformance | null {
    if (!this.timer) {
      return null;
    }

    const stats = noobs.GetPerformanceStats();
    const start = this.recordingStart ?? this.outputStart;

    return {
      activeFps: stats.activeFps,
      targetFps: stats.targetFps,
      renderTimeMs: stats.averageFrameTimeMs,
      frames: start && PerformanceMonitor.getFrameCounts(start, stats),
      historySeconds: this.getHistorySeconds(),
      history: this.getDisplayHistory(),
      averageMissedPercentage: PerformanceMonitor.getAverage(
        this.history.map((s) => s.missedPercentage),
      ),
      averageSkippedPercentage: PerformanceMonitor.getAverage(
        this.history.map((s) => s.skippedPercentage),
      ),
    };
  }

  private sample() {
    const stats = noobs.GetPerformanceStats();
    const time = performance.now(); // Unaffected by system clock changes.

    const frames =
      this.lastSample &&
      PerformanceMonitor.getFrameCounts(this.lastSample, stats);

    this.history.push({
      time,
      activeFps: stats.activeFps,
      targetFps: stats.targetFps,
      renderTimeMs: stats.averageFrameTimeMs,
      missedPercentage:
        frames &&
        PerformanceMonitor.getPercentage(frames.missed, frames.rendered),
      skippedPercentage:
        frames &&
        PerformanceMonitor.getPercentage(frames.skipped, frames.encoded),
    });

    if (this.outputStart) {
      this.lastSample = stats;
    }

    this.trimHistory();
  }

  /**
   * Drop anything that is no longer in the replay buffer. No-op if there is a
   * recording in progress, as then the history covers all of it.
   */
  private trimHistory() {
    if (this.recordingStart) {
      return;
    }

    // Allow half a sample extra, as the samples aren't exactly a second apart.
    // Otherwise the period covered flickers when the replay buffer is full.
    const maxAgeMs = this.bufferSeconds * 1000 + this.sampleIntervalMs / 2;
    const oldest = performance.now() - maxAgeMs;
    this.history = this.history.filter((s) => s.time >= oldest);
  }

  /**
   * Get the period of time the history covers. This grows as the replay buffer
   * fills up, or for as long as a recording lasts.
   */
  private getHistorySeconds() {
    const first = this.history.at(0)?.time ?? 0;
    const last = this.history.at(-1)?.time ?? 0;
    return Math.max(1, Math.round((last - first) / 1000));
  }

  /**
   * Get the history, reduced to a number of samples that can be sensibly
   * drawn. Each covers an equal period of time and has the worst values from
   * it, so that brief problems aren't hidden.
   */
  private getDisplayHistory(): RecorderPerformanceSample[] {
    const now = this.history.at(-1)?.time ?? 0;
    const seconds = this.getHistorySeconds() / this.maxDisplaySamples;
    const groupMs = Math.ceil(seconds) * 1000;

    // Group on the absolute time, so that samples don't move between groups
    // as time passes. That would make the graph flicker.
    const groups = new Map<number, Sample>();

    this.history.forEach((sample) => {
      const key =
        groupMs > this.sampleIntervalMs
          ? Math.floor(sample.time / groupMs)
          : sample.time;

      const group = groups.get(key);

      groups.set(
        key,
        group ? PerformanceMonitor.getWorst(group, sample) : sample,
      );
    });

    return Array.from(groups.values()).map(({ time, ...sample }) => ({
      ...sample,
      secondsAgo: Math.round((now - time) / 1000),
    }));
  }

  private static getWorst(a: Sample, b: Sample): Sample {
    const max = (x: number | null, y: number | null) =>
      x === null || y === null ? (x ?? y) : Math.max(x, y);

    return {
      time: b.time,
      activeFps: Math.min(a.activeFps, b.activeFps),
      targetFps: b.targetFps,
      renderTimeMs: Math.max(a.renderTimeMs, b.renderTimeMs),
      missedPercentage: max(a.missedPercentage, b.missedPercentage),
      skippedPercentage: max(a.skippedPercentage, b.skippedPercentage),
    };
  }

  /**
   * Get the frame counts for the period between two sets of OBS stats.
   */
  private static getFrameCounts(
    start: PerformanceStats,
    end: PerformanceStats,
  ) {
    return {
      rendered: end.renderedFrames - start.renderedFrames,
      missed: end.laggedFrames - start.laggedFrames,
      encoded: end.encodedFrames - start.encodedFrames,
      skipped: end.skippedFrames - start.skippedFrames,
    };
  }

  private static getPercentage(value: number, total: number) {
    return total > 0 ? (100 * value) / total : 0;
  }

  private static getAverage(values: (number | null)[]) {
    const valid = values.filter((v) => v !== null);
    if (valid.length < 1) return 0;
    return valid.reduce((sum, v) => sum + v, 0) / valid.length;
  }
}
