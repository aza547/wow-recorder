import {
  KillVideoAudio,
  KillVideoSong,
  KillVideoSegment,
  RendererVideo,
} from 'main/types';
import {
  killVideoSongFade,
  killVideoMusicEndFade,
  killVideoMusicVolumeScale,
  killVideoSegmentFade,
  obsResolutions,
} from 'main/constants';

/**
 * The model behind the kill video creator, and the pure functions that edit
 * it. Kept apart from the components so the rules for arranging things on
 * the timeline live in one place.
 */

// Shortest a viewpoint can be, in seconds.
export const minSegmentDuration = 15;

// Shortest a music clip can be trimmed to, in seconds.
export const minMusicClipDuration = 1;

/**
 * A music clip as the editor tracks it: what the render needs, plus what we
 * need to draw and preview it.
 */
export type MusicClip = KillVideoSong & {
  id: string;
  name: string; // File name without the extension.
  url: string; // Object URL of the dropped file, for the preview.
  songDuration: number; // The whole song, in seconds.
  peaks: number[]; // For the waveform, see killVideoPeaksPerSecond.
};

export type Resolution = keyof typeof obsResolutions;

/**
 * Everything the user can change, and so everything undo covers.
 */
export type EditorState = {
  segments: KillVideoSegment[];
  music: MusicClip[];
  singleAudio: boolean; // Use one player's audio throughout.
  singleAudioPlayer: string; // Name of that player.
  gameVolume: number;
  gameMuted: boolean;
  musicVolume: number;
  musicMuted: boolean;
  fps: string; // Our select component only accepts strings.
  resolution: Resolution;
};

export type Selection = { kind: 'segment' | 'music'; id: string } | null;

export const newId = () => crypto.randomUUID();

/**
 * The starting point: the fight split evenly between the viewpoints.
 */
export const getInitialState = (sources: RendererVideo[]): EditorState => {
  // Calculate the length of the video as the shortest source. That
  // avoids weird conditions due to misclipped videos. Not perfect
  // but should be good enough for now.
  const duration = sources.reduce(
    (min, rv) => Math.min(min, rv.duration),
    Number.MAX_SAFE_INTEGER,
  );

  const each = duration / Math.max(1, sources.length);

  return {
    segments: sources.map((rv, idx) => ({
      id: newId(),
      video: rv,
      start: idx * each,
      stop: (idx + 1) * each,
    })),
    music: [],
    singleAudio: false,
    // Keyed the same way as getSegmentPlayers, so it's always one of them.
    singleAudioPlayer: sources[0]?.player?._name || sources[0]?.videoName || '',
    gameVolume: 1,
    gameMuted: false,
    musicVolume: 0.2,
    musicMuted: false,
    fps: '60',
    resolution: '1920x1080',
  };
};

export const getDuration = (segments: KillVideoSegment[]) =>
  segments.length > 0 ? segments[segments.length - 1].stop : 0;

/**
 * Lay segments end to end from zero, keeping their durations.
 */
export const normalizeSegments = (segments: KillVideoSegment[]) => {
  let cursor = 0;

  return segments.map((seg) => {
    const duration = seg.stop - seg.start;
    const next = { ...seg, start: cursor, stop: cursor + duration };
    cursor += duration;
    return next;
  });
};

export const getSegmentIndexAt = (segments: KillVideoSegment[], t: number) => {
  const idx = segments.findIndex((seg) => t >= seg.start && t < seg.stop);
  return idx === -1 ? segments.length - 1 : idx;
};

export const moveSegment = (
  segments: KillVideoSegment[],
  from: number,
  to: number, // An insertion point, 0 to segments.length.
) => {
  if (to === from || to === from + 1) return segments;
  const next = [...segments];
  const [moved] = next.splice(from, 1);
  next.splice(to > from ? to - 1 : to, 0, moved);
  return normalizeSegments(next);
};

export const canDuplicateSegment = (seg: KillVideoSegment) =>
  seg.stop - seg.start >= minSegmentDuration * 2;

/**
 * Put a copy of a segment straight after it, splitting its time in half.
 */
export const duplicateSegment = (segments: KillVideoSegment[], id: string) => {
  const idx = segments.findIndex((seg) => seg.id === id);
  if (idx === -1 || !canDuplicateSegment(segments[idx])) return segments;

  const seg = segments[idx];
  const middle = (seg.start + seg.stop) / 2;
  const first = { ...seg, stop: middle };
  const copy = { ...seg, id: newId(), start: middle };

  return [...segments.slice(0, idx), first, copy, ...segments.slice(idx + 1)];
};

export const canRemoveSegment = (segments: KillVideoSegment[]) =>
  segments.length > 1;

/**
 * Remove a segment, sharing its time out between the others.
 */
export const removeSegment = (segments: KillVideoSegment[], id: string) => {
  if (!canRemoveSegment(segments)) return segments;
  const removed = segments.find((seg) => seg.id === id);
  if (!removed) return segments;

  const remaining = segments.filter((seg) => seg.id !== id);
  const extra = (removed.stop - removed.start) / remaining.length;

  return normalizeSegments(
    remaining.map((seg) => ({ ...seg, stop: seg.stop + extra })),
  );
};

