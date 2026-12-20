import React, {
  MutableRefObject,
  ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AudioLines,
  Clapperboard,
  Info,
  Music,
  Redo2,
  Undo2,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { getLocalePhrase } from 'localisation/translations';
import { Language, Phrase } from 'localisation/phrases';
import { Tooltip } from '../Tooltip/Tooltip';
import { Button } from '../Button/Button';
import Slider from '../Slider/Slider';
import Switch from '../Switch/Switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../Select/Select';
import { secToMmSs } from '../../rendererutils';
import { useClockTime } from './clock';
import {
  EditorState,
  getClipEnd,
  getDuration,
  getSegmentPlayers,
  Selection,
} from './editor';
import { PreviewPlayer } from './usePreviewPlayer';
import { startDrag } from './trackUtils';
import ViewpointTrack from './ViewpointTrack';
import GameAudioTrack from './GameAudioTrack';
import MusicTrack from './MusicTrack';

/**
 * Given a point on screen, the time on the timeline there, or null if the
 * point isn't over the tracks.
 */
export type TimeAtPoint = (clientX: number, clientY: number) => number | null;

interface KillVideoTimelineProps {
  state: EditorState;
  apply: (update: (prev: EditorState) => EditorState) => void;
  preview: (update: (prev: EditorState) => EditorState) => void;
  commit: () => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  player: PreviewPlayer;
  selection: Selection;
  setSelection: (selection: Selection) => void;
  fileDragOver: boolean;
  timeAtPointRef: MutableRefObject<TimeAtPoint | null>;
  language: Language;
}

const maxZoom = 10;
const headerWidth = 210;
const rulerHeight = 28;

const trackHeights = {
  viewpoints: 64,
  game: 84,
  music: 64,
};

// Tick intervals to choose from, in seconds.
const tickIntervals = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600];

/**
 * The label of a track, on the left of the timeline.
 */
