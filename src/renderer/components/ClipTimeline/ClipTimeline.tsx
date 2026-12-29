import React, { RefObject, useLayoutEffect, useRef, useState } from 'react';
import { getLocalePhrase } from 'localisation/translations';
import { Language, Phrase } from 'localisation/phrases';
import { secToMmSs } from '../../rendererutils';
import { startDrag } from '../KillVideo/trackUtils';

interface ClipTimelineProps {
  duration: number; // All times are in seconds.
  progress: number;
  start: number;
  stop: number;
  onStartChange: (time: number) => void;
  onStopChange: (time: number) => void;
  onScrubStart: () => void;
  onScrub: (time: number) => void;
  onScrubEnd: (time: number) => void;
  language: Language;
}

// The shortest clip that can be selected, in seconds.
const minClipLength = 1;

// The width of the visible part of a handle, in pixels.
const handleWidth = 5;

// The least space to leave between the labels of the handles, in pixels.
const labelGap = 4;

const labelClass =
  'z-10 px-2 py-1 rounded-sm bg-[#757575] text-white text-xs whitespace-nowrap pointer-events-none';

const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value));

/**
 * One end of the clip. It sits just outside the selection, so that the two
 * handles and the playhead can always be told apart and grabbed, however
 * close together they are.
 */
const ClipHandle = (props: {
  side: 'start' | 'stop';
  percent: number;
  label: string;
  labelRef: RefObject<HTMLDivElement | null>;
  labelShift: number; // How far to move the label outwards, in pixels.
  onMouseDown: (e: React.MouseEvent) => void;
}) => {
  const { side, percent, label, labelRef, labelShift, onMouseDown } = props;
  const isStart = side === 'start';

  return (
    <div
      className={[
        'absolute top-0 bottom-0 w-3 flex cursor-col-resize group',
        isStart ? 'justify-end' : 'justify-start',
      ].join(' ')}
      style={isStart ? { right: `${100 - percent}%` } : { left: `${percent}%` }}
      onMouseDown={onMouseDown}
    >
      <div
        className={[
          'relative h-full bg-white transition-colors',
          'group-hover:bg-[#bb4420] group-active:bg-[#bb4420]',
          isStart ? 'rounded-l-sm' : 'rounded-r-sm',
        ].join(' ')}
        style={{ width: handleWidth }}
      >
        <div
          ref={labelRef}
          className={`absolute bottom-full left-1/2 mb-1 ${labelClass}`}
          style={{
            transform: `translateX(calc(-50% + ${isStart ? -labelShift : labelShift}px))`,
          }}
        >
          {label}
        </div>
      </div>
    </div>
  );
};

/**
 * Replaces the progress slider while clipping. The playhead stays within the
 * clip, and the ends of the clip can't cross each other. The parent is
 * expected to move the playhead along when an end is dragged past it.
 */
