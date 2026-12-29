import React from 'react';
import { RendererVideo } from 'main/types';
import {
  getPlayerClass,
  getPlayerSpecID,
  getWoWClassColor,
} from '../../rendererutils';
import { classImages, specImages } from '../../images';

// How close, in pixels, an edge has to be dragged to something to snap.
export const snapPixels = 8;

// Movement, in pixels, before a press becomes a drag rather than a click.
const dragThreshold = 3;

/**
 * Follow a mouse drag that started with this mouse down event. onMove gets
 * the horizontal distance moved so far. onEnd gets whether it moved at all,
 * so a click can be told apart from a drag.
 */
export const startDrag = (
  e: React.MouseEvent,
  onMove: (dx: number, event: MouseEvent) => void,
  onEnd?: (moved: boolean) => void,
) => {
  if (e.button !== 0) return;
  e.preventDefault();
  e.stopPropagation();

  const startX = e.clientX;
  let moved = false;

  const handleMove = (me: MouseEvent) => {
    const dx = me.clientX - startX;
    if (!moved && Math.abs(dx) < dragThreshold) return;
    moved = true;
    onMove(dx, me);
  };

  const handleUp = () => {
    document.removeEventListener('mousemove', handleMove);
    document.removeEventListener('mouseup', handleUp);
    onEnd?.(moved);
  };

  document.addEventListener('mousemove', handleMove);
  document.addEventListener('mouseup', handleUp);
};

export const getClassColor = (video: RendererVideo) => {
  const playerClass = getPlayerClass(video);
  return playerClass === 'UNKNOWN' ? '#808080' : getWoWClassColor(playerClass);
};

export const getSpecIcon = (video: RendererVideo) => {
  const specId = getPlayerSpecID(video);

  return specId > 0
    ? specImages[specId as keyof typeof specImages]
    : classImages[getPlayerClass(video)];
};