/**
 * Move the boundary after segment idx, keeping both sides long enough.
 */
export const moveBoundary = (
  segments: KillVideoSegment[],
  idx: number,
  time: number,
) => {
  const left = segments[idx];
  const right = segments[idx + 1];
  if (!left || !right) return segments;

  const min = left.start + minSegmentDuration;
  const max = right.stop - minSegmentDuration;

  // Both too short to have the minimum, as can happen splitting a short
  // fight many ways. Moving the boundary would push it past the far end of
  // one of them.
  if (max < min) return segments;

  const boundary = Math.max(min, Math.min(time, max));

  const next = [...segments];
  next[idx] = { ...left, stop: boundary };
  next[idx + 1] = { ...right, start: boundary };
  return next;
};

/**
 * The distinct players among the segments, for picking the single audio
 * source. Duplicated viewpoints only count once.
 */
export const getSegmentPlayers = (segments: KillVideoSegment[]) => {
  const names = segments.map(
    (seg) => seg.video.player?._name || seg.video.videoName,
  );

  return [...new Set(names)];
};

/**
 * Whether one player's audio is used throughout. The switch is hidden and
 * has no effect when there's only one player to pick from.
 */
export const isSingleAudio = (state: EditorState) =>
  state.singleAudio && getSegmentPlayers(state.segments).length > 1;

export const getSingleAudioIndex = (state: EditorState) => {
  if (!isSingleAudio(state)) return -1;

  return state.segments.findIndex(
    (seg) =>
      (seg.video.player?._name || seg.video.videoName) ===
      state.singleAudioPlayer,
  );
};

/**
 * The video the game audio comes from at each segment: its own, or the
 * single player's if that's switched on.
 */
export const getAudioSource = (
  state: EditorState,
  seg: KillVideoSegment,
): RendererVideo => {
  const idx = getSingleAudioIndex(state);
  return idx === -1 ? seg.video : state.segments[idx].video;
};

export const getGameGain = (state: EditorState) =>
  state.gameMuted ? 0 : state.gameVolume;

/**
 * The music's gain: the slider, scaled down to sit under the game audio.
 * Used for the preview and the render alike.
 */
export const getMusicGain = (state: EditorState) =>
  state.musicMuted ? 0 : state.musicVolume * killVideoMusicVolumeScale;

/**
 * Linear fade in and out at the ends of a span of the given length.
 */
export const fadeEnvelope = (pos: number, length: number, fade: number) => {
  const f = Math.min(fade, length / 2);
  if (f <= 0) return 1;
  if (pos < 0 || pos > length) return 0;
  return Math.min(1, pos / f, (length - pos) / f);
};

/**
 * How loud the game audio is at time t, relative to its volume. The render
 * fades each viewpoint in and out when splicing.
 */
export const gameEnvelopeAt = (state: EditorState, t: number) => {
  if (isSingleAudio(state)) return 1;
  const seg = state.segments[getSegmentIndexAt(state.segments, t)];
  if (!seg) return 1;
  return fadeEnvelope(
    t - seg.start,
    seg.stop - seg.start,
    killVideoSegmentFade,
  );
};

export const getClipLength = (clip: KillVideoSong) =>
  clip.songStop - clip.songStart;

export const getClipEnd = (clip: KillVideoSong) =>
  clip.start + getClipLength(clip);

/**
 * How loud a music clip is at time t, relative to the music volume: its own
 * fades, then the fade out of all the music at the end of the video.
 */
export const musicEnvelopeAt = (
  clip: KillVideoSong,
  t: number,
  duration: number,
) => {
  if (t >= duration) return 0;

  const clipFade = fadeEnvelope(
    t - clip.start,
    getClipLength(clip),
    killVideoSongFade,
  );

  const endFade = Math.min(killVideoMusicEndFade, duration / 2);
  const end = Math.min(1, (duration - t) / endFade);
  return clipFade * end;
};

/**
 * Where a clip of the given length can go, nearest to where it's wanted,
 * without overlapping the other clips.
 */
export const nearestFreeStart = (
  wanted: number,
  length: number,
  others: KillVideoSong[],
) => {
  const sorted = [...others].sort((a, b) => a.start - b.start);
  const gaps: Array<[number, number]> = [];
  let cursor = 0;

  sorted.forEach((clip) => {
    gaps.push([cursor, clip.start]);
    cursor = Math.max(cursor, getClipEnd(clip));
  });

  gaps.push([cursor, Number.POSITIVE_INFINITY]);

  let best = cursor;
  let bestDistance = Number.POSITIVE_INFINITY;

  gaps.forEach(([from, to]) => {
    if (to - from < length) return;
    const start = Math.max(from, Math.min(wanted, to - length));
    const distance = Math.abs(start - wanted);

    if (distance < bestDistance) {
      best = start;
      bestDistance = distance;
    }
  });

  return best;
};

