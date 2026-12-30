import { getLocalePhrase } from 'localisation/translations';
import { Language, Phrase } from 'localisation/phrases';
import { UiohookModifierKeyMap } from 'types/KeyTypesUIOHook';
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

const modifierKeys: Record<number, string> = {
  [UiohookModifierKeyMap.Ctrl]: 'ctrl',
  [UiohookModifierKeyMap.CtrlRight]: 'ctrl',
  [UiohookModifierKeyMap.Shift]: 'shift',
  [UiohookModifierKeyMap.ShiftRight]: 'shift',
  [UiohookModifierKeyMap.Alt]: 'alt',
  [UiohookModifierKeyMap.AltRight]: 'alt',
  [UiohookModifierKeyMap.Meta]: 'win',
  [UiohookModifierKeyMap.MetaRight]: 'win',
};

// A hotkey can be just a modifier key, so it also fires when that's pressed as
// part of another hotkey, before Manager can tell which one is wanted.
const firesOnModifiers = (
  keyCode: number,
  modifiers: string,
  pressedModifiers: string,
) =>
  pressedModifiers.split(',').includes(modifierKeys[keyCode]) &&
  firesOn(modifiers, pressedModifiers);

/**
 * Get the hotkey that conflicts with binding the given one, if any. Only
 * conflicts involving the timeline marker hotkey are checked for.
 */
const getMarkerConflict = (
  field: HotKeyField,
  keyCode: number,
  modifiers: string,
) => {
  const candidates: HotKeyField[] =
    field === markerField ? hotKeyFields : [markerField];

  return candidates.find((candidate) => {
    const { modifiersField, enabledField } = hotKeys[candidate];

    // Each settings section has its own local copy of the config.
    if (
      candidate === field ||
      (enabledField && !getConfigValue<boolean>(enabledField))
    ) {
      return false;
    }

    const savedKeyCode = getConfigValue<number>(candidate);
    const saved = getConfigValue<string>(modifiersField);

    if (
      firesOnModifiers(keyCode, modifiers, saved) ||
      firesOnModifiers(savedKeyCode, saved, modifiers)
    ) {
      return true;
    }

    // The key is negative if unbound, or for push to talk on a mouse button.
    if (keyCode <= 0 || savedKeyCode !== keyCode) {
      return false;
    }

    const [marker, other] =
      field === markerField ? [modifiers, saved] : [saved, modifiers];

    // Manager checks other shortcuts before the marker, but push to talk has
    // its own listener, so neither takes priority.
    const isPushToTalk = [field, candidate].includes('pushToTalkKey');
    return firesOn(other, marker) || (isPushToTalk && firesOn(marker, other));
  });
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
