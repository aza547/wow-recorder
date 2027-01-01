import { configSchema, ConfigurationSchema } from 'config/configSchema';
import React, { Dispatch, SetStateAction, useEffect, useRef } from 'react';
import { ActivityStatus, AppState } from 'main/types';
import { VideoCategory } from 'types/VideoCategory';
import { getLocalePhrase } from 'localisation/translations';
import { setConfigValues } from './useSettings';
import Switch from './components/Switch/Switch';
import Label from './components/Label/Label';
import { Phrase } from 'localisation/phrases';
import { Tooltip } from './components/Tooltip/Tooltip';
import { Info } from 'lucide-react';
import HotKeyInput from './HotKeyInput';
import { warnOnMarkerConflict } from './hotKeyConflicts';
import TextBanner from './components/TextBanner/TextBanner';

interface IProps {
  activityStatus: ActivityStatus | null;
  appState: AppState;
  config: ConfigurationSchema;
  setConfig: Dispatch<SetStateAction<ConfigurationSchema>>;
}

const ManualSettings = (props: IProps) => {
  const { activityStatus, appState, config, setConfig } = props;
  const initialRender = useRef(true);

  useEffect(() => {
    // Don't fire on the initial render.
    if (initialRender.current) {
      initialRender.current = false;
      return;
    }

    setConfigValues({
      manualRecord: config.manualRecord,
      manualRecordHotKey: config.manualRecordHotKey,
      manualRecordHotKeyModifiers: config.manualRecordHotKeyModifiers,
      manualRecordSoundAlert: config.manualRecordSoundAlert,
    });
  }, [
    config.manualRecord,
    config.manualRecordHotKey,
    config.manualRecordHotKeyModifiers,
    config.manualRecordSoundAlert,
  ]);

  const isComponentDisabled = () => {
    return activityStatus?.category === VideoCategory.Manual;
  };

  const getSwitch = (
    preference: keyof ConfigurationSchema,
    changeFn: (checked: boolean) => void,
  ) => (
    <Switch
      checked={Boolean(config[preference])}
      name={preference}
      onCheckedChange={changeFn}
    />
  );

  const getSwitchForm = (
    preference: keyof ConfigurationSchema,
    label: Phrase,
    changeFn: (checked: boolean) => void,
  ) => {
    return (
      <div className="flex flex-col w-[140px]">
        <Label htmlFor={preference} className="flex items-center">
          {getLocalePhrase(appState.language, label)}
          <Tooltip
            content={getLocalePhrase(
              appState.language,
              configSchema[preference].description,
            )}
            side="right"
          >
            <Info size={20} className="inline-flex ml-2" />
          </Tooltip>
        </Label>
        <div className="flex h-10 items-center">
          {getSwitch(preference, changeFn)}
        </div>
      </div>
    );
  };

  const setRecordManual = (checked: boolean) => {
    setConfig((prevState) => {
      return {
        ...prevState,
        manualRecord: checked,
      };
    });

    if (checked) {
      // The marker hotkey may have been bound to the same key while disabled.
      (['manualRecordHotKey', 'startFromReplayBufferHotKey'] as const).some(
        (field) =>
          warnOnMarkerConflict(
            field,
            config[field],
            config[`${field}Modifiers`],
            appState.language,
          ),
      );
    }
  };

  const setSoundAlert = (checked: boolean) => {
    setConfig((prevState) => {
      return {
        ...prevState,
        manualRecordSoundAlert: checked,
      };
    });
  };

  if (isComponentDisabled()) {
    return (
      <TextBanner>
        {getLocalePhrase(appState.language, Phrase.SettingsDisabledText)}
      </TextBanner>
    );
  }

  return (
    <div className="flex flex-row flex-wrap gap-x-4 gap-y-2">
      {getSwitchForm(
        'manualRecord',
        Phrase.ManualRecordSwitchLabel,
        setRecordManual,
      )}

      {config.manualRecord &&
        getSwitchForm(
          'manualRecordSoundAlert',
          Phrase.ManualRecordSoundAlertLabel,
          setSoundAlert,
        )}

      {config.manualRecord && (
        <div className="flex flex-row gap-x-6">
          <HotKeyInput
            appState={appState}
            config={config}
            setConfig={setConfig}
            keyField="manualRecordHotKey"
            modifiersField="manualRecordHotKeyModifiers"
            label={Phrase.ManualRecordHotKeyLabel}
            description={Phrase.ManualRecordHotKeyDescription}
          />
          <HotKeyInput
            appState={appState}
            config={config}
            setConfig={setConfig}
            keyField="startFromReplayBufferHotKey"
            modifiersField="startFromReplayBufferHotKeyModifiers"
            label={Phrase.StartFromReplayBufferHotKeyLabel}
            description={Phrase.StartFromReplayBufferHotKeyDescription}
          />
        </div>
      )}
    </div>
  );
};

export default ManualSettings;