/**
 * Where a new clip goes when dropped at a time: there if it's free, else
 * the next free space after it.
 */
export const placeNewClip = (
  wanted: number,
  length: number,
  others: KillVideoSong[],
) => {
  let start = Math.max(0, wanted);
  let moved = true;

  while (moved) {
    moved = false;

    for (const clip of others) {
      if (start < getClipEnd(clip) && clip.start < start + length) {
        start = getClipEnd(clip);
        moved = true;
      }
    }
  }

  return start;
};

/**
 * The times that clip edges snap to: the ends of the video, viewpoint cuts,
 * the playhead, and the edges of the other clips.
 */
export const getSnapTargets = (
  state: EditorState,
  excludeId: string,
  playhead: number,
) => {
  const targets = [0, getDuration(state.segments), playhead];
  state.segments.forEach((seg) => targets.push(seg.stop));

  state.music
    .filter((clip) => clip.id !== excludeId)
    .forEach((clip) => targets.push(clip.start, getClipEnd(clip)));

  return targets;
};

/**
 * Snap a time to the nearest target within the threshold, if any.
 */
export const snap = (time: number, targets: number[], threshold: number) => {
  let best = time;
  let bestDistance = threshold;

  targets.forEach((target) => {
    const distance = Math.abs(target - time);

    if (distance < bestDistance) {
      best = target;
      bestDistance = distance;
    }
  });

  return best;
};

/**
 * Move a clip towards a new start, snapping either edge, and never onto
 * another clip.
 */
export const moveClip = (
  clip: MusicClip,
  wanted: number,
  others: MusicClip[],
  targets: number[],
  threshold: number,
): MusicClip => {
  const length = getClipLength(clip);
  const fromStart = snap(wanted, targets, threshold);
  const fromEnd = snap(wanted + length, targets, threshold) - length;

  // Prefer whichever edge snapped by the least.
  let start = wanted;
  const dStart = Math.abs(fromStart - wanted);
  const dEnd = Math.abs(fromEnd - wanted);
  if (fromStart !== wanted && (fromEnd === wanted || dStart <= dEnd)) {
    start = fromStart;
  } else if (fromEnd !== wanted) {
    start = fromEnd;
  }

  return { ...clip, start: nearestFreeStart(start, length, others) };
};

/**
 * The free space either side of a clip: from the end of the clip before it
 * to the start of the clip after.
 */
const getRoom = (clip: MusicClip, others: MusicClip[]) => {
  const end = getClipEnd(clip);

  const before = others
    .filter((o) => getClipEnd(o) <= clip.start + 0.001)
    .reduce((max, o) => Math.max(max, getClipEnd(o)), 0);

  const after = others
    .filter((o) => o.start >= end - 0.001)
    .reduce((min, o) => Math.min(min, o.start), Number.POSITIVE_INFINITY);

  return { before, after };
};

/**
 * Trim the start of a clip so it begins at the wanted time. Its end stays.
 */
export const trimClipStart = (
  clip: MusicClip,
  wanted: number,
  others: MusicClip[],
  targets: number[],
  threshold: number,
): MusicClip => {
  const { before } = getRoom(clip, others);
  const snapped = snap(wanted, targets, threshold);

  // Can't go before the song starts, past the end, or onto the clip before.
  const earliest = Math.max(before, clip.start - clip.songStart);
  const latest = getClipEnd(clip) - minMusicClipDuration;
  const start = Math.max(earliest, Math.min(snapped, latest));
  const delta = start - clip.start;

  return { ...clip, start, songStart: clip.songStart + delta };
};

/**
 * Trim the end of a clip so it finishes at the wanted time.
 */
export const trimClipEnd = (
  clip: MusicClip,
  wanted: number,
  others: MusicClip[],
  targets: number[],
  threshold: number,
): MusicClip => {
  const { after } = getRoom(clip, others);
  const snapped = snap(wanted, targets, threshold);

  const songEnd = clip.start + (clip.songDuration - clip.songStart);
  const earliest = clip.start + minMusicClipDuration;
  const latest = Math.min(after, songEnd);
  const end = Math.max(earliest, Math.min(snapped, latest));

  return { ...clip, songStop: clip.songStart + (end - clip.start) };
};

/**
 * Slide the song within a clip, keeping the clip where it is. A positive
 * delta plays a later part of the song.
 */
export const slipClip = (clip: MusicClip, delta: number): MusicClip => {
  const length = getClipLength(clip);
  const songStart = Math.max(
    0,
    Math.min(clip.songStart + delta, clip.songDuration - length),
  );

  return { ...clip, songStart, songStop: songStart + length };
};

/**
 * The audio settings to send to the backend. Clips past the end of the
 * video are dropped there.
 */
export const toKillVideoAudio = (state: EditorState): KillVideoAudio => ({
  segmentIndex: getSingleAudioIndex(state),
  gameVolume: getGameGain(state),
  musicVolume: getMusicGain(state),
  songs: state.music.map(({ path, start, songStart, songStop }) => ({
    path,
    start,
    songStart,
    songStop,
  })),
});
