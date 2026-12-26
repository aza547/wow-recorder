import { Box } from '@mui/material';
import React, { Dispatch, SetStateAction, useState } from 'react';
import { AppState, RecStatus, SceneItem } from 'main/types';
import { Phrase } from 'localisation/phrases';
import { getLocalePhrase } from 'localisation/translations';
import RecorderPreview from './RecorderPreview';
import ChatOverlayControls from './ChatOverlayControls';
import VideoSourceControls from './VideoSourceControls';
import AudioSourceControls from './AudioSourceControls';
import VideoBaseControls from './VideoBaseControls';
import PerformancePanel from './PerformancePanel';
import { ScrollArea } from './components/ScrollArea/ScrollArea';
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from './components/Tabs/Tabs';
import { Button } from './components/Button/Button';
import Switch from './components/Switch/Switch';
import { Tooltip } from './components/Tooltip/Tooltip';
import { ConfigurationSchema } from 'config/configSchema';

const ipc = window.electron.ipcRenderer;
const devMode = process.env.NODE_ENV === 'development';

interface IProps {
  appState: AppState;
  recorderStatus: RecStatus;
  config: ConfigurationSchema;
  setConfig: Dispatch<SetStateAction<ConfigurationSchema>>;
  previewEnabled: boolean;
  setPreviewEnabled: Dispatch<SetStateAction<boolean>>;
}

const SceneEditor: React.FC<IProps> = (props: IProps) => {
  const {
    recorderStatus,
    appState,
    config,
    setConfig,
    previewEnabled,
    setPreviewEnabled,
  } = props;
  const [snapEnabled, setSnapEnabled] = useState(true);

  const renderResetGameButton = () => {
    return (
      <Button
        className="flex w-[80px] text-xs text-foreground-lighter whitespace-normal break-words text-center"
        variant="ghost"
        size="xs"
        onClick={() => ipc.resetSourcePosition(SceneItem.GAME)}
      >
        {getLocalePhrase(appState.language, Phrase.ResetGameButtonText)}
      </Button>
    );
  };

  const renderResetOverlayButton = () => {
    return (
      <Button
        className="flex w-[80px] text-xs text-foreground-lighter whitespace-normal break-words text-center"
        variant="ghost"
        size="xs"
        onClick={() => {
          setConfig((prev) => ({
            ...prev,
            chatOverlayCropX: 0,
            chatOverlayCropY: 0,
          }));
          ipc.resetSourcePosition(SceneItem.OVERLAY);
        }}
      >
        {getLocalePhrase(appState.language, Phrase.ResetOverlayButtonText)}
      </Button>
    );
  };

  const renderToggleSnappingSwitch = () => {
    return (
      <Tooltip
        content={getLocalePhrase(
          appState.language,
          Phrase.SourceSnappingSwitchTooltip,
        )}
        side="bottom"
      >
        <div className="flex items-center justify-center text-xs text-card-foreground font-medium gap-x-2">
          {getLocalePhrase(appState.language, Phrase.SourceSnappingSwitchText)}
          <Switch checked={snapEnabled} onCheckedChange={setSnapEnabled} />
        </div>
      </Tooltip>
    );
  };

  const renderShowPreviewSwitch = () => {
    // This is a dev mode only thing so don't worry about translations.
    return (
      <Tooltip content="Toggle preview." side="bottom">
        <div className="flex items-center justify-center text-xs text-card-foreground font-medium gap-x-2">
          Preview
          <Switch
            checked={previewEnabled}
            onCheckedChange={setPreviewEnabled}
          />
        </div>
      </Tooltip>
    );
  };

  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        width: '100%',
        height: '100%',
        borderBottomLeftRadius: '6px',
      }}
      className="bg-background-higher pt-[32px]"
    >
      <Box sx={{ width: '100%', height: '60%' }}>
        <RecorderPreview
          appState={appState}
          previewEnabled={previewEnabled}
          config={config}
          snapEnabled={snapEnabled}
        />
      </Box>
      <Tabs defaultValue="source" className="w-full h-[40%] px-4">
        <TabsList>
          <TabsTrigger value="source">
            {getLocalePhrase(appState.language, Phrase.SourceHeading)}
          </TabsTrigger>
          <TabsTrigger value="video">
            {getLocalePhrase(appState.language, Phrase.VideoHeading)}
          </TabsTrigger>
          <TabsTrigger value="audio">
            {getLocalePhrase(appState.language, Phrase.AudioHeading)}
          </TabsTrigger>
          <TabsTrigger value="overlay">
            {getLocalePhrase(appState.language, Phrase.OverlayHeading)}
          </TabsTrigger>
          <TabsTrigger value="performance">
            {getLocalePhrase(appState.language, Phrase.PerformanceHeading)}
          </TabsTrigger>
          <div className="flex ml-auto items-center justify-center gap-x-4">
            {renderResetGameButton()}
            {config.chatOverlayEnabled && renderResetOverlayButton()}
            {renderToggleSnappingSwitch()}
            {devMode && renderShowPreviewSwitch()}
          </div>
        </TabsList>

        <ScrollArea
          withScrollIndicators={false}
          className="h-[calc(100%-48px)] pb-8"
        >
          <TabsContent value="source">
            <div className="p-4">
              <VideoSourceControls appState={appState} />
            </div>
          </TabsContent>
          <TabsContent value="video">
            <div className="p-4">
              <VideoBaseControls
                recorderStatus={recorderStatus}
                appState={appState}
                setPreviewEnabled={setPreviewEnabled}
                config={config}
                setConfig={setConfig}
              />
            </div>
          </TabsContent>
          <TabsContent value="audio">
            <div className="p-4">
              <AudioSourceControls
                appState={appState}
                setPreviewEnabled={setPreviewEnabled}
              />
            </div>
          </TabsContent>
          <TabsContent value="overlay">
            <div className="p-4">
              <ChatOverlayControls
                appState={appState}
                config={config}
                setConfig={setConfig}
              />
            </div>
          </TabsContent>
          <TabsContent value="performance">
            <div className="p-4">
              <PerformancePanel appState={appState} />
            </div>
          </TabsContent>
        </ScrollArea>
      </Tabs>
    </Box>
  );
};

export default SceneEditor;
