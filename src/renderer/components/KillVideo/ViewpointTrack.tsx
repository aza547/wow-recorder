import React, { useState } from 'react';
import { Copy, X } from 'lucide-react';
import { getLocalePhrase } from 'localisation/translations';
import { Language, Phrase } from 'localisation/phrases';
import { Tooltip } from '../Tooltip/Tooltip';
import { getPlayerName, secToMmSs } from '../../rendererutils';
import {
  canDuplicateSegment,
  canRemoveSegment,
  duplicateSegment,
  EditorState,
  moveBoundary,
  moveSegment,
  removeSegment,
  Selection,
} from './editor';
import { getClassColor, getSpecIcon, startDrag } from './trackUtils';

interface ViewpointTrackProps {
  state: EditorState;
  pps: number; // Pixels per second.
  selection: Selection;
  setSelection: (selection: Selection) => void;
  apply: (update: (prev: EditorState) => EditorState) => void;
  preview: (update: (prev: EditorState) => EditorState) => void;
  commit: () => void;
  language: Language;
}

const CornerButton = (props: {
  tooltip: string;
  disabled: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) => {
  const { tooltip, disabled, onClick, children } = props;

  return (
    <Tooltip content={tooltip}>
      <button
        type="button"
        // Without this the press starts dragging the viewpoint instead.
        draggable={false}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          if (!disabled) onClick();
        }}
        className={[
          'p-0.5 rounded bg-black/50 text-white',
          disabled ? 'opacity-40 cursor-not-allowed' : 'hover:bg-black/80',
        ].join(' ')}
      >
        {children}
      </button>
    </Tooltip>
  );
};

/**
 * The viewpoints, laid end to end across the fight. Drag to reorder, drag
 * the gaps between them to move time from one to the other.
 */
const ViewpointTrack = (props: ViewpointTrackProps) => {
  const {
    state,
    pps,
    selection,
    setSelection,
    apply,
    preview,
    commit,
    language,
  } = props;

  const { segments } = state;
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [dropIdx, setDropIdx] = useState<number | null>(null);

  const handleDragOver = (e: React.DragEvent) => {
    if (dragIdx === null) return;
    e.preventDefault();

    const rect = e.currentTarget.getBoundingClientRect();
    const t = (e.clientX - rect.left) / pps;
    const over = segments.findIndex((seg) => t < (seg.start + seg.stop) / 2);
    setDropIdx(over === -1 ? segments.length : over);
  };

  const handleDrop = (e: React.DragEvent) => {
    if (dragIdx === null) return;
    e.preventDefault();

    if (dropIdx !== null) {
      apply((s) => ({
        ...s,
        segments: moveSegment(s.segments, dragIdx, dropIdx),
      }));
    }

    setDragIdx(null);
    setDropIdx(null);
  };

  const handleBoundaryMouseDown = (e: React.MouseEvent, idx: number) => {
    const startTime = segments[idx].stop;

    startDrag(
      e,
      (dx) =>
        preview((s) => ({
          ...s,
          segments: moveBoundary(s.segments, idx, startTime + dx / pps),
        })),
      commit,
    );
  };

  // A drop is a no-op if it'd put the viewpoint back where it was.
  const showDrop =
    dragIdx !== null &&
    dropIdx !== null &&
    dropIdx !== dragIdx &&
    dropIdx !== dragIdx + 1;

  const dropX =
    dropIdx === null
      ? 0
      : (dropIdx < segments.length
          ? segments[dropIdx].start
          : segments[segments.length - 1].stop) * pps;

  return (
    <div
      className="relative h-full"
      onDragOver={handleDragOver}
      onDrop={handleDrop}
    >
      {segments.map((seg, idx) => {
        const width = (seg.stop - seg.start) * pps;
        const color = getClassColor(seg.video);
        const selected =
          selection?.kind === 'segment' && selection.id === seg.id;
        const name = getPlayerName(seg.video) || seg.video.videoName;
        const canDuplicate = canDuplicateSegment(seg);
        const canRemove = canRemoveSegment(segments);

        return (
          <div
            key={seg.id}
            className="absolute top-1 bottom-1 px-px"
            style={{ left: seg.start * pps, width }}
          >
            <div
              draggable
              onDragStart={(e) => {
                e.dataTransfer.effectAllowed = 'move';
                setDragIdx(idx);
              }}
              onDragEnd={() => {
                setDragIdx(null);
                setDropIdx(null);
              }}
              // Keep the press from reaching the track, which deselects.
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                setSelection({ kind: 'segment', id: seg.id });
              }}
              className={[
                'group relative h-full rounded-md overflow-hidden cursor-grab select-none',
                'border-2 transition-opacity',
                selected ? 'border-white' : 'border-transparent',
                dragIdx === idx ? 'opacity-40' : 'opacity-100',
              ].join(' ')}
              style={{
                background: `linear-gradient(180deg, ${color} 0%, ${color}bb 100%)`,
              }}
            >
              <div className="flex items-center gap-1.5 h-full px-2 text-black pointer-events-none min-w-0">
                <img
                  src={getSpecIcon(seg.video)}
                  alt=""
                  className="w-6 h-6 rounded border border-black/60 object-cover flex-shrink-0"
                />
                {width > 90 && (
                  <div className="flex flex-col min-w-0 leading-tight">
                    <span className="text-[12px] font-bold truncate">
                      {name}
                    </span>
                    <span className="text-[10px] font-mono">
                      {secToMmSs(seg.stop - seg.start)}
                    </span>
                  </div>
                )}
              </div>

              <div className="absolute top-1 right-1 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                <CornerButton
                  tooltip={getLocalePhrase(
                    language,
                    canDuplicate
                      ? Phrase.KillVideoDuplicate
                      : Phrase.KillVideoDuplicateTooShort,
                  )}
                  disabled={!canDuplicate}
                  onClick={() =>
                    apply((s) => ({
                      ...s,
                      segments: duplicateSegment(s.segments, seg.id),
                    }))
                  }
                >
                  <Copy size={12} />
                </CornerButton>
                <CornerButton
                  tooltip={getLocalePhrase(
                    language,
                    canRemove
                      ? Phrase.KillVideoRemove
                      : Phrase.KillVideoRemoveTooFew,
                  )}
                  disabled={!canRemove}
                  onClick={() =>
                    apply((s) => ({
                      ...s,
                      segments: removeSegment(s.segments, seg.id),
                    }))
                  }
                >
                  <X size={12} />
                </CornerButton>
              </div>
            </div>
          </div>
        );
      })}

      {segments.slice(0, -1).map((seg, idx) => (
        <div
          key={`boundary-${seg.id}`}
          className="absolute top-0 bottom-0 w-3 -translate-x-1/2 z-10 cursor-col-resize group/boundary flex justify-center"
          style={{ left: seg.stop * pps }}
          onMouseDown={(e) => handleBoundaryMouseDown(e, idx)}
        >
          <div className="w-0.5 h-full bg-transparent group-hover/boundary:bg-white/80 transition-colors" />
        </div>
      ))}

      {showDrop && (
        <div
          className="absolute top-0 bottom-0 w-1 -translate-x-1/2 bg-white rounded-full z-20 pointer-events-none"
          style={{ left: dropX }}
        />
      )}
    </div>
  );
};

export default ViewpointTrack;
