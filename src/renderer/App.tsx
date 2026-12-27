import { MemoryRouter as Router, Routes, Route } from 'react-router-dom';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ErrorReport,
  MicStatus,
  Pages,
  RecStatus,
  SaveStatus,
  SettingsTab,
  AppState,
  RendererVideo,
  CloudStatus,
  DiskStatus,
  StorageFilter,
  ActivityStatus,
  CombatLoggingStatus,
  InstantReplayState,
  InstantReplayData,
} from 'main/types';
import Box from '@mui/material/Box';
import { getLocalePhrase, Language } from 'localisation/translations';
import Layout from './Layout';
import RendererTitleBar from './RendererTitleBar';
import './App.css';
import { setConfigValue, useSettings } from './useSettings';
import {
  getCategoryFromConfig,
  videoMatch,
  videoMatchName,
} from './rendererutils';
import { TooltipProvider } from './components/Tooltip/Tooltip';
import Toaster from './components/Toast/Toaster';
import SideMenu from './SideMenu';
import { useToast } from './components/Toast/useToast';
import { Button } from './components/Button/Button';
import { ErrorBoundary } from 'react-error-boundary';
import { RotateCcw } from 'lucide-react';
import { VideoCategory } from 'types/VideoCategory';
import { Phrase } from 'localisation/phrases';
import _ from 'lodash';
import { errorReportRetentionHours } from 'main/constants';
import { playAudio } from './sounds';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import KillVideoProgress from './KillVideoProgress';
import NewSeasonDialog from './NewSeasonDialog';

const ipc = window.electron.ipcRenderer;
const queryClient = new QueryClient();

