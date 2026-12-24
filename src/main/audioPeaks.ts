import { spawn } from 'child_process';
import { promises as fspromise } from 'fs';
import path from 'path';
import { ffmpegPathAbs } from './VideoProcessQueue';
import { killVideoPeaksPerSecond } from './constants';

// Each waveform is its own ffmpeg process. They only decode the audio, so
// running many at once is fine, but cap it in case a raid has lots of
// viewpoints.
const maxConcurrent = 10;
let running = 0;
const waiting: Array<() => void> = [];

const acquire = async () => {
  if (running < maxConcurrent) {
    running++;
    return;
  }

  await new Promise<void>((resolve) => waiting.push(resolve));
};

const release = () => {
  const next = waiting.shift();

  if (next) {
    // Hand our slot straight to the next in line.
    next();
  } else {
    running--;
  }
};

/**
 * Get the peaks of the first audio track of a video on disk, for drawing a
 * waveform. Each peak is the loudest sample (0 to 1) in its slice of time,
 * at killVideoPeaksPerSecond slices per second.
 *
 * Resolves null if the waveform can't be generated. Only local MP4s are
 * accepted: reading a cloud video would mean downloading all of it.
 */
export const getAudioPeaks = async (
  videoPath: string,
): Promise<number[] | null> => {
  if (path.extname(videoPath).toLowerCase() !== '.mp4') {
    console.warn('[AudioPeaks] Not an MP4', videoPath);
    return null;
  }

  try {
    await fspromise.access(videoPath);
  } catch {
    console.warn('[AudioPeaks] No such file', videoPath);
    return null;
  }

  await acquire();
  console.info('[AudioPeaks] Loading waveform for', videoPath);
  const started = Date.now();

  try {
    const peaks = await decodePeaks(videoPath);

    if (peaks) {
      console.info(
        '[AudioPeaks] Loaded waveform for',
        videoPath,
        `in ${Date.now() - started}ms`,
      );
    }

    return peaks;
  } finally {
    release();
  }
};

const decodePeaks = (videoPath: string): Promise<number[] | null> => {
  // Mono at a low sample rate is plenty for a waveform, and keeps the
  // amount of data piped back to us small.
  const sampleRate = 8000;
  const samplesPerPeak = sampleRate / killVideoPeaksPerSecond;

  const args = [
    ['-v', 'error'],
    ['-i', videoPath],
    ['-map', '0:a:0'],
    ['-ac', '1'],
    ['-ar', `${sampleRate}`],
    ['-f', 's16le'],
    ['pipe:1'],
  ].flat();

  return new Promise((resolve) => {
    const peaks: number[] = [];
    let peak = 0;
    let count = 0;

    // A chunk can end half way through a sample.
    let leftover: Buffer | null = null;

    const proc = spawn(ffmpegPathAbs, args, { windowsHide: true });

    proc.stdout.on('data', (chunk: Buffer) => {
      const data: Buffer = leftover ? Buffer.concat([leftover, chunk]) : chunk;
      const usable = data.length - (data.length % 2);

      for (let i = 0; i < usable; i += 2) {
        const sample = Math.abs(data.readInt16LE(i)) / 32768;
        if (sample > peak) peak = sample;
        count++;

        if (count === samplesPerPeak) {
          peaks.push(peak);
          peak = 0;
          count = 0;
        }
      }

      leftover = usable < data.length ? data.subarray(usable) : null;
    });

    let stderr = '';

    proc.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
    });

    proc.on('error', (err) => {
      console.error('[AudioPeaks] Failed to run ffmpeg', String(err));
      resolve(null);
    });

    proc.on('close', (code) => {
      if (code !== 0 && /matches no streams/i.test(stderr)) {
        // The recording has no audio track: a flat line, not a failure.
        console.info('[AudioPeaks] No audio track in', videoPath);
        resolve([]);
        return;
      }

      if (code !== 0) {
        console.error('[AudioPeaks] ffmpeg failed', videoPath, code, stderr);
        resolve(null);
        return;
      }

      if (count > 0) peaks.push(peak);
      resolve(peaks);
    });
  });
};
