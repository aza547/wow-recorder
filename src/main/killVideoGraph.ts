import semver from 'semver';
import { KillVideoMusicClip, KillVideoQueueItem, RendererVideo } from './types';
import {
  killVideoMusicClipFade,
  killVideoMusicEndFade,
  killVideoSegmentFade,
} from './constants';

/**
 * Building the ffmpeg filter graph for a kill video. Kept free of Electron
 * and ffmpeg itself so it can be run and checked on its own.
 */

/**
 * The inputs to the ffmpeg command for a kill video.
 */
export type KillVideoInputs = {
  videos: string[]; // Each distinct video source, input index is position.
  segmentInputs: number[]; // The input index of each segment's video.
  music: Array<{ clip: KillVideoMusicClip; input: number }>;
};

export const getAudioTrackCount = (video: RendererVideo): number => {
  return video.appVersion && semver.gt(video.appVersion, '7.11.1') ? 6 : 1;
};

/**
 * The length of a kill video, in seconds.
 */
export const getKillVideoDuration = (item: KillVideoQueueItem) => {
  return item.segments.reduce((sum, seg) => sum + (seg.stop - seg.start), 0);
};

/**
 * Work out the inputs for a kill video. A viewpoint may be used for more
 * than one segment, but it's only read once: a filter graph can use an
 * input as many times as it likes. Music that starts after the end of the
 * video is dropped, it would never be heard.
 */
export const getKillVideoInputs = (
  item: KillVideoQueueItem,
): KillVideoInputs => {
  const videos: string[] = [];

  const segmentInputs = item.segments.map((seg) => {
    const src = seg.video.videoSource;
    if (!videos.includes(src)) videos.push(src);
    return videos.indexOf(src);
  });

  const duration = getKillVideoDuration(item);

  const music = item.audio.music
    .filter((clip) => clip.start < duration)
    .map((clip, i) => ({ clip, input: videos.length + i }));

  return { videos, segmentInputs, music };
};

/**
 * Prepare and return an ffmpeg complex filter graph that does the
 * appropriate trimming, scaling, padding and fading to render a kill
 * video, and mixes the music into the first audio track.
 */
export const getKillVideoFilter = (
  item: KillVideoQueueItem,
  inputs: KillVideoInputs,
) => {
  const outputAudioTracks = 6;
  let filter = '';
  const splicingAudio = item.audioSegmentIndex === -1;
  const { segmentInputs } = inputs;

  // The game audio of the first track goes to an intermediate label, so
  // its volume can be set and the music mixed in at the end.
  const out = (track: number) => (track === 0 ? 'game0' : `a${track}`);

  item.segments.forEach((pov, idx) => {
    const input = segmentInputs[idx];
    const segmentDuration = pov.stop - pov.start;
    const fadeDuration = killVideoSegmentFade;
    const fadeOutStart = Math.max(0, segmentDuration - fadeDuration);

    const scale = `${item.width}:-2`;
    const pad = `${item.width}:${item.height}:(ow-iw)/2:(oh-ih)/2`;

    const fadeIn = `t=in:st=0:d=${fadeDuration}`;
    const fadeOut = `t=out:st=${fadeOutStart}:d=${fadeDuration}`;

    const trim = `start=${pov.start}:end=${pov.stop}`;
    const tracks = getAudioTrackCount(pov.video);

    // Video
    filter +=
      `[${input}:v]trim=${trim},setpts=PTS-STARTPTS,` +
      `fps=${item.fps},scale=${scale},pad=${pad},` +
      `fade=${fadeIn},fade=${fadeOut}[v${idx}];`;

    // Audio
    if (splicingAudio) {
      // We're splicing audio between tracks. So we need to trim and apply
      // fade transitions.
      for (let track = 0; track < outputAudioTracks; track++) {
        if (track < tracks) {
          // Audio track is present in input segment, and we're splicing.
          filter +=
            `[${input}:a:${track}]atrim=${trim},asetpts=PTS-STARTPTS,` +
            `afade=${fadeIn},afade=${fadeOut}[a${idx}_${track}];`;
        } else {
          // Missing track on the input. Thats fine, just apply silence. This
          // can happen with an older video before we always had 6 tracks.
          filter +=
            `anullsrc=r=48000:cl=stereo,atrim=duration=${segmentDuration},` +
            `asetpts=PTS-STARTPTS[a${idx}_${track}];`;
        }
      }
    }
  });

  // Build the video concat filter for the single video stream we created
  // above, with no audio. This has the spliced perspective video streams.
  const videoInputs = item.segments.map((_, i) => `[v${i}]`).join('');
  filter += `${videoInputs}concat=n=${item.segments.length}:v=1:a=0[v];`;

  if (splicingAudio) {
    // Build the audio concat filter. We can rely on having 6 audio streams
    // here because we added silence for any missing tracks above.
    for (let track = 0; track < outputAudioTracks; track++) {
      const audioInputs = item.segments
        .map((_, i) => `[a${i}_${track}]`)
        .join('');
      filter += `${audioInputs}concat=n=${item.segments.length}:v=0:a=1[${out(track)}];`;
    }
  } else {
    // Build the audio concat filter, which takes the audio from the
    // specified segment as we are not splicing audio. Fill any missing
    // tracks with silence.
    const audioSourceSegment = item.segments[item.audioSegmentIndex];
    const audioInput = segmentInputs[item.audioSegmentIndex];
    const tracks = getAudioTrackCount(audioSourceSegment.video);

    for (let track = 0; track < outputAudioTracks; track++) {
      if (track < tracks) {
        filter += `[${audioInput}:a:${track}]asetpts=PTS-STARTPTS[${out(track)}];`;
      } else {
        filter += `anullsrc=sample_rate=48000:cl=stereo[${out(track)}];`;
      }
    }
  }

  const { gameVolume, musicVolume } = item.audio;

  if (inputs.music.length < 1) {
    filter += `[game0]volume=${gameVolume}[a0];`;
    return filter;
  }

  // Each music clip is cut from its song, faded at both ends, and delayed
  // to its place on the timeline.
  inputs.music.forEach(({ clip, input }, i) => {
    const length = clip.songStop - clip.songStart;
    const fade = Math.min(killVideoMusicClipFade, length / 2);
    const delay = Math.round(clip.start * 1000);

    filter +=
      `[${input}:a]atrim=start=${clip.songStart}:end=${clip.songStop},` +
      `asetpts=PTS-STARTPTS,aformat=sample_rates=48000:channel_layouts=stereo,` +
      `afade=t=in:st=0:d=${fade},afade=t=out:st=${length - fade}:d=${fade},` +
      `adelay=delays=${delay}:all=1[m${i}];`;
  });

  const clips = inputs.music.map((_, i) => `[m${i}]`).join('');

  // The clips never overlap, so mixing them just lays them end to end
  // with silence in any gaps. No normalization, else each would be quieter
  // the more clips there are.
  filter += `${clips}amix=inputs=${inputs.music.length}:duration=longest:normalize=0,`;

  // Fade all the music out with the video, rather than cutting it off.
  const duration = getKillVideoDuration(item);
  const endFade = Math.min(killVideoMusicEndFade, duration / 2);

  filter +=
    `volume=${musicVolume},` +
    `afade=t=out:st=${duration - endFade}:d=${endFade}[music];`;

  // The duration is the game audio's, the music may run on past the end.
  filter +=
    `[game0]volume=${gameVolume}[game];` +
    `[game][music]amix=inputs=2:duration=first:normalize=0[a0];`;

  return filter;
};