const WarcraftRecorder = () => {
  const [config, setConfig] = useSettings();
  const [error, setError] = useState<string>('');
  const [micStatus, setMicStatus] = useState<MicStatus>(MicStatus.NONE);
  const [errorReports, setErrorReports] = useState<ErrorReport[]>([]);
  const updateNotified = useRef(false);
  const { toast } = useToast();
  const [combatLoggingStatus, setCombatLoggingStatus] =
    useState<CombatLoggingStatus>({
      retail: { advanced: true, latestLogAgeMs: -1 },
      classic: { advanced: true, latestLogAgeMs: -1 },
      era: { advanced: true, latestLogAgeMs: -1 },
      retailPtr: { advanced: true, latestLogAgeMs: -1 },
      classicPtr: { advanced: true, latestLogAgeMs: -1 },
      forever: { advanced: true, latestLogAgeMs: -1 },
    });
  const [previewEnabled, setPreviewEnabled] = useState(true);

  const [recorderStatus, setRecorderStatus] = useState<RecStatus>(
    RecStatus.WaitingForWoW,
  );

  const [replayBufferSeconds, setReplayBufferSeconds] = useState(0);
  const [replayBufferSizeMb, setReplayBufferSizeMb] = useState(0);

  const [activityStatus, setActivityStatus] = useState<ActivityStatus | null>(
    null,
  );

  const [savingStatus, setSavingStatus] = useState<SaveStatus>(
    SaveStatus.NotSaving,
  );

  const [updateAvailable, setUpdateAvailable] = useState(false);

  // Opens when a new season has started, until the user acknowledges it.
  const [newSeasonDialog, setNewSeasonDialog] = useState({
    open: false,
    seasonName: '',
    test: false,
  });

  const [appState, setAppState] = useState<AppState>({
    // Navigation.
    page: Pages.None,
    settingsTab: SettingsTab.APPLICATION,
    category: getCategoryFromConfig(config),
    selectedVideos: [],
    multiPlayerMode: false,
    viewpointSelectionOpen: false,

    // Any text applied in the filter bar gets translated into a filter here.
    videoFilterTags: [],

    // Date range filter.
    dateRangeFilter: {
      startDate: null,
      endDate: null,
    },

    // The storage filter.
    storageFilter: StorageFilter.BOTH,

    // We use this to conditionally hide the recording preview.
    videoFullScreen: false,

    // This allows us to retain the playing state of the video when switching viewpoints.
    playing: false,

    // The language the client is in.
    language: config.language as Language,

    // The cloud storage status.
    cloudStatus: {
      enabled: false,
      authenticated: false,
      authorized: false,
      guild: '',
      available: [],
      read: false,
      write: false,
      del: false,
      usage: 0,
      limit: 0,
      migrated: false,
    },

    // The disk storage status.
    diskStatus: { usage: 0, limit: 0 },

    // The chat panel state.
    chatOpen: false,

    // The preferred viewpoint for activities with multiple viewpoints.
    // This is updated when a user switches viewpoint to in the viewpoint
    // selector to remember their preference when changing rows in the table.
    preferredViewpoint: '',
  });

  // The video state contains most of the frontend state.
  const [videoState, setVideoState] = useState<RendererVideo[]>([]);

  // Fragmented MP4 path.
  const [instantReplayState, setInstantReplayState] =
    useState<InstantReplayState>({
      current: null,
      open: null,
    });

  // The counters for display on the side menu. It's convient to keep these
  // seperate to the video state so we can apply filtering without changing the
  // counters.
  const videoCounters = useMemo<Record<VideoCategory, number>>(() => {
    const counts = {
      [VideoCategory.TwoVTwo]: 0,
      [VideoCategory.ThreeVThree]: 0,
      [VideoCategory.FiveVFive]: 0,
      [VideoCategory.Skirmish]: 0,
      [VideoCategory.SoloShuffle]: 0,
      [VideoCategory.MythicPlus]: 0,
      [VideoCategory.Raids]: 0,
      [VideoCategory.Battlegrounds]: 0,
      [VideoCategory.Manual]: 0,
      [VideoCategory.Clips]: 0,
    };

    // Don't count the same video with different storage types twice. Still
    // count different points of view of the same activity multiple times.
    const seen: string[] = [];

    videoState.forEach((rv) => {
      if (seen.includes(rv.videoName)) return;
      counts[rv.category]++;
      seen.push(rv.videoName);
    });

    return counts;
  }, [videoState]);

  // Used to allow for hot switching of video players when moving between POVs.
  const persistentProgressRef = useRef(0);

  // Used to remember the player height when switching categories.
  const playerHeightRef = useRef(500);

  const updateRecStatus = (status: unknown, err: unknown) => {
    setRecorderStatus(status as RecStatus);

    if (status === RecStatus.InvalidConfig || status === RecStatus.FatalError) {
      setError(err as string);
    }
  };

  const updateReplayBufferSeconds = (value: unknown) => {
    setReplayBufferSeconds(typeof value === 'number' ? value : 0);
  };

  const updateReplayBufferSizeMb = (value: unknown) => {
    setReplayBufferSizeMb(typeof value === 'number' ? value : 0);
  };

  const updateActivityStatus = (status: unknown) => {
    setActivityStatus(status as ActivityStatus);
  };

  const updateSaveStatus = (status: unknown) => {
    setSavingStatus(status as SaveStatus);
  };

  const updateMicStatus = (status: unknown) => {
    setMicStatus(status as MicStatus);
  };

  const updateErrorReports = (report: unknown) => {
    setErrorReports((prevArray) => [...prevArray, report as ErrorReport]);
  };

  const updateDiskStatus = (status: unknown) => {
    setAppState((prevState) => {
      return {
        ...prevState,
        diskStatus: status as DiskStatus,
      };
    });
  };

  const updateCloudStatus = (status: unknown) => {
    setAppState((prevState) => {
      return {
        ...prevState,
        cloudStatus: status as CloudStatus,
      };
    });
  };

  const onUpdateAvailable = useCallback(() => {
    setUpdateAvailable(true);

    if (updateNotified.current) {
      // We already told the user. Don't bother them again.
      return;
    }

    const title = getLocalePhrase(
      appState.language,
      Phrase.UpdateAvailableTitle,
    );

    const description = getLocalePhrase(
      appState.language,
      Phrase.UpdateAvailableText,
    );

    const installButtonText = getLocalePhrase(
      appState.language,
      Phrase.UpdateAvailableInstallButtonText,
    );

    const remindButtonText = getLocalePhrase(
      appState.language,
      Phrase.UpdateAvailableRemindButtonText,
    );

    const updateToast = toast({
      title,
      description,
      duration: 60000,
      action: (
        <div className="flex gap-2">
          <Button
            onClick={() => {
              updateToast.dismiss();
              ipc.sendMessage('doAppUpdate', []);
            }}
          >
            {installButtonText}
          </Button>
          <Button variant="secondary" onClick={() => updateToast.dismiss()}>
            {remindButtonText}
          </Button>
        </div>
      ),
    });

    // Don't show this prompt again.
    updateNotified.current = true;
  }, [appState.language, toast]);

  const openNewSeasonDialog = (seasonName: unknown) => {
    setNewSeasonDialog({
      open: true,
      seasonName: seasonName as string,
      test: false,
    });
  };

  const dismissNewSeasonDialog = () => {
    if (!newSeasonDialog.test) {
      // Remember this season so we don't remind the user about it again.
      setConfigValue('latestSeasonName', newSeasonDialog.seasonName);
    }

    setNewSeasonDialog((prev) => ({ ...prev, open: false, test: false }));
  };

  const openNewSeasonSettings = () => {
    dismissNewSeasonDialog();

    setAppState((prevState) => ({
      ...prevState,
      page: Pages.Settings,
      settingsTab: SettingsTab.GAME,
    }));
  };

  const updateCombatLoggingStatus = (status: unknown) => {
    setCombatLoggingStatus(status as CombatLoggingStatus);
  };

  const setCloudVideos = (videos: unknown) => {
    setVideoState((prev) => {
      const disk = prev.filter((video) => !video.cloud);
      return [...disk, ...(videos as RendererVideo[])];
    });

    setAppState((prevState) => {
      return {
        ...prevState,
        // Fixes issue 410 which caused the preview not to re-appear if
        // refreshState triggered when full screen.
        videoFullScreen: false,
      };
    });
  };

  const setDiskVideos = (videos: unknown) => {
    setVideoState((prev) => {
      const cloud = prev.filter((video) => video.cloud);
      return [...cloud, ...(videos as RendererVideo[])];
    });

    setAppState((prevState) => {
      return {
        ...prevState,
        // Fixes issue 410 which caused the preview not to re-appear if
        // refreshState triggered when full screen.
        videoFullScreen: false,
      };
    });
  };

  // Incrementally add a new cloud video to the frontend, or update
  // it if it exists already.
  const displayAddCloudVideo = (video: unknown) => {
    const rv = video as RendererVideo;

    setVideoState((prev) => {
      const match = prev.find((v) => videoMatch(v, rv));

      if (match && _.isEqual(match, rv)) {
        // Video already exact match, no need to re-render.
        return prev;
      }

      return [...prev.filter((v) => !videoMatch(v, rv)), rv];
    });

    setAppState((prevState) => {
      return {
        ...prevState,
        // Fixes issue 410 which caused the preview not to re-appear if
        // refreshState triggered when full screen.
        videoFullScreen: false,
      };
    });
  };

  const displayRemoveCloudVideos = (videoNames: unknown) => {
    const names = videoNames as string[];

    setVideoState((prev) => {
      const updated = prev.filter(
        (video) => !video.cloud || !names.includes(video.videoName),
      );

      return updated;
    });

    setAppState((prevState) => {
      return {
        ...prevState,
        // Fixes issue 410 which caused the preview not to re-appear if
        // refreshState triggered when full screen.
        videoFullScreen: false,
      };
    });
  };

  const displayProtectCloudVideos = (videoNames: unknown) => {
    const names = videoNames as string[];

    setVideoState((prev) =>
      prev.map((rv) => {
        if (!rv.cloud || !names.includes(rv.videoName)) {
          return rv;
        }

        // Pretty sure only one of these matters.
        return { ...rv, protected: true, isProtected: true };
      }),
    );

    setAppState((prevState) => {
      return {
        ...prevState,
        // Fixes issue 410 which caused the preview not to re-appear if
        // refreshState triggered when full screen.
        videoFullScreen: false,
      };
    });
  };

  const displayUnprotectCloudVideos = (videoNames: unknown) => {
    const names = videoNames as string[];

    setVideoState((prev) =>
      prev.map((rv) => {
        if (!rv.cloud || !names.includes(rv.videoName)) {
          return rv;
        }

        // Pretty sure only one of these matters.
        return { ...rv, protected: false, isProtected: false };
      }),
    );

    setAppState((prevState) => {
      return {
        ...prevState,
        // Fixes issue 410 which caused the preview not to re-appear if
        // refreshState triggered when full screen.
        videoFullScreen: false,
      };
    });
  };

  const displayTagCloudVideo = (videoName: unknown, tag: unknown) => {
    const name = videoName as string;

    setVideoState((prev) =>
      prev.map((rv) => {
        if (!rv.cloud || !videoMatchName(rv, name)) {
          return rv;
        }

        return { ...rv, tag: tag as string };
      }),
    );

    setAppState((prevState) => {
      return {
        ...prevState,
        // Fixes issue 410 which caused the preview not to re-appear if
        // refreshState triggered when full screen.
        videoFullScreen: false,
      };
    });
  };

  const updateInstantReplayState = (value: unknown) => {
    setInstantReplayState((prev) => {
      const incoming = value as InstantReplayData | null;

      if (!incoming) {
        return { ...prev, current: null };
      }

      if (prev.open && incoming.path === prev.open.path) {
        return { open: incoming, current: incoming };
      }

      return { ...prev, current: incoming };
    });
  };

  useEffect(() => {
    ipc.on('updateRecStatus', updateRecStatus);
    ipc.on('updateReplayBufferSeconds', updateReplayBufferSeconds);
    ipc.on('updateReplayBufferSizeMb', updateReplayBufferSizeMb);
    ipc.on('updateActivityStatus', updateActivityStatus);
    ipc.on('updateSaveStatus', updateSaveStatus);
    ipc.on('updateMicStatus', updateMicStatus);
    ipc.on('updateErrorReport', updateErrorReports);
    ipc.on('updateDiskStatus', updateDiskStatus);
    ipc.on('updateCloudStatus', updateCloudStatus);
    ipc.on('updateAvailable', onUpdateAvailable);
    ipc.on('newSeasonStarted', openNewSeasonDialog);
    ipc.on('playAudio', playAudio);
    ipc.on('setCloudVideos', setCloudVideos);
    ipc.on('setDiskVideos', setDiskVideos);
    ipc.on('displayAddCloudVideo', displayAddCloudVideo);
    ipc.on('displayRemoveCloudVideos', displayRemoveCloudVideos);
    ipc.on('displayProtectCloudVideos', displayProtectCloudVideos);
    ipc.on('displayUnprotectCloudVideos', displayUnprotectCloudVideos);
    ipc.on('displayTagCloudVideo', displayTagCloudVideo);
    ipc.on('updateCombatLoggingStatus', updateCombatLoggingStatus);
    ipc.on('updateInstantReplayState', updateInstantReplayState);

    return () => {
      ipc.removeAllListeners('updateRecStatus');
      ipc.removeAllListeners('updateReplayBufferSeconds');
      ipc.removeAllListeners('updateReplayBufferSizeMb');
      ipc.removeAllListeners('updateActivityStatus');
      ipc.removeAllListeners('updateSaveStatus');
      ipc.removeAllListeners('updateMicStatus');
      ipc.removeAllListeners('updateErrorReport');
      ipc.removeAllListeners('updateDiskStatus');
      ipc.removeAllListeners('updateCloudStatus');
      ipc.removeAllListeners('updateAvailable');
      ipc.removeAllListeners('newSeasonStarted');
      ipc.removeAllListeners('playAudio');
      ipc.removeAllListeners('setCloudVideos');
      ipc.removeAllListeners('setDiskVideos');
      ipc.removeAllListeners('displayAddCloudVideo');
      ipc.removeAllListeners('displayRemoveCloudVideos');
      ipc.removeAllListeners('displayProtectCloudVideos');
      ipc.removeAllListeners('displayUnprotectCloudVideos');
      ipc.removeAllListeners('displayTagCloudVideo');
      ipc.removeAllListeners('updateCombatLoggingStatus');
      ipc.removeAllListeners('updateInstantReplayState');
    };
  }, [onUpdateAvailable]);

  useEffect(() => {
    // Forget about old errors. Checked regularly rather than with a timeout per
    // error, so that it behaves if the PC sleeps.
    const interval = setInterval(() => {
      const retentionMs = errorReportRetentionHours * 60 * 60 * 1000;
      const cutoff = Date.now() - retentionMs;

      setErrorReports((prev) => {
        const recent = prev.filter(({ date }) => date.getTime() > cutoff);
        return recent.length === prev.length ? prev : recent;
      });
    }, 60 * 1000);

    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    // Purely for testing the new season dialog from the dev console.
    window.openNewSeasonDialog = (seasonName, update) => {
      setUpdateAvailable(update);
      setNewSeasonDialog({ open: true, seasonName, test: true });
    };
  }, []);

  return (
    <ErrorBoundary fallbackRender={renderErrorPage}>
      <Box
        id="main-box"
        sx={{
          display: 'flex',
          flexDirection: 'column',
          height: '100%',
          width: '100%',
        }}
      >
        <Toaster />
        <KillVideoProgress language={appState.language} />
        <NewSeasonDialog
          open={newSeasonDialog.open}
          seasonName={newSeasonDialog.seasonName}
          onDismiss={dismissNewSeasonDialog}
          onGoToSettings={openNewSeasonSettings}
          updateAvailable={updateAvailable}
          language={appState.language}
        />
        <QueryClientProvider client={queryClient}>
          <TooltipProvider>
            <RendererTitleBar />
            <div className="flex flex-row items-center h-full w-full font-sans">
              <SideMenu
                recorderStatus={recorderStatus}
                replayBufferSeconds={replayBufferSeconds}
                replayBufferSizeMb={replayBufferSizeMb}
                videoCounters={videoCounters}
                appState={appState}
                setAppState={setAppState}
                persistentProgressRef={persistentProgressRef}
                error={error}
                micStatus={micStatus}
                errorReports={errorReports}
                savingStatus={savingStatus}
                config={config}
                updateAvailable={updateAvailable}
                recorderCategory={activityStatus?.category}
                activityStatus={activityStatus}
                combatLoggingStatus={combatLoggingStatus}
                setPreviewEnabled={setPreviewEnabled}
                instantReplayState={instantReplayState}
                setInstantReplayState={setInstantReplayState}
              />
              <Layout
                recorderStatus={recorderStatus}
                replayBufferSeconds={replayBufferSeconds}
                replayBufferSizeMb={replayBufferSizeMb}
                videoState={videoState}
                setVideoState={setVideoState}
                appState={appState}
                setAppState={setAppState}
                persistentProgressRef={persistentProgressRef}
                playerHeightRef={playerHeightRef}
                config={config}
                setConfig={setConfig}
                combatLoggingStatus={combatLoggingStatus}
                // Technically the newSeasonDialog can open ontop of another
                // dialog because it's not triggered by user action. So it
                // doesn't touch previewEnabled directly.
                previewEnabled={previewEnabled && !newSeasonDialog.open}
                setPreviewEnabled={setPreviewEnabled}
                instantReplayState={instantReplayState}
                setInstantReplayState={setInstantReplayState}
                activityStatus={activityStatus}
              />
            </div>
          </TooltipProvider>
        </QueryClientProvider>
      </Box>
    </ErrorBoundary>
  );
};

const renderErrorPage = () => {
  return (
    <div className="flex flex-col items-center justify-center h-screen bg-background">
      <h1 className="text-2xl font-bold text-secondary-foreground">
        It&apos;s a wipe, blame the <s>healer</s> programmer.
      </h1>
      <h2 className="text-md font-semibold text-foreground">
        You hit a bug in the code. Please try refreshing.
      </h2>
      <Button className="m-2" onClick={() => window.location.reload()}>
        <RotateCcw />
      </Button>
    </div>
  );
};

export default function App() {
  return (
    <Router>
      <Routes>
        <Route path="/" element={<WarcraftRecorder />} />
      </Routes>
    </Router>
  );
}
