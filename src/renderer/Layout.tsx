import * as React from 'react';
import {
  CombatLoggingStatus,
  Pages,
  RecStatus,
  AppState,
  RendererVideo,
  InstantReplayState,
  ActivityStatus,
} from 'main/types';
import { Dispatch, RefObject, SetStateAction } from 'react';
import SceneEditor from './SceneEditor';
import SettingsPage from './SettingsPage';
import CategoryPage from './CategoryPage';
import InstantReplay from './InstantReplay';

interface IProps {
  recorderStatus: RecStatus;
  replayBufferSeconds: number;
  replayBufferSizeMb: number;
  videoState: RendererVideo[];
  setVideoState: Dispatch<SetStateAction<RendererVideo[]>>;
  appState: AppState;
  setAppState: Dispatch<SetStateAction<AppState>>;
  persistentProgressRef: RefObject<number>;
  playerHeightRef: RefObject<number>;
  combatLoggingStatus: CombatLoggingStatus;
  previewEnabled: boolean;
  setPreviewEnabled: Dispatch<SetStateAction<boolean>>;
  instantReplayState: InstantReplayState;
  setInstantReplayState: Dispatch<SetStateAction<InstantReplayState>>;
  activityStatus: ActivityStatus | null;
}

/**
 * The main window, minus the top and bottom bars.
 */
const Layout = (props: IProps) => {
  const {
    recorderStatus,
    replayBufferSeconds,
    replayBufferSizeMb,
    videoState,
    setVideoState,
    appState,
    setAppState,
    persistentProgressRef,
    playerHeightRef,
    combatLoggingStatus,
    previewEnabled,
    setPreviewEnabled,
    instantReplayState,
    setInstantReplayState,
    activityStatus,
  } = props;
  const { page, category } = appState;

  const renderCategoryPage = () => {
    return (
      <CategoryPage
        key={category}
        category={category}
        videoState={videoState}
        setVideoState={setVideoState}
        appState={appState}
        setAppState={setAppState}
        persistentProgressRef={persistentProgressRef}
        playerHeightRef={playerHeightRef}
      />
    );
  };

  const renderSettingsPage = () => {
    return (
      <SettingsPage
        recorderStatus={recorderStatus}
        replayBufferSeconds={replayBufferSeconds}
        replayBufferSizeMb={replayBufferSizeMb}
        appState={appState}
        setAppState={setAppState}
        combatLoggingStatus={combatLoggingStatus}
        videoState={videoState}
        activityStatus={activityStatus}
      />
    );
  };

  const renderSceneEditor = () => {
    return (
      <SceneEditor
        recorderStatus={recorderStatus}
        appState={appState}
        previewEnabled={previewEnabled}
        setPreviewEnabled={setPreviewEnabled}
      />
    );
  };

  const renderInstantReplay = () => {
    return (
      <InstantReplay
        instantReplayState={instantReplayState}
        setInstantReplayState={setInstantReplayState}
        appState={appState}
        setAppState={setAppState}
        persistentProgressRef={persistentProgressRef}
      />
    );
  };

  return (
    <>
      {page === Pages.Settings && renderSettingsPage()}
      {page === Pages.SceneEditor && renderSceneEditor()}
      {page === Pages.InstantReplay && renderInstantReplay()}
      {page === Pages.None && renderCategoryPage()}
    </>
  );
};

export default Layout;
