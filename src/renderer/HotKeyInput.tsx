import { ConfigurationSchema } from 'config/configSchema';
import {
  Dispatch,
  SetStateAction,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { AppState } from 'main/types';
import { getLocalePhrase } from 'localisation/translations';
import { Phrase } from 'localisation/phrases';
import { Info, X } from 'lucide-react';
import { PTTEventType } from 'types/KeyTypesUIOHook';
import { Button } from './components/Button/Button';
import { toast } from './components/Toast/useToast';
import { getConfigValue, setConfigValues } from './useSettings';
import Label from './components/Label/Label';
import { Tooltip } from './components/Tooltip/Tooltip';
import { Input } from './components/Input/Input';
import {
  getKeyModifiersString,
  getKeyPressEventString,
  getHotKeyFromConfig,
  getNextKeyOrMouseEvent,
} from './rendererutils';

const hotKeyLabels = {
  manualRecordHotKey: Phrase.ManualRecordHotKeyLabel,
  startFromReplayBufferHotKey: Phrase.StartFromReplayBufferHotKeyLabel,
  saveReplayBufferHotKey: Phrase.SaveReplayBufferHotKeyLabel,
  timelineMarkerHotKey: Phrase.TimelineMarkerHotKeyLabel,
};

type HotKeyField = keyof typeof hotKeyLabels;
type HotKeyModifiersField = `${HotKeyField}Modifiers`;

const markerField = 'timelineMarkerHotKey';
const hotKeyFields = Object.keys(hotKeyLabels) as HotKeyField[];

// Manager checks other shortcuts before the marker and accepts extra modifiers.
const shadowsMarker = (shortcutModifiers: string, markerModifiers: string) => {
  const pressed = markerModifiers.split(',');
  return (
    !shortcutModifiers ||
    shortcutModifiers.split(',').every((mod) => pressed.includes(mod))
  );
};

const getMarkerConflict = (
  field: HotKeyField,
  keyCode: number,
  modifiers: string,
) => {
  const bindingMarker = field === markerField;
  const candidates: HotKeyField[] = bindingMarker
    ? hotKeyFields
    : [markerField];

  return candidates.find((candidate) => {
    // Each settings section has its own local copy of the config.
    if (candidate === field || getConfigValue<number>(candidate) !== keyCode) {
      return false;
    }

    const savedModifiers = getConfigValue<string>(`${candidate}Modifiers`);
    return bindingMarker
      ? shadowsMarker(savedModifiers, modifiers)
      : shadowsMarker(modifiers, savedModifiers);
  });
};

interface HotKeyInputProps {
  appState: AppState;
  config: ConfigurationSchema;
  setConfig: Dispatch<SetStateAction<ConfigurationSchema>>;
  keyField: HotKeyField;
  modifiersField: HotKeyModifiersField;
  label: Phrase;
  description: Phrase;
}

const HotKeyInput = (props: HotKeyInputProps) => {
  const {
    appState,
    config,
    setConfig,
    keyField,
    modifiersField,
    label,
    description,
  } = props;

  const inputRef = useRef<HTMLInputElement>(null);
  const [focused, setFocused] = useState(false);

  const hotKey = getHotKeyFromConfig(config[keyField], config[modifiersField]);

  const saveHotKey = useCallback(
    (keyCode: number, modifiers: string) => {
      const values = { [keyField]: keyCode, [modifiersField]: modifiers };
      setConfig((prevState) => ({ ...prevState, ...values }));
      setConfigValues(values);
    },
    [keyField, modifiersField, setConfig],
  );

  useEffect(() => {
    if (!focused) {
      return undefined;
    }

    let cancelled = false;

    const listenNextKeyPress = async () => {
      let keyPressEvent = await getNextKeyOrMouseEvent();

      if (cancelled) {
        return;
      }

      while (
        keyPressEvent.type === PTTEventType.EVENT_MOUSE_PRESSED ||
        keyPressEvent.type === PTTEventType.EVENT_MOUSE_RELEASED
      ) {
        // Don't accept mouse events. PTT hotkey allows mouse events but
        // doesn't use this component.
        keyPressEvent = await getNextKeyOrMouseEvent();

        if (cancelled) {
          return;
        }
      }

      setFocused(false);
      inputRef.current?.blur();
      const modifiers = getKeyModifiersString(keyPressEvent);
      const conflict = getMarkerConflict(
        keyField,
        keyPressEvent.keyCode,
        modifiers,
      );

      if (conflict) {
        toast({
          title: getLocalePhrase(appState.language, Phrase.HotKeyConflict),
          description: getLocalePhrase(
            appState.language,
            hotKeyLabels[conflict],
          ),
          variant: 'destructive',
          duration: 5000,
        });
        return;
      }

      saveHotKey(keyPressEvent.keyCode, modifiers);
    };

    listenNextKeyPress();

    return () => {
      cancelled = true;
    };
  }, [focused, keyField, saveHotKey, appState.language]);

  const getHotkeyString = () => {
    if (focused) {
      return getLocalePhrase(appState.language, Phrase.PressAnyKeyCombination);
    }

    if (hotKey.keyCode > 0) {
      return `${getKeyPressEventString(hotKey, appState)} (${getLocalePhrase(
        appState.language,
        Phrase.ClickToRebind,
      )})`;
    }

    return getLocalePhrase(appState.language, Phrase.ClickToBind);
  };

  return (
    <div className="flex flex-col">
      <Label htmlFor={keyField} className="flex items-center">
        {getLocalePhrase(appState.language, label)}
        <Tooltip
          content={getLocalePhrase(appState.language, description)}
          side="right"
        >
          <Info size={20} className="inline-flex ml-2" />
        </Tooltip>
      </Label>
      <div className="flex items-center gap-2">
        <Input
          ref={inputRef}
          name={keyField}
          id={keyField}
          value={getHotkeyString()}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          readOnly
        />
        {keyField === markerField && hotKey.keyCode > 0 && (
          <Button
            variant="ghost"
            size="icon"
            title={getLocalePhrase(appState.language, Phrase.Clear)}
            onClick={() => saveHotKey(-1, '')}
          >
            <X size={16} />
          </Button>
        )}
      </div>
    </div>
  );
};

export default HotKeyInput;
