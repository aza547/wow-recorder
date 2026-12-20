import { useCallback } from 'react';
import { RendererVideo } from 'main/types';
import { killVideoSegmentFade } from 'main/constants';
import { getLocalePhrase } from 'localisation/translations';
import { Language, Phrase } from 'localisation/phrases';
import Waveform from './Waveform';
import { useVideoWaveform } from './waveforms';
import {
  EditorState,
  fadeEnvelope,
  getDuration,
  getGameGain,
  getSingleAudioIndex,
} from './editor';
import { getClassColor } from './trackUtils';

interface GameAudioTrackProps {
  state: EditorState;
  pps: number; // Pixels per second.
  language: Language;
}

/**
 * The waveform of one span of a viewpoint's audio, tinted with the
 * player's class colour.
 */
const AudioBlock = (props: {
  video: RendererVideo;
  start: number;
  stop: number;
  fade: boolean;
  gain: number;
  muted: boolean;
  pps: number;
  language: Language;
}) => {
  const { video, start, stop, fade, gain, muted, pps, language } = props;
  const waveform = useVideoWaveform(video);
  const color = getClassColor(video);

  const envelope = useCallback(
    (t: number) => fadeEnvelope(t - start, stop - start, killVideoSegmentFade),
    [start, stop],
  );

  let content = null;

  if (waveform.status === 'ready') {
    content = (
      <Waveform
        peaks={waveform.peaks}
        from={start}
        to={stop}
        color={color}
        gain={muted ? 1 : gain}
        envelope={fade ? envelope : undefined}
      />
    );
  } else if (waveform.status === 'loading') {
    content = <div className="w-full h-full animate-pulse bg-white/5" />;
  } else {
    const phrase =
      waveform.status === 'cloud'
        ? Phrase.KillVideoWaveformCloud
        : Phrase.KillVideoWaveformError;

    content = (
      <div className="flex items-center h-full px-2">
        <div
          className="absolute inset-x-0 top-1/2 h-px"
          style={{ backgroundColor: color }}
        />
        <span className="relative text-[10px] text-foreground-lighter bg-background-dark-gradient-to/80 px-1 rounded truncate">
          {getLocalePhrase(language, phrase)}
        </span>
      </div>
    );
  }

  return (
    <div
      className="absolute top-1 bottom-1 px-px"
      style={{ left: start * pps, width: (stop - start) * pps }}
    >
      <div
        className={[
          'relative h-full rounded-md overflow-hidden border',
          muted ? 'opacity-30' : '',
        ].join(' ')}
        style={{ backgroundColor: `${color}26`, borderColor: `${color}66` }}
      >
        {content}
      </div>
    </div>
  );
};

/**
 * What the game audio will sound like. Not edited directly, it follows the
 * viewpoints and the single player audio switch.
 */
const GameAudioTrack = (props: GameAudioTrackProps) => {
  const { state, pps, language } = props;
  const singleIndex = getSingleAudioIndex(state);
  const gain = getGameGain(state);
  const muted = state.gameMuted;

  const common = { gain, muted, pps, language };

  if (singleIndex !== -1) {
    // One player's audio all the way through, no fades.
    return (
      <div className="relative h-full">
        <AudioBlock
          video={state.segments[singleIndex].video}
          start={0}
          stop={getDuration(state.segments)}
          fade={false}
          {...common}
        />
      </div>
    );
  }

  return (
    <div className="relative h-full">
      {state.segments.map((seg) => (
        <AudioBlock
          key={seg.id}
          video={seg.video}
          start={seg.start}
          stop={seg.stop}
          fade
          {...common}
        />
      ))}
    </div>
  );
};

export default GameAudioTrack;
