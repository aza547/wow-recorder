import { getLocalePhrase } from 'localisation/translations';
import { Language, Phrase } from 'localisation/phrases';
import { toast } from './components/Toast/useToast';
import { getConfigValue } from './useSettings';

const hotKeys = {
  manualRecordHotKey: {
    label: Phrase.ManualRecordHotKeyLabel,
    modifiersField: 'manualRecordHotKeyModifiers',
    enabledField: 'manualRecord',
  },
  startFromReplayBufferHotKey: {
    label: Phrase.StartFromReplayBufferHotKeyLabel,
    modifiersField: 'startFromReplayBufferHotKeyModifiers',
    enabledField: 'manualRecord',
  },
  saveReplayBufferHotKey: {
    label: Phrase.SaveReplayBufferHotKeyLabel,
    modifiersField: 'saveReplayBufferHotKeyModifiers',
    enabledField: null,
  },
  timelineMarkerHotKey: {
    label: Phrase.TimelineMarkerHotKeyLabel,
    modifiersField: 'timelineMarkerHotKeyModifiers',
    enabledField: null,
  },
  pushToTalkKey: {
    label: Phrase.PushToTalkKeyLabel,
    modifiersField: 'pushToTalkModifiers',
    enabledField: 'pushToTalk',
  },
};

type HotKeyField = keyof typeof hotKeys;

const markerField = 'timelineMarkerHotKey';
const hotKeyFields = Object.keys(hotKeys) as HotKeyField[];

// All hotkeys accept extra modifiers, so one also fires on the press of another
// with the same key if its modifiers are a subset of the other's.
const firesOn = (modifiers: string, pressedModifiers: string) => {
  const pressed = pressedModifiers.split(',');
  return (
    !modifiers || modifiers.split(',').every((mod) => pressed.includes(mod))
  );
};

/**
 * Get the hotkey that conflicts with binding the given one, if any. Only
 * conflicts involving the timeline marker hotkey are checked for.
 */
const getMarkerConflict = (
  field: HotKeyField,
  keyCode: number,
  modifiers: string,
) => {
  if (keyCode <= 0) {
    // Unbound, or push to talk on a mouse button.
    return undefined;
  }

  const candidates = field === markerField ? hotKeyFields : [markerField];

  return candidates.find((candidate) => {
    const { modifiersField, enabledField } = hotKeys[candidate as HotKeyField];

    // Each settings section has its own local copy of the config.
    if (
      candidate === field ||
      getConfigValue<number>(candidate) !== keyCode ||
      (enabledField && !getConfigValue<boolean>(enabledField))
    ) {
      return false;
    }

    const saved = getConfigValue<string>(modifiersField);

    if (field === 'pushToTalkKey' || candidate === 'pushToTalkKey') {
      // Push to talk has its own listener, so neither takes priority.
      return firesOn(saved, modifiers) || firesOn(modifiers, saved);
    }

    // Manager checks other shortcuts before the marker.
    return field === markerField
      ? firesOn(saved, modifiers)
      : firesOn(modifiers, saved);
  }) as HotKeyField | undefined;
};

/**
 * Check for a conflict with binding the given hotkey, telling the user if
 * there is one.
 */
export const warnOnMarkerConflict = (
  field: HotKeyField,
  keyCode: number,
  modifiers: string,
  language: Language,
) => {
  const conflict = getMarkerConflict(field, keyCode, modifiers);

  if (!conflict) {
    return false;
  }

  toast({
    title: getLocalePhrase(language, Phrase.HotKeyConflict),
    description: getLocalePhrase(language, hotKeys[conflict].label),
    variant: 'destructive',
    duration: 5000,
  });

  return true;
};
