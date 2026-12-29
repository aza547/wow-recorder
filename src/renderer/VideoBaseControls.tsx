import {
  Dispatch,
  FC,
  SetStateAction,
  useEffect,
  useRef,
  useState,
} from 'react';
import { AppState, Encoder, RecStatus } from 'main/types';
import { obsResolutions } from 'main/constants';
import { configSchema, ConfigurationSchema } from 'config/configSchema';
import { ESupportedEncoders, QualityPresets } from 'main/obsEnums';
import { Info, Wand } from 'lucide-react';
import { getLocalePhrase } from 'localisation/translations';
import { setConfigValues } from './useSettings';
import {
  encoderFilter,
  isHighRes,
  mapEncoderToString,
  mapStringToEncoder,
  translateQuality,
} from './rendererutils';
import Label from './components/Label/Label';
import {
  ToggleGroup,
  ToggleGroupItem,
} from './components/ToggleGroup/ToggleGroup';
import Switch from './components/Switch/Switch';
import { Tooltip } from './components/Tooltip/Tooltip';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './components/Select/Select';
import TextBanner from './components/TextBanner/TextBanner';
import { Phrase } from 'localisation/phrases';
import { Button } from './components/Button/Button';
import CustomResolutionInput from './CustomResolutionInput';
import { formatResolutionRange, getOutputResolution } from 'utils/resolution';

const ipc = window.electron.ipcRenderer;

const outputResolutions = Object.keys(obsResolutions);
const fpsOptions = [10, 20, 30, 60];

interface IProps {
  recorderStatus: RecStatus;
  appState: AppState;
  setPreviewEnabled: Dispatch<SetStateAction<boolean>>;
  config: ConfigurationSchema;
  setConfig: Dispatch<SetStateAction<ConfigurationSchema>>;
}

/**
 * The video base controls. The distinction here between the controls in
 * VideoSourceControls is that the base controls can't be changed live.
 *
 *   - If we're mid encounter, we can't allow settings changes as we can't
 *     stop/start the recording without ruining the clip.
 *   - If WoW is open, OBS is recording but it's uninteresting footage,
 *     changes are allowed but we will need to restart the recorder.
 *   - Otherwise, let the user do whatever they want.
 */
