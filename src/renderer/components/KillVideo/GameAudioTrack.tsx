import { useCallback } from 'react';
import { AudioWaveform, CloudOff, Loader2 } from 'lucide-react';
import { RendererVideo } from 'main/types';
import { killVideoSegmentFade } from 'main/constants';
import { getLocalePhrase } from 'localisation/translations';
import { Language, Phrase } from 'localisation/phrases';
import { Tooltip } from '../Tooltip/Tooltip';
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
  const width = (stop - start) * pps;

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
    // A pulse in the player's colour with a spinner, so it reads as on its
    // way rather than silent.
    content = (
      <div
        className="flex items-center justify-center w-full h-full animate-pulse"
        style={{ color: `${color}cc`, backgroundColor: `${color}14` }}
      >
        <Loader2 size={16} className="animate-spin" />
      </div>
    );
  } else {
    const cloud = waveform.status === 'cloud';

    const text = getLocalePhrase(language, Phrase.KillVideoWaveformError);

    // For a cloud video, the tooltip says why, and how to get one.
    const tooltip = cloud
      ? getLocalePhrase(language, Phrase.KillVideoWaveformCloud)
      : text;

    const Icon = cloud ? CloudOff : AudioWaveform;

    // A soft hatch in the player's colour says "nothing to show here"
    // without looking like a flat, silent waveform. The message only shows
    // when there's room, it's always on hover.
    content = (
      <Tooltip content={tooltip} interactiveTrigger>
        <div
          className="flex items-center justify-center gap-1.5 w-full h-full px-2"
          style={{
            color: `${color}cc`,
            backgroundImage: `repeating-linear-gradient(135deg, ${color}1f 0 6px, transparent 6px 12px)`,
          }}
        >
          <Icon size={14} className="flex-shrink-0" />
          {width > 240 && (
            <span className="text-[11px] font-medium truncate">{text}</span>
          )}
        </div>
      </Tooltip>
    );
  }

  return (
    <div
      className="absolute top-1 bottom-1 px-px"
      style={{ left: start * pps, width }}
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