const ClipTimeline = (props: ClipTimelineProps) => {
  const {
    duration,
    progress,
    start,
    stop,
    onStartChange,
    onStopChange,
    onScrubStart,
    onScrub,
    onScrubEnd,
    language,
  } = props;

  const trackRef = useRef<HTMLDivElement>(null);
  const startLabelRef = useRef<HTMLDivElement>(null);
  const stopLabelRef = useRef<HTMLDivElement>(null);
  const [labelShift, setLabelShift] = useState(0);

  const toPercent = (time: number) =>
    duration > 0 ? clamp((time / duration) * 100, 0, 100) : 0;

  const playhead = clamp(progress, start, stop);
  const startPercent = toPercent(start);
  const stopPercent = toPercent(stop);
  const startLabel = `${getLocalePhrase(language, Phrase.Start)} (${secToMmSs(start)})`;
  const stopLabel = `${getLocalePhrase(language, Phrase.End)} (${secToMmSs(stop)})`;

  // The labels are centred on their handles. When that would make them
  // overlap, push them both outwards by just enough that they don't.
  useLayoutEffect(() => {
    const track = trackRef.current;
    const startEl = startLabelRef.current;
    const stopEl = stopLabelRef.current;
    if (!track || !startEl || !stopEl) return undefined;

    const updateShift = () => {
      const selected = ((stopPercent - startPercent) / 100) * track.clientWidth;
      const distance = selected + handleWidth;
      const needed = (startEl.offsetWidth + stopEl.offsetWidth) / 2 + labelGap;
      setLabelShift(Math.max(0, (needed - distance) / 2));
    };

    updateShift();
    const observer = new ResizeObserver(updateShift);
    observer.observe(track);
    return () => observer.disconnect();
  }, [startPercent, stopPercent, startLabel, stopLabel]);

  /**
   * Press anywhere on the track to move the playhead there, or as close as
   * the clip allows, and drag to scrub.
   */
  const handleTrackMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0 || !trackRef.current) return;
    const { left, width } = trackRef.current.getBoundingClientRect();

    const timeAt = (clientX: number) =>
      clamp(((clientX - left) / width) * duration, start, stop);

    let time = timeAt(e.clientX);
    onScrubStart();
    onScrub(time);

    startDrag(
      e,
      (_dx, me) => {
        time = timeAt(me.clientX);
        onScrub(time);
      },
      () => onScrubEnd(time),
    );
  };

  /**
   * Drag the playhead itself. Unlike a press on the track, this keeps it at
   * the same point under the cursor, so grabbing it off centre doesn't make
   * it jump.
   */
  const handlePlayheadMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0 || !trackRef.current) return;
    const { width } = trackRef.current.getBoundingClientRect();
    let time = playhead;
    onScrubStart();

    startDrag(
      e,
      (dx) => {
        time = clamp(playhead + (dx / width) * duration, start, stop);
        onScrub(time);
      },
      () => onScrubEnd(time),
    );
  };

  const handleStartMouseDown = (e: React.MouseEvent) => {
    if (!trackRef.current) return;
    const { width } = trackRef.current.getBoundingClientRect();
    const max = Math.max(0, stop - minClipLength);

    startDrag(e, (dx) =>
      onStartChange(clamp(start + (dx / width) * duration, 0, max)),
    );
  };

  const handleStopMouseDown = (e: React.MouseEvent) => {
    if (!trackRef.current) return;
    const { width } = trackRef.current.getBoundingClientRect();
    const min = Math.min(duration, start + minClipLength);

    startDrag(e, (dx) =>
      onStopChange(clamp(stop + (dx / width) * duration, min, duration)),
    );
  };

  return (
    <div
      ref={trackRef}
      className="relative w-full min-w-0 h-5 m-4 cursor-pointer select-none"
      onMouseDown={handleTrackMouseDown}
    >
      <div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-[#bb4420]/40" />
      <div
        className="absolute top-1/2 h-1 -translate-y-1/2 bg-[#bb4420]"
        style={{ left: `${startPercent}%`, right: `${100 - stopPercent}%` }}
      />

      <ClipHandle
        side="start"
        percent={startPercent}
        label={startLabel}
        labelRef={startLabelRef}
        labelShift={labelShift}
        onMouseDown={handleStartMouseDown}
      />
      <ClipHandle
        side="stop"
        percent={stopPercent}
        label={stopLabel}
        labelRef={stopLabelRef}
        labelShift={labelShift}
        onMouseDown={handleStopMouseDown}
      />

      {/* The z-index is needed here as well as on the label, as the transform
          traps the label's, and it hangs over the player's resize grip. */}
      <div
        className="absolute z-10 top-1/2 w-2.5 h-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_0_3px_rgba(0,0,0,0.9)] transition-colors hover:bg-[#bb4420] active:bg-[#bb4420]"
        style={{ left: `${toPercent(playhead)}%` }}
        onMouseDown={handlePlayheadMouseDown}
      >
        {/* Below the handles, clear of their labels. */}
        <div
          className={`absolute top-full left-1/2 -translate-x-1/2 mt-[9px] ${labelClass}`}
        >
          {secToMmSs(playhead)}
        </div>
      </div>
    </div>
  );
};

export default ClipTimeline;
