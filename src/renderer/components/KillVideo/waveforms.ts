import { useEffect, useState } from 'react';
import { RendererVideo } from 'main/types';
import {
  killVideoMusicExtensions,
  killVideoPeaksPerSecond,
} from 'main/constants';
import { MusicClip, newId } from './editor';

const ipc = window.electron.ipcRenderer;

// Viewpoint waveforms are slow to make, so keep them for the session. Keyed
// by the video source, a promise so we never ask twice for the same one.
const videoPeaks = new Map<string, Promise<number[] | null>>();

export type VideoWaveform =
  | { status: 'loading' }
  | { status: 'cloud' }
  | { status: 'error' }
  | { status: 'ready'; peaks: number[] };

/**
 * The waveform of a viewpoint's first audio track. Cloud videos don't get
 * one: making it would mean downloading the whole video.
 */
export const useVideoWaveform = (video: RendererVideo): VideoWaveform => {
  const src = video.videoSource;
  const cloud = video.cloud;

  // Which source the peaks are for, so a change of source shows loading
  // rather than the old waveform.
  const [loaded, setLoaded] = useState<{
    src: string;
    peaks: number[] | null;
  } | null>(null);

  useEffect(() => {
    if (cloud) return undefined;
    let current = true;

    if (!videoPeaks.has(src)) {
      videoPeaks.set(
        src,
        ipc.getAudioPeaks(src).catch(() => null),
      );
    }

    videoPeaks.get(src)?.then((peaks) => {
      if (current) setLoaded({ src, peaks });
    });

    return () => {
      current = false;
    };
  }, [src, cloud]);

  if (cloud) return { status: 'cloud' };
  if (!loaded || loaded.src !== src) return { status: 'loading' };
  if (loaded.peaks === null) return { status: 'error' };
  return { status: 'ready', peaks: loaded.peaks };
};

export const isMusicFile = (file: File) => {
  const dot = file.name.lastIndexOf('.');
  const ext = dot === -1 ? '' : file.name.slice(dot).toLowerCase();
  return killVideoMusicExtensions.includes(ext);
};

/**
 * Peaks of decoded audio: the loudest sample of any channel per slice.
 */
const getPeaks = (buffer: AudioBuffer) => {
  const perPeak = buffer.sampleRate / killVideoPeaksPerSecond;
  const count = Math.ceil(buffer.length / perPeak);
  const peaks = new Array<number>(count).fill(0);

  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const data = buffer.getChannelData(c);

    for (let i = 0; i < data.length; i++) {
      const p = Math.floor(i / perPeak);
      const sample = Math.abs(data[i]);
      if (sample > peaks[p]) peaks[p] = sample;
    }
  }

  return peaks;
};

/**
 * Load a dropped audio file as a music clip, at the start of the timeline.
 * Decoding it both gets the waveform and checks it'll play. Resolves null
 * if it's not a usable audio file.
 */
export const loadMusicFile = async (file: File): Promise<MusicClip | null> => {
  if (!isMusicFile(file)) return null;

  // Files with no path on disk, like those dragged from a browser, can be
  // previewed but not read by ffmpeg, so the render would silently drop them.
  const filePath = ipc.getPathForFile(file);
  if (!filePath) return null;

  const context = new AudioContext();

  try {
    const buffer = await context.decodeAudioData(await file.arrayBuffer());
    if (buffer.duration <= 0) return null;
    const dot = file.name.lastIndexOf('.');

    return {
      id: newId(),
      path: filePath,
      name: file.name.slice(0, dot),
      url: URL.createObjectURL(file),
      songDuration: buffer.duration,
      peaks: getPeaks(buffer),
      start: 0,
      songStart: 0,
      songStop: buffer.duration,
    };
  } catch (error) {
    console.warn('[KillVideo] Failed to decode', file.name, error);
    return null;
  } finally {
    context.close();
  }
};
