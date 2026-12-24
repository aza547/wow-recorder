import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { RendererVideo, VideoPlayerSettings } from 'main/types';
import screenfull from 'screenfull';
import { Clock } from './clock';
import {
  EditorState,
  gameEnvelopeAt,
  getClipEnd,
  getDuration,
  getGameGain,
  getMusicGain,
  getSegmentIndexAt,
  getSingleAudioIndex,
  musicEnvelopeAt,
} from './editor';
import { nextPlaybackRate } from '../PlayerControls/PlayerControls';

const ipc = window.electron.ipcRenderer;

// How far a following media element may drift from the clock before we
// seek it back into line. Seeking audio is audible, so don't be too eager.
const driftWhilePlaying = 0.25;
const driftWhilePaused = 0.03;

export const toMediaUrl = (video: RendererVideo) => {
  const src = video.videoSource;
  return src.startsWith('https://') ? src : `vod://wcr/${src}`;
};

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

/**
 * Bring a following media element into line: at the right time, volume and
 * speed, and playing or not. A null time means it should be silent.
 */
const follow = (
  el: HTMLMediaElement | null | undefined,
  time: number | null,
  volume: number,
  playing: boolean,
  rate: number,
) => {
  if (!el) return;

  if (time === null) {
    if (!el.paused) el.pause();
    return;
  }

  el.volume = clamp01(volume);
  el.playbackRate = rate;
  const drift = playing ? driftWhilePlaying : driftWhilePaused;

  if (el.readyState >= 1 && Math.abs(el.currentTime - time) > drift) {
    el.currentTime = time;
  }

  if (playing && el.paused) el.play().catch(() => {});
  if (!playing && !el.paused) el.pause();
};

/**
 * Plays the kill video preview: what the render will look and sound like.
 *
 * The video on screen is the clock while playing. Everything else follows
 * it: the single player audio if that's on, and each music clip. When the
 * viewpoint changes the video loads a new source, during which time stands
 * still.
 */
