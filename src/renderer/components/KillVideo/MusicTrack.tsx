import React, { useCallback, useState } from 'react';
import { Music, X } from 'lucide-react';
import { killVideoMusicClipFade } from 'main/constants';
import { getLocalePhrase } from 'localisation/translations';
import { Language, Phrase } from 'localisation/phrases';
import { Tooltip } from '../Tooltip/Tooltip';
import { secToMmSs } from '../../rendererutils';
import Waveform from './Waveform';
import { Clock } from './clock';
import {
  EditorState,
  fadeEnvelope,
  getClipLength,
  getMusicGain,
  getSnapTargets,
  moveClip,
  MusicClip,
  Selection,
  slipClip,
  trimClipEnd,
  trimClipStart,
} from './editor';
import { snapPixels, startDrag } from './trackUtils';

interface MusicTrackProps {
  state: EditorState;
  pps: number; // Pixels per second.
  clock: Clock;
  selection: Selection;
  setSelection: (selection: Selection) => void;
  apply: (update: (prev: EditorState) => EditorState) => void;
  preview: (update: (prev: EditorState) => EditorState) => void;
  commit: () => void;
  fileDragOver: boolean; // Files are being dragged over the timeline.
  language: Language;
}

type DragMode = 'move' | 'start' | 'end' | 'slip';

const musicColor = '#bb4220';

// Longest song name shown on a clip. The full name is in the description.
const maxNameLength = 20;

const shortenName = (name: string) =>
  name.length > maxNameLength
    ? `${name.slice(0, maxNameLength).trimEnd()}…`
    : name;

/**
 * One music clip: the trimmed part of a song, with its waveform.
 */
const MusicClipBlock = (props: {
  clip: MusicClip;
  pps: number;
  gain: number;
  muted: boolean;
  selected: boolean;
  dragMode: DragMode | null;
  onDragStart: (e: React.MouseEvent, mode: DragMode) => void;
  onRemove: () => void;
  language: Language;
}) => {
  const {
    clip,
    pps,
    gain,
    muted,
    selected,
    dragMode,
    onDragStart,
    onRemove,
    language,
  } = props;

  const length = getClipLength(clip);
  const width = length * pps;

  const envelope = useCallback(
    (t: number) =>
      fadeEnvelope(t - clip.songStart, length, killVideoMusicClipFade),
    [clip.songStart, length],
  );

  // While trimming or slipping, show the whole song faintly so it's clear
  // what's been cut off and what's left to use.
  const showGhost =
    dragMode === 'start' || dragMode === 'end' || dragMode === 'slip';
  const songLeft = (clip.start - clip.songStart) * pps;

  return (
    <>
      {showGhost && (
        <div
          className="absolute top-1 bottom-1 rounded-md border border-dashed border-white/30 bg-white/5 pointer-events-none"
          style={{ left: songLeft, width: clip.songDuration * pps }}
        >
          <Waveform
            peaks={clip.peaks}
            from={0}
            to={clip.songDuration}
            color="rgba(255,255,255,0.15)"
          />
        </div>
      )}

      <div
        className="absolute top-1 bottom-1 px-px"
        style={{ left: clip.start * pps, width }}
      >
        <Tooltip
          content={getLocalePhrase(language, Phrase.KillVideoMusicDragHint)}
          // The clip takes presses itself, to drag.
          interactiveTrigger
        >
          <div
            className={[
              'group relative h-full rounded-md overflow-hidden select-none border-2',
              dragMode === 'move' ? 'cursor-grabbing' : 'cursor-grab',
              selected ? 'border-white' : 'border-transparent',
              muted ? 'opacity-30' : '',
            ].join(' ')}
            style={{ backgroundColor: `${musicColor}40` }}
            onMouseDown={(e) => onDragStart(e, e.altKey ? 'slip' : 'move')}
          >
            <div className="absolute inset-0">
              <Waveform
                peaks={clip.peaks}
                from={clip.songStart}
                to={clip.songStop}
                color={musicColor}
                gain={muted ? 1 : gain}
                envelope={envelope}
              />
            </div>

            {width > 60 && (
              // One size and line height for the icon and both texts, so
              // they sit on the same line.
              <div className="absolute top-1 left-1.5 right-8 flex items-center gap-1.5 h-3.5 text-[11px] leading-none text-white pointer-events-none min-w-0">
                <Music size={11} className="flex-shrink-0" />
                <span className="font-semibold truncate drop-shadow">
                  {shortenName(clip.name)}
                </span>
                {width > 160 && (
                  <span className="ml-auto font-mono text-white/70 whitespace-nowrap drop-shadow">
                    {secToMmSs(clip.songStart)}–{secToMmSs(clip.songStop)}
                  </span>
                )}
              </div>
            )}

            <Tooltip
              content={getLocalePhrase(language, Phrase.KillVideoRemove)}
            >
              <button
                type="button"
                className="absolute top-1 right-1 p-0.5 rounded bg-black/50 text-white hover:bg-black/80 opacity-0 group-hover:opacity-100 transition-opacity"
                onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  onRemove();
                }}
              >
                <X size={12} />
              </button>
            </Tooltip>

            {/* Trim handles */}
            <div
              className="absolute left-0 top-0 bottom-0 w-2 cursor-ew-resize hover:bg-white/30"
              onMouseDown={(e) => onDragStart(e, 'start')}
            />
            <div
              className="absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize hover:bg-white/30"
              onMouseDown={(e) => onDragStart(e, 'end')}
            />
          </div>
        </Tooltip>
      </div>
    </>
  );
};