const VideoBaseControls: FC<IProps> = (props: IProps) => {
  const { recorderStatus, appState, setPreviewEnabled, config, setConfig } =
    props;
  const { language } = appState;
  const initialRender = useRef(true);
  const outputResolution = getOutputResolution(config);
  const highRes = isHighRes(outputResolution);
  const [encoders, setEncoders] = useState<Encoder[]>([]);

  // This is the current value the app was launched with.
  const [hardwareAcceleration, setHardwareAcceleration] =
    useState<boolean>(true);

  useEffect(() => {
    const getAvailableEncoders = async () => {
      const allEncoders = await ipc.invoke('getEncoders', []);

      const availableEncoders = allEncoders
        .filter((s: string) => encoderFilter(s, highRes, appState.isLinux))
        .map(mapStringToEncoder)
        .sort((a: Encoder, b: Encoder) => a.type < b.type);

      setEncoders(availableEncoders);
    };

    const getHardwareAccel = async () => {
      const value = await ipc.getHardwareAcceleration();
      setHardwareAcceleration(value);
    };

    getAvailableEncoders();
    getHardwareAccel();

    // The reset of this effect handles config changes, so if it's the
    // initial render then just return here.
    if (initialRender.current) {
      initialRender.current = false;
      return;
    }

    setConfigValues({
      obsFPS: config.obsFPS,
      obsQuality: config.obsQuality,
      obsRecEncoder: config.obsRecEncoder,
    });

    ipc.reconfigureBase();
  }, [
    outputResolution,
    config.obsFPS,
    config.obsQuality,
    config.obsRecEncoder,
    highRes,
    appState.isLinux,
  ]);

  const isComponentDisabled = () => {
    const isRecording = recorderStatus === RecStatus.Recording;
    const isOverrunning = recorderStatus === RecStatus.Overrunning;
    return isRecording || isOverrunning;
  };

  const updateResolution = (changes: Partial<ConfigurationSchema>) => {
    // Save now, as if this doesn't change the resolution in use then the
    // effect above won't run, and there's no need to reconfigure.
    setConfigValues(changes);

    setConfig((prevState) => {
      const next = { ...prevState, ...changes };
      const nextHighRes = isHighRes(getOutputResolution(next));

      if (
        nextHighRes &&
        !encoderFilter(next.obsRecEncoder, true, appState.isLinux)
      ) {
        next.obsRecEncoder = ESupportedEncoders.OBS_X264;
      }

      return next;
    });
  };

  const getCanvasResolutionSelect = () => {
    if (isComponentDisabled()) {
      return <></>;
    }

    return (
      <div className="flex flex-col w-1/4 min-w-40 max-w-60">
        <Label className="flex items-center">
          {getLocalePhrase(language, Phrase.CanvasResolutionLabel)}
          <Tooltip
            content={getLocalePhrase(
              language,
              configSchema.obsOutputResolution.description,
            )}
            side="right"
          >
            <Info size={20} className="inline-flex ml-2" />
          </Tooltip>
        </Label>
        <Select
          value={config.obsOutputResolution}
          onValueChange={(value) =>
            updateResolution({ obsOutputResolution: value })
          }
          onOpenChange={(open) => setPreviewEnabled(!open)}
          disabled={config.customResolution}
        >
          <SelectTrigger className="w-full">
            <SelectValue
              placeholder={getLocalePhrase(language, Phrase.SelectResolution)}
            />
          </SelectTrigger>
          <SelectContent side="right" position="popper">
            {outputResolutions.map((resolution) => (
              <SelectItem key={resolution} value={resolution}>
                {resolution}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    );
  };

  const getCustomResolutionControls = () => {
    if (isComponentDisabled()) {
      return <></>;
    }

    const description = getLocalePhrase(
      language,
      configSchema.customResolution.description,
    );

    const range = formatResolutionRange(
      getLocalePhrase(language, Phrase.CustomResolutionRange),
    );

    return (
      <div className="flex flex-col">
        <Label htmlFor="customResolution" className="flex items-center">
          {getLocalePhrase(language, Phrase.CustomResolutionLabel)}
          <Tooltip content={`${description} ${range}`} side="right">
            <Info size={20} className="inline-flex ml-2" />
          </Tooltip>
        </Label>
        <div className="grid min-h-10 grid-cols-[auto_1fr] items-center gap-x-4">
          <Switch
            checked={config.customResolution}
            id="customResolution"
            name="customResolution"
            onCheckedChange={(checked) =>
              updateResolution({ customResolution: checked })
            }
          />
          {config.customResolution && (
            <CustomResolutionInput
              language={language}
              resolution={outputResolution}
              onApply={(value) =>
                updateResolution({ customOutputResolution: value })
              }
            />
          )}
        </div>
      </div>
    );
  };

  const setFPS = (fps: string) => {
    if (fps === null) {
      return;
    }

    setConfig((prevState) => {
      return {
        ...prevState,
        obsFPS: parseInt(fps, 10),
      };
    });
  };

  const getFPSToggle = () => {
    if (isComponentDisabled()) {
      return <></>;
    }

    return (
      <div>
        <Label className="flex items-center">
          {getLocalePhrase(language, Phrase.FPSLabel)}
          <Tooltip
            content={getLocalePhrase(language, configSchema.obsFPS.description)}
            side="right"
          >
            <Info size={20} className="inline-flex ml-2" />
          </Tooltip>
        </Label>
        <ToggleGroup
          value={config.obsFPS.toString()}
          onValueChange={setFPS}
          size="sm"
          type="single"
          variant="outline"
        >
          {fpsOptions.map((fpsOption) => (
            <ToggleGroupItem
              key={fpsOption.toString()}
              value={fpsOption.toString()}
            >
              {fpsOption}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
    );
  };

  const setQuality = (value: string) => {
    setConfig((prevState) => {
      return {
        ...prevState,
        obsQuality: value,
      };
    });
  };

  const getDisabledText = () => {
    if (!isComponentDisabled()) {
      return <></>;
    }

    return (
      <TextBanner>
        {getLocalePhrase(language, Phrase.SettingsDisabledText)}
      </TextBanner>
    );
  };

  const getQualitySelect = () => {
    if (isComponentDisabled()) {
      return <></>;
    }

    const options = Object.values(QualityPresets);

    return (
      <div className="flex flex-col w-1/4 min-w-40 max-w-60">
        <Label className="flex items-center">
          {getLocalePhrase(language, Phrase.QualityLabel)}
          <Tooltip
            content={getLocalePhrase(
              language,
              configSchema.obsQuality.description,
            )}
            side="right"
          >
            <Info size={20} className="inline-flex ml-2" />
          </Tooltip>
        </Label>
        <Select
          value={config.obsQuality}
          onValueChange={setQuality}
          onOpenChange={(open) => setPreviewEnabled(!open)}
          disabled={isComponentDisabled()}
        >
          <SelectTrigger className="w-full">
            <SelectValue
              placeholder={getLocalePhrase(language, Phrase.SelectQuality)}
            />
          </SelectTrigger>
          <SelectContent>
            {options.map((option) => (
              <SelectItem key={option} value={option}>
                {translateQuality(option, language)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    );
  };

  const setEncoder = (value: string) => {
    setConfig((prevState) => {
      return {
        ...prevState,
        obsRecEncoder: value,
      };
    });
  };

  const autoSelectEncoder = async () => {
    const encoder = await ipc.getSensibleEncoderDefault();
    setConfig((prevState) => {
      return {
        ...prevState,
        obsRecEncoder: encoder,
      };
    });
  };

  const getEncoderSelect = () => {
    if (isComponentDisabled()) {
      return <></>;
    }

    let tooltip = getLocalePhrase(
      language,
      configSchema.obsRecEncoder.description,
    );

    // H264 is always available.
    tooltip += '\n\n';
    tooltip += getLocalePhrase(language, Phrase.CodecDescriptionH264);

    const values = encoders.map((e) => e.value);

    if (
      values.includes(ESupportedEncoders.AMD_H265) ||
      values.includes(ESupportedEncoders.NVENC_H265)
    ) {
      // Include H265 description if it's available.
      tooltip += '\n\n';
      tooltip += getLocalePhrase(language, Phrase.CodecDescriptionH265);
    }

    if (
      values.includes(ESupportedEncoders.AMD_AV1) ||
      values.includes(ESupportedEncoders.NVENC_AV1) ||
      values.includes(ESupportedEncoders.QSV_AV1) ||
      values.includes(ESupportedEncoders.VAAPI_AV1)
    ) {
      // Include AV1 description if it's available.
      tooltip += '\n\n';
      tooltip += getLocalePhrase(language, Phrase.CodecDescriptionAV1);
    }

    return (
      <div className="flex flex-col w-1/4 min-w-60 max-w-80">
        <Label className="flex items-center">
          {getLocalePhrase(language, Phrase.VideoEncoderLabel)}
          <Tooltip
            content={tooltip}
            side="bottom"
            maxWidth={600}
            className="whitespace-pre-line"
          >
            <Info size={20} className="inline-flex ml-2" />
          </Tooltip>
        </Label>
        <div className="flex flex-row gap-x-2">
          <Select
            value={config.obsRecEncoder}
            onValueChange={setEncoder}
            onOpenChange={(open) => setPreviewEnabled(!open)}
            disabled={isComponentDisabled()}
          >
            <SelectTrigger className="w-full">
              <SelectValue
                placeholder={getLocalePhrase(language, Phrase.SelectEncoder)}
              />
            </SelectTrigger>
            <SelectContent>
              {encoders.map((encoder) => (
                <SelectItem key={encoder.name} value={encoder.value}>
                  {mapEncoderToString(encoder, language)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Tooltip
            content={getLocalePhrase(language, Phrase.AutoSelectEncoderTooltip)}
            side="right"
          >
            <Button variant="ghost" onClick={autoSelectEncoder}>
              <Wand />
            </Button>
          </Tooltip>
        </div>
      </div>
    );
  };

  const getHardwareAccelerationWarning = () => {
    // Show the warning re hardware acceleration if if either the app was
    // launched without it (most likely), or the user has disabled it (less
    // likely, but will cause issues on next app launch).
    const showCodecWarning =
      (!hardwareAcceleration || !config.hardwareAcceleration) &&
      (config.obsRecEncoder === ESupportedEncoders.AMD_H265 ||
        config.obsRecEncoder === ESupportedEncoders.AMD_AV1 ||
        config.obsRecEncoder === ESupportedEncoders.NVENC_H265 ||
        config.obsRecEncoder === ESupportedEncoders.NVENC_AV1 ||
        config.obsRecEncoder === ESupportedEncoders.QSV_AV1 ||
        config.obsRecEncoder === ESupportedEncoders.VAAPI_AV1);

    if (!showCodecWarning) {
      return <></>;
    }

    return (
      <span className="text-error text-sm">
        {getLocalePhrase(appState.language, Phrase.CodecNeedsHardwareRendering)}
      </span>
    );
  };

  return (
    <div className="flex flex-col items-start w-fullg gap-y-4">
      {getDisabledText()}
      <div className="flex items-center w-full gap-x-8">
        {getFPSToggle()}
        {getQualitySelect()}
        {getEncoderSelect()}
      </div>
      <div className="flex items-start w-full gap-x-8">
        {getCanvasResolutionSelect()}
        {getCustomResolutionControls()}
      </div>
      {getHardwareAccelerationWarning()}
    </div>
  );
};

export default VideoBaseControls;