const TrackHeader = (props: {
  icon: ReactNode;
  label: string;
  height: number;
  children?: ReactNode;
  muted?: boolean;
  onToggleMute?: () => void;
  language: Language;
}) => {
  const { icon, label, height, children, muted, onToggleMute, language } =
    props;

  return (
    <div
      className="flex flex-col justify-center gap-1 px-3 border-t border-background-dark-gradient-to"
      style={{ height }}
    >
      <div className="flex items-center gap-2 text-foreground-lighter">
        {icon}
        <span className="text-xs font-semibold flex-1 truncate">{label}</span>
        {onToggleMute && (
          <Tooltip
            content={getLocalePhrase(
              language,
              muted ? Phrase.KillVideoUnmuteTrack : Phrase.KillVideoMuteTrack,
            )}
          >
            <button
              type="button"
              onClick={onToggleMute}
              className={[
                'p-1 rounded hover:bg-white/10',
                muted ? 'text-red-400' : 'text-foreground-lighter',
              ].join(' ')}
            >
              {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
            </button>
          </Tooltip>
        )}
      </div>
      {children}
    </div>
  );
};

/**
 * A volume control for a track header. Dragging it is one undo step.
 */
const TrackVolume = (props: {
  value: number;
  onChange: (value: number) => void;
  onCommit: () => void;
}) => {
  const { value, onChange, onCommit } = props;

  return (
    <div className="flex items-center gap-2">
      <Slider
        value={[Math.round(value * 100)]}
        min={0}
        max={100}
        step={1}
        withTooltip={false}
        onValueChange={([v]) => onChange(v / 100)}
        onValueCommit={onCommit}
      />
      <span className="w-8 text-right text-[10px] font-mono text-foreground-lighter">
        {Math.round(value * 100)}%
      </span>
    </div>
  );
};

const Playhead = (props: { player: PreviewPlayer; pps: number }) => {
  const { player, pps } = props;
  const time = useClockTime(player.clock);

  return (
    <div
      className="absolute top-0 bottom-0 z-30 pointer-events-none"
      style={{ left: time * pps }}
    >
      <div className="absolute top-0 bottom-0 w-px -translate-x-1/2 bg-white shadow-[0_0_4px_rgba(0,0,0,0.8)]" />
      <div className="absolute top-0 -translate-x-1/2 w-3 h-3 bg-white [clip-path:polygon(0_0,100%_0,50%_100%)]" />
    </div>
  );
};

/**
 * The ruler along the top. Press and drag on it to scrub.
 */
const Ruler = (props: {
  extent: number;
  pps: number;
  onScrub: (e: React.MouseEvent) => void;
}) => {
  const { extent, pps, onScrub } = props;

  // Labelled ticks at least ~80px apart, with unlabelled ones between.
  const major = tickIntervals.find((i) => i * pps >= 80) ?? 600;
  const minor = major / (major >= 10 ? 5 : 2);

  const ticks = useMemo(() => {
    const result: Array<{ t: number; major: boolean }> = [];

    for (let i = 0; i * minor <= extent; i++) {
      const t = i * minor;
      result.push({
        t,
        major: Math.abs(t / major - Math.round(t / major)) < 1e-6,
      });
    }

    return result;
  }, [extent, major, minor]);

  return (
    <div
      className="relative cursor-pointer select-none bg-background-dark-gradient-to/40"
      style={{ height: rulerHeight }}
      onMouseDown={onScrub}
    >
      {ticks.map(({ t, major: isMajor }) => (
        <div
          key={t}
          className="absolute bottom-0 flex flex-col items-start"
          style={{ left: t * pps }}
        >
          {isMajor && (
            <span className="absolute bottom-2 left-1 text-[10px] font-mono text-foreground-lighter whitespace-nowrap">
              {secToMmSs(t)}
            </span>
          )}
          <div
            className={[
              'w-px',
              isMajor
                ? 'h-2 bg-foreground-lighter'
                : 'h-1 bg-foreground-lighter/50',
            ].join(' ')}
          />
        </div>
      ))}
    </div>
  );
};

/**
 * The timeline of the kill video creator: viewpoints, the game audio they
 * make, and music, under one ruler and playhead.
 */
const KillVideoTimeline = (props: KillVideoTimelineProps) => {
  const {
    state,
    apply,
    preview,
    commit,
    undo,
    redo,
    canUndo,
    canRedo,
    player,
    selection,
    setSelection,
    fileDragOver,
    timeAtPointRef,
    language,
  } = props;

  const scrollerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [viewportWidth, setViewportWidth] = useState(0);
  const [zoom, setZoom] = useState(1);

  // When zooming, the time that should stay under the same point.
  const zoomAnchor = useRef<{ time: number; x: number } | null>(null);

  const duration = getDuration(state.segments);

  // Music can run on past the end of the video, so the timeline does too.
  const extent = state.music.reduce(
    (max, clip) => Math.max(max, getClipEnd(clip)),
    duration,
  );

  // Pixels per second. At zoom 1, the fight fills the width.
  const pps =
    duration > 0 && viewportWidth > 0 ? (viewportWidth * zoom) / duration : 1;

  const contentWidth = Math.max(viewportWidth, extent * pps);

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return undefined;

    const observer = new ResizeObserver(() => {
      setViewportWidth(scroller.clientWidth);
    });

    observer.observe(scroller);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    const anchor = zoomAnchor.current;
    if (!scroller || !anchor) return;
    scroller.scrollLeft = anchor.time * pps - anchor.x;
    zoomAnchor.current = null;
  }, [pps]);

  const zoomTo = useCallback(
    (next: number, x: number) => {
      const scroller = scrollerRef.current;
      if (!scroller) return;
      const clamped = Math.max(1, Math.min(maxZoom, next));
      if (clamped === zoom) return;
      zoomAnchor.current = { time: (scroller.scrollLeft + x) / pps, x };
      setZoom(clamped);
    },
    [zoom, pps],
  );

  /**
   * Zoom with the buttons, around the playhead if it's in view.
   */
  const zoomBy = (factor: number) => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const playheadX = player.clock.get() * pps - scroller.scrollLeft;
    const inView = playheadX >= 0 && playheadX <= scroller.clientWidth;
    zoomTo(zoom * factor, inView ? playheadX : scroller.clientWidth / 2);
  };

  // Ctrl+scroll zooms around the cursor. Plain scrolling pans when zoomed.
  // React's wheel listener can't prevent default, hence doing it by hand.
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return undefined;

    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey) {
        e.preventDefault();
        const x = e.clientX - scroller.getBoundingClientRect().left;
        zoomTo(zoom * Math.exp(-e.deltaY * 0.002), x);
      } else if (scroller.scrollWidth > scroller.clientWidth && e.deltaY) {
        e.preventDefault();
        scroller.scrollLeft += e.deltaY;
      }
    };

    scroller.addEventListener('wheel', onWheel, { passive: false });
    return () => scroller.removeEventListener('wheel', onWheel);
  }, [zoom, zoomTo]);

  // Keep the playhead in view while playing.
  useEffect(() => {
    if (!player.playing) return undefined;

    return player.clock.subscribe(() => {
      const scroller = scrollerRef.current;
      if (!scroller) return;
      const x = player.clock.get() * pps;
      const { scrollLeft, clientWidth } = scroller;

      if (x < scrollLeft || x > scrollLeft + clientWidth) {
        scroller.scrollLeft = x - clientWidth * 0.1;
      }
    });
  }, [player.playing, player.clock, pps]);

  // Let the dialog place dropped music where it lands.
  useEffect(() => {
    timeAtPointRef.current = (clientX, clientY) => {
      const scroller = scrollerRef.current;
      const content = contentRef.current;
      if (!scroller || !content) return null;
      const bounds = scroller.getBoundingClientRect();

      const inside =
        clientX >= bounds.left &&
        clientX <= bounds.right &&
        clientY >= bounds.top &&
        clientY <= bounds.bottom;

      if (!inside) return null;
      return (clientX - content.getBoundingClientRect().left) / pps;
    };
  }, [timeAtPointRef, pps]);

  const handleScrub = (e: React.MouseEvent) => {
    const content = contentRef.current;
    if (!content) return;
    const left = content.getBoundingClientRect().left;
    const seek = (clientX: number) => player.seek((clientX - left) / pps);
    seek(e.clientX);
    startDrag(e, (_dx, me) => seek(me.clientX));
  };

  const players = getSegmentPlayers(state.segments);
  const trackProps = {
    state,
    pps,
    selection,
    setSelection,
    apply,
    preview,
    commit,
    language,
  };

  const gameHeader = (
    <TrackHeader
      icon={<AudioLines size={14} />}
      label={getLocalePhrase(language, Phrase.KillVideoGameAudioTrack)}
      height={trackHeights.game}
      muted={state.gameMuted}
      onToggleMute={() => apply((s) => ({ ...s, gameMuted: !s.gameMuted }))}
      language={language}
    >
      <TrackVolume
        value={state.gameVolume}
        onChange={(v) => preview((s) => ({ ...s, gameVolume: v }))}
        onCommit={commit}
      />
      <div className="flex items-center gap-2 h-6">
        <Switch
          checked={state.singleAudio}
          onCheckedChange={(checked) =>
            apply((s) => ({ ...s, singleAudio: checked }))
          }
        />
        {state.singleAudio ? (
          <Select
            value={state.singleAudioPlayer}
            onValueChange={(value) =>
              apply((s) => ({ ...s, singleAudioPlayer: value }))
            }
          >
            <SelectTrigger className="h-6 px-2 py-0 text-xs flex-1 min-w-0">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {players.map((name) => (
                <SelectItem key={name} value={name}>
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : (
          <span className="text-[11px] text-foreground-lighter flex-1 truncate">
            {getLocalePhrase(language, Phrase.KillVideoSingleAudioTrackLabel)}
          </span>
        )}
        <Tooltip
          content={getLocalePhrase(
            language,
            Phrase.KillVideoSingleAudioTrackTooltip,
          )}
          side="right"
        >
          <Info size={12} className="text-foreground-lighter flex-shrink-0" />
        </Tooltip>
      </div>
    </TrackHeader>
  );

  return (
    <div className="flex flex-col gap-2 w-full">
      <div className="flex items-center gap-1">
        <Tooltip content={getLocalePhrase(language, Phrase.KillVideoUndo)}>
          <Button variant="ghost" size="xs" onClick={undo} disabled={!canUndo}>
            <Undo2 size={16} />
          </Button>
        </Tooltip>
        <Tooltip content={getLocalePhrase(language, Phrase.KillVideoRedo)}>
          <Button variant="ghost" size="xs" onClick={redo} disabled={!canRedo}>
            <Redo2 size={16} />
          </Button>
        </Tooltip>
        <span className="ml-2 text-[11px] text-foreground-lighter truncate">
          {getLocalePhrase(language, Phrase.KillVideoTimelineHint)}
        </span>
        <div className="flex-1" />
        <Tooltip content={getLocalePhrase(language, Phrase.KillVideoZoomOut)}>
          <Button
            variant="ghost"
            size="xs"
            onClick={() => zoomBy(1 / 1.5)}
            disabled={zoom <= 1}
          >
            <ZoomOut size={16} />
          </Button>
        </Tooltip>
        <span className="w-10 text-center text-[11px] font-mono text-foreground-lighter">
          {zoom.toFixed(1)}x
        </span>
        <Tooltip content={getLocalePhrase(language, Phrase.KillVideoZoomIn)}>
          <Button
            variant="ghost"
            size="xs"
            onClick={() => zoomBy(1.5)}
            disabled={zoom >= maxZoom}
          >
            <ZoomIn size={16} />
          </Button>
        </Tooltip>
      </div>

      <div className="flex w-full rounded-md border border-background-dark-gradient-to bg-background-dark-gradient-from overflow-hidden">
        <div
          className="flex-shrink-0 flex flex-col border-r border-background-dark-gradient-to bg-background-dark-gradient-to/30"
          style={{ width: headerWidth }}
        >
          <div style={{ height: rulerHeight }} />
          <TrackHeader
            icon={<Clapperboard size={14} />}
            label={getLocalePhrase(language, Phrase.KillVideoViewpointsTrack)}
            height={trackHeights.viewpoints}
            language={language}
          />
          {gameHeader}
          <TrackHeader
            icon={<Music size={14} />}
            label={getLocalePhrase(language, Phrase.KillVideoMusicTrack)}
            height={trackHeights.music}
            muted={state.musicMuted}
            onToggleMute={() =>
              apply((s) => ({ ...s, musicMuted: !s.musicMuted }))
            }
            language={language}
          >
            <TrackVolume
              value={state.musicVolume}
              onChange={(v) => preview((s) => ({ ...s, musicVolume: v }))}
              onCommit={commit}
            />
          </TrackHeader>
        </div>

        <div
          ref={scrollerRef}
          className="relative flex-1 min-w-0 overflow-x-auto overflow-y-hidden"
        >
          <div
            ref={contentRef}
            className="relative"
            style={{ width: contentWidth }}
            // A press on empty track clears the selection.
            onMouseDown={() => setSelection(null)}
          >
            <Ruler extent={extent} pps={pps} onScrub={handleScrub} />

            <div
              className="border-t border-background-dark-gradient-to"
              style={{ height: trackHeights.viewpoints }}
            >
              <ViewpointTrack {...trackProps} />
            </div>
            <div
              className="border-t border-background-dark-gradient-to"
              style={{ height: trackHeights.game }}
            >
              <GameAudioTrack state={state} pps={pps} language={language} />
            </div>
            <div
              className="border-t border-background-dark-gradient-to"
              style={{ height: trackHeights.music }}
            >
              <MusicTrack
                {...trackProps}
                clock={player.clock}
                fileDragOver={fileDragOver}
              />
            </div>

            {extent > duration && (
              // Past the end of the video: music here won't be heard.
              <div
                className="absolute bottom-0 right-0 bg-black/50 border-l-2 border-dashed border-white/40 pointer-events-none z-20"
                style={{ left: duration * pps, top: rulerHeight }}
              />
            )}

            <Playhead player={player} pps={pps} />
          </div>
        </div>
      </div>
    </div>
  );
};

export default KillVideoTimeline;