/**
 * The music: clips of songs placed freely along the timeline. Drag a clip
 * to move it, its edges to trim it, and Alt+drag to change which part of
 * the song plays. Clips snap to each other, the viewpoint cuts and the
 * playhead, and never overlap.
 */
const MusicTrack = (props: MusicTrackProps) => {
  const {
    state,
    pps,
    clock,
    selection,
    setSelection,
    apply,
    preview,
    commit,
    fileDragOver,
    language,
  } = props;

  const [dragging, setDragging] = useState<{
    id: string;
    mode: DragMode;
  } | null>(null);

  const gain = getMusicGain(state);

  const handleDragStart = (
    e: React.MouseEvent,
    clip: MusicClip,
    mode: DragMode,
  ) => {
    const others = state.music.filter((c) => c.id !== clip.id);
    const targets = getSnapTargets(state, clip.id, clock.get());
    const threshold = snapPixels / pps;
    const end = clip.start + getClipLength(clip);

    setSelection({ kind: 'music', id: clip.id });
    setDragging({ id: clip.id, mode });

    startDrag(
      e,
      (dx, me) => {
        const dt = dx / pps;
        // Shift turns snapping off, for when it gets in the way.
        const snapTo = me.shiftKey ? [] : targets;
        let next: MusicClip;

        if (mode === 'move') {
          next = moveClip(clip, clip.start + dt, others, snapTo, threshold);
        } else if (mode === 'start') {
          next = trimClipStart(
            clip,
            clip.start + dt,
            others,
            snapTo,
            threshold,
          );
        } else if (mode === 'end') {
          next = trimClipEnd(clip, end + dt, others, snapTo, threshold);
        } else {
          // Dragging right pulls an earlier part of the song into view.
          next = slipClip(clip, -dt);
        }

        preview((s) => ({
          ...s,
          music: s.music.map((c) => (c.id === clip.id ? next : c)),
        }));
      },
      (moved) => {
        setDragging(null);
        if (moved) commit();
      },
    );
  };

  return (
    <div className="relative h-full">
      {state.music.length < 1 && (
        <div
          className={[
            'absolute inset-1 flex items-center justify-center gap-2 rounded-md border-2 border-dashed text-xs transition-colors pointer-events-none',
            fileDragOver
              ? 'border-primary bg-primary/20 text-foreground'
              : 'border-background-dark-gradient-to text-foreground-lighter',
          ].join(' ')}
        >
          <Music size={14} />
          {getLocalePhrase(language, Phrase.KillVideoMusicDropHint)}
        </div>
      )}

      {state.music.length > 0 && fileDragOver && (
        <div className="absolute inset-0 rounded-md bg-primary/10 pointer-events-none" />
      )}

      {state.music.map((clip) => (
        <MusicClipBlock
          key={clip.id}
          clip={clip}
          pps={pps}
          gain={gain}
          muted={state.musicMuted}
          selected={selection?.kind === 'music' && selection.id === clip.id}
          dragMode={dragging?.id === clip.id ? dragging.mode : null}
          onDragStart={(e, mode) => handleDragStart(e, clip, mode)}
          onRemove={() =>
            apply((s) => ({
              ...s,
              music: s.music.filter((c) => c.id !== clip.id),
            }))
          }
          language={language}
        />
      ))}
    </div>
  );
};

export default MusicTrack;
