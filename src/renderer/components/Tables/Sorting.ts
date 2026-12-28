import { Row, stockFeatures } from '@tanstack/react-table';
import { getLocalePhrase } from 'localisation/translations';
import { Language, Phrase } from 'localisation/phrases';
import { RendererVideo } from 'main/types';
import {
  countUniqueViewpoints,
  getActivityName,
  getVideoResultText,
  isMythicPlusUtil,
  isRaidUtil,
  raidResultToPercent,
} from 'renderer/rendererutils';

export const resultSort = (
  a: Row<typeof stockFeatures, RendererVideo>,
  b: Row<typeof stockFeatures, RendererVideo>,
  language: Language,
) => {
  if (isRaidUtil(a.original) && isRaidUtil(b.original)) {
    const rA = raidResultToPercent(a.original) ?? 100;
    const rB = raidResultToPercent(b.original) ?? 100;
    return rB - rA;
  }

  const resultA = getVideoResultText(a.original, language);
  const resultB = getVideoResultText(b.original, language);

  if (isMythicPlusUtil(a.original) && isMythicPlusUtil(b.original)) {
    const depleted = getLocalePhrase(language, Phrase.Depleted);
    const abandoned = getLocalePhrase(language, Phrase.Abandoned);

    if (resultA === abandoned) {
      return 1;
    }

    if (resultB === abandoned) {
      return -1;
    }

    if (resultA === depleted) {
      return 1;
    }

    if (resultB === depleted) {
      return -1;
    }
  }

  return resultB.localeCompare(resultA);
};

export const levelSort = (
  a: Row<typeof stockFeatures, RendererVideo>,
  b: Row<typeof stockFeatures, RendererVideo>,
) => {
  const resultA = a.original.keystoneLevel || a.original.level || 0;
  const resultB = b.original.keystoneLevel || b.original.level || 0;
  return resultA - resultB;
};

export const durationSort = (
  a: Row<typeof stockFeatures, RendererVideo>,
  b: Row<typeof stockFeatures, RendererVideo>,
) => {
  const resultA = a.original.duration;
  const resultB = b.original.duration;
  return resultA - resultB;
};

export const viewPointCountSort = (
  a: Row<typeof stockFeatures, RendererVideo>,
  b: Row<typeof stockFeatures, RendererVideo>,
) => {
  const countA = countUniqueViewpoints(a.original);
  const countB = countUniqueViewpoints(b.original);

  if (countA !== countB) {
    return countA - countB;
  }

  const playerA = a.original.player?._name || '';
  const playerB = b.original.player?._name || '';
  return playerB.localeCompare(playerA);
};

/**
 * Sort by how many videos in the group match, then by the size of the group.
 */
const groupCountSort = (
  a: RendererVideo,
  b: RendererVideo,
  matches: (rv: RendererVideo) => boolean,
) => {
  const groupA = [a, ...a.multiPov];
  const groupB = [b, ...b.multiPov];

  const countA = groupA.filter(matches).length;
  const countB = groupB.filter(matches).length;

  return countA - countB || groupA.length - groupB.length;
};

export const lockedCountSort = (
  a: Row<typeof stockFeatures, RendererVideo>,
  b: Row<typeof stockFeatures, RendererVideo>,
) => groupCountSort(a.original, b.original, (rv) => rv.isProtected);

export const taggedCountSort = (
  a: Row<typeof stockFeatures, RendererVideo>,
  b: Row<typeof stockFeatures, RendererVideo>,
) => groupCountSort(a.original, b.original, (rv) => Boolean(rv.tag));

export const clipActivitySort = (
  a: Row<typeof stockFeatures, RendererVideo>,
  b: Row<typeof stockFeatures, RendererVideo>,
  language: Language,
) => {
  const activityA = getActivityName(a.original, language);
  const activityB = getActivityName(b.original, language);
  return activityB.localeCompare(activityA);
};