export const usePreviewPlayer = (
  state: EditorState,
  getUrl: (video: RendererVideo) => string,
) => {
  const clock = useMemo(() => new Clock(), []);
  const duration = getDuration(state.segments);

  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(1);

  // Share the volume with the main video player, so it's what the user
  // is used to hearing.
  const [volume, setVolume] = useState(() => {
    const settings = ipc.sendSync('videoPlayerSettings', [
      'get',
    ]) as VideoPlayerSettings;

    return settings;
  });

  // The media elements being played. Set by the preview as it renders them.
  const elements = useRef({
    video: null as HTMLVideoElement | null,
    singleAudio: null as HTMLAudioElement | null,
    fullscreen: null as HTMLDivElement | null,
    music: new Map<string, HTMLAudioElement>(),
  });

  // The animation loop needs the latest of everything without restarting.
  const latest = useRef({
    state,
    playing,
    rate,
    volume,
    duration,
    getUrl,
  });

  useLayoutEffect(() => {
    latest.current = { state, playing, rate, volume, duration, getUrl };
  });

  useEffect(() => {
    ipc.sendMessage('videoPlayerSettings', ['set', volume]);
  }, [volume]);

  /**
   * Bring all the media in line with the clock.
   */
  const sync = useCallback(() => {
    const t = clock.get();
    const {
      state: s,
      playing: p,
      rate: r,
      volume: v,
      duration: d,
    } = latest.current;

    const master = v.muted ? 0 : v.volume;
    const game = master * getGameGain(s);
    const music = master * getMusicGain(s);
    const single = getSingleAudioIndex(s) !== -1;

    const { video, singleAudio } = elements.current;

    if (video) {
      video.playbackRate = r;
      // Splicing, the audio comes from the video on screen.
      video.muted = single;
      video.volume = single ? 0 : clamp01(game * gameEnvelopeAt(s, t));
      const ready = video.readyState >= 2;

      if (p && ready && video.paused) video.play().catch(() => {});
      if (!p && !video.paused) video.pause();

      if (!p && ready && Math.abs(video.currentTime - t) > driftWhilePaused) {
        video.currentTime = t;
      }
    }

    follow(singleAudio, single ? t : null, game, p, r);

    s.music.forEach((clip) => {
      const el = elements.current.music.get(clip.id);
      const active = t >= clip.start && t < getClipEnd(clip) && t < d;
      const time = active ? clip.songStart + (t - clip.start) : null;
      const level = music * musicEnvelopeAt(clip, t, d);
      follow(el, time, level, p, r);
    });
  }, [clock]);

  // While playing, read the time from the video every frame.
  useEffect(() => {
    if (!playing) return undefined;
    let frame = 0;

    const tick = () => {
      const { video } = elements.current;
      const { duration: d } = latest.current;

      if (video && video.readyState >= 2 && !video.seeking) {
        if (video.currentTime >= d) {
          clock.set(d);
          setPlaying(false);
        } else {
          clock.set(video.currentTime);
        }
      }

      sync();
      frame = requestAnimationFrame(tick);
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, clock, sync]);

  // While paused, follow the clock as it's moved around.
  useEffect(
    () => clock.subscribe(() => !playing && sync()),
    [clock, playing, sync],
  );

  // Changes to the mix, or play / pause.
  useEffect(sync, [sync, state, playing, rate, volume]);

  const seek = useCallback(
    (time: number) => {
      const t = Math.max(0, Math.min(time, latest.current.duration));
      clock.set(t);

      // If the video at the new time is the one loaded, move it. Otherwise
      // it's about to change source, and will seek once loaded.
      const { video } = elements.current;
      const { segments } = latest.current.state;
      const seg = segments[getSegmentIndexAt(segments, t)];

      const url = seg && latest.current.getUrl(seg.video);

      if (video && url && video.getAttribute('src') === url) {
        if (video.readyState >= 1) video.currentTime = t;
      }

      sync();
    },
    [clock, sync],
  );

  const togglePlaying = useCallback(() => {
    if (!latest.current.playing && clock.get() >= latest.current.duration) {
      // Play from the start again at the end, like a normal player.
      seek(0);
    }

    setPlaying((prev) => !prev);
  }, [clock, seek]);

  const onVideoLoaded = useCallback(() => {
    const { video } = elements.current;
    if (video) video.currentTime = clock.get();
    sync();
  }, [clock, sync]);

  // Callback refs for the preview to hand over its elements.
  const setVideo = useCallback((el: HTMLVideoElement | null) => {
    elements.current.video = el;
  }, []);

  const setSingleAudio = useCallback((el: HTMLAudioElement | null) => {
    elements.current.singleAudio = el;
  }, []);

  const setFullscreen = useCallback((el: HTMLDivElement | null) => {
    elements.current.fullscreen = el;
  }, []);

  const setMusic = useCallback((id: string, el: HTMLAudioElement | null) => {
    if (el) {
      elements.current.music.set(id, el);
    } else {
      elements.current.music.delete(id);
    }
  }, []);

  const cycleRate = useCallback((forward = true) => {
    setRate((prev) => nextPlaybackRate(prev, forward));
  }, []);

  const setMasterVolume = useCallback((v: number) => {
    setVolume({ volume: v, muted: false });
  }, []);

  const toggleMuted = useCallback(() => {
    setVolume((prev) => ({ ...prev, muted: !prev.muted }));
  }, []);

  const toggleFullscreen = useCallback(() => {
    const { fullscreen } = elements.current;
    if (fullscreen) screenfull.toggle(fullscreen);
  }, []);

  return {
    clock,
    duration,
    playing,
    setPlaying,
    togglePlaying,
    seek,
    rate,
    cycleRate,
    volume: volume.volume,
    muted: volume.muted,
    setVolume: setMasterVolume,
    toggleMuted,
    toggleFullscreen,
    setVideo,
    setSingleAudio,
    setFullscreen,
    setMusic,
    onVideoLoaded,
    resync: sync,
  };
};

export type PreviewPlayer = ReturnType<typeof usePreviewPlayer>;
