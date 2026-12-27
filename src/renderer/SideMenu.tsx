import {
  Clapperboard,
  ClockArrowDown,
  Cog,
  Dice2,
  Dice3,
  Dice5,
  FileText,
  Goal,
  HardHat,
  CircleFadingPlay,
  MonitorCog,
  Radio,
  CircleStop,
  Sword,
  Swords,
  CirclePlay,
} from 'lucide-react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faDungeon, faDragon } from '@fortawesome/free-solid-svg-icons';
import {
  ActivityStatus,
  CombatLoggingStatus,
  AppState,
  ErrorReport,
  InstantReplayState,
  MicStatus,
  Pages,
  RecStatus,
  SaveStatus,
  SettingsTab,
} from 'main/types';
import {
  Dispatch,
  RefObject,
  SetStateAction,
  useEffect,
  useRef,
  useState,
} from 'react';
import { ConfigurationSchema } from 'config/configSchema';
import {
  getLocaleCategoryLabel,
  getLocalePhrase,
} from 'localisation/translations';
import { VideoCategory } from '../types/VideoCategory';
import { setConfigValue } from './useSettings';
import { getCategoryIndex } from './rendererutils';
import Menu from './components/Menu';
import Separator from './components/Separator/Separator';
import TestButton from './TestButton';
import DiscordButton from './DiscordButton';
import ApplicationStatusCard from './containers/ApplicationStatusCard/ApplicationStatusCard';
import { ScrollArea } from './components/ScrollArea/ScrollArea';
import UpdateNotifier from './containers/UpdateNotifier/UpdateNotifier';
import CloudStatusCard from './containers/ApplicationStatusCard/CloudStatusCard';
import { Phrase } from 'localisation/phrases';
import PatreonButton from './PatreonButton';
import { Button } from './components/Button/Button';
import { Tooltip } from './components/Tooltip/Tooltip';
import DiagnosticsDialog from './DiagnosticsDialog';
import { cn } from './components/utils';

const ipc = window.electron.ipcRenderer;

interface IProps {
  recorderStatus: RecStatus;
  replayBufferSeconds: number;
  videoCounters: Record<VideoCategory, number>;
  appState: AppState;
  setAppState: React.Dispatch<React.SetStateAction<AppState>>;
  persistentProgressRef: RefObject<number>;
  error: string;
  micStatus: MicStatus;
  errorReports: ErrorReport[];
  savingStatus: SaveStatus;
  config: ConfigurationSchema;
  updateAvailable: boolean;
  recorderCategory: VideoCategory | undefined;
  activityStatus: ActivityStatus | null;
  combatLoggingStatus: CombatLoggingStatus;
  setPreviewEnabled: Dispatch<SetStateAction<boolean>>;
  instantReplayState: InstantReplayState;
  setInstantReplayState: Dispatch<SetStateAction<InstantReplayState>>;
}

const SideMenu = (props: IProps) => {
  const {
    recorderStatus,
    replayBufferSeconds,
    recorderCategory,
    videoCounters,
    appState,
    setAppState,
    persistentProgressRef,
    error,
    micStatus,
    errorReports,
    savingStatus,
    config,
    updateAvailable,
    activityStatus,
    combatLoggingStatus,
    setPreviewEnabled,
    instantReplayState,
    setInstantReplayState,
  } = props;

  const [appVersion, setAppVersion] = useState<string>();
  const { category, language } = appState;
  const lastManualStartStopClickRef = useRef(0);
  const lastSaveReplayClickRef = useRef(0);

  // Counts videos saved to each category while the app is open, so its
  // badge can briefly animate and make it clear where the video went.
  const [videoPulses, setVideoPulses] = useState<
    Partial<Record<VideoCategory, number>>
  >({});

  useEffect(() => {
    return ipc.on('videoSaved', (category: unknown) => {
      const cat = category as VideoCategory;

      setVideoPulses((prev) => {
        return { ...prev, [cat]: (prev[cat] ?? 0) + 1 };
      });
    });
  }, []);

  useEffect(() => {
    window.electron.ipcRenderer.on('updateVersionDisplay', (t: unknown) => {
      if (typeof t === 'string') {
        setAppVersion(t.split('v')[1] as string);
      }
    });
  }, []);

  useEffect(() => {
    // If the recording status changes, reset the last manual start/stop click time.
    lastManualStartStopClickRef.current = 0;
  }, [recorderStatus]);

  const renderManualStopStartButton = () => {
    const recordingOrReady =
      recorderStatus !== RecStatus.Recording &&
      recorderStatus !== RecStatus.ReadyToRecord;

    const recordingNonManual =
      recorderCategory && recorderCategory !== VideoCategory.Manual;

    const disabled =
      !config.manualRecord || // Disable the buttons if manual recording is disabled.
      recordingOrReady || // Disable if not recording or ready to record.
      recordingNonManual; // If recording something else don't show the stop button.

    if (disabled) {
      return <></>;
    }

    let icon = <CirclePlay size={20} />;
    let tooltip = getLocalePhrase(language, Phrase.StartManualRecordingTooltip);

    if (recorderStatus === RecStatus.Recording) {
      icon = <CircleStop size={20} />;
      tooltip = getLocalePhrase(language, Phrase.StopManualRecordingTooltip);
    }

    return (
      <Tooltip content={tooltip}>
        <Button
          size="sm"
          variant="ghost"
          className="ml-2 mr-1 p-1 h-6 w-6 hover:bg-secondary"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            // Drops spam clicks, only let one click per second.
            // Gets reset on recorder status change.
            const now = Date.now();
            if (now - lastManualStartStopClickRef.current < 1000) return;
            lastManualStartStopClickRef.current = now;
            ipc.toggleManualRecording();
          }}
        >
          {icon}
        </Button>
      </Tooltip>
    );
  };

  const renderStartFromBufferButton = () => {
    // Only shown while buffering with nothing being recorded, as otherwise
    // the buffer has already been converted to a recording.
    const hidden =
      !config.manualRecord || recorderStatus !== RecStatus.ReadyToRecord;

    if (hidden) {
      return <></>;
    }

    return (
      <Tooltip
        content={getLocalePhrase(language, Phrase.StartFromBufferTooltip)}
      >
        <Button
          size="sm"
          variant="ghost"
          className="mr-1 p-1 h-6 w-6 hover:bg-secondary"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            // Shares the debounce with the start/stop button, so a quick
            // double click can't start from the buffer and then stop.
            const now = Date.now();
            if (now - lastManualStartStopClickRef.current < 1000) return;
            lastManualStartStopClickRef.current = now;
            ipc.startManualFromReplayBuffer();
          }}
        >
          <CircleFadingPlay size={20} />
        </Button>
      </Tooltip>
    );
  };

  // Always MM:SS, e.g. "00:45" or "01:30".
  const formatBufferDuration = (secs: number) => {
    const mins = String(Math.floor(secs / 60)).padStart(2, '0');
    const rem = String(secs % 60).padStart(2, '0');
    return `${mins}:${rem}`;
  };

  const renderSaveBufferButton = () => {
    const recording =
      recorderStatus === RecStatus.Recording ||
      recorderStatus === RecStatus.Overrunning;

    const disabled = recorderStatus !== RecStatus.ReadyToRecord;

    let tooltip: string;

    if (recording) {
      tooltip = getLocalePhrase(language, Phrase.SaveReplayBufferDisabled);
    } else if (disabled) {
      // Not recording, but the buffer isn't running, e.g. WoW is closed.
      tooltip = getLocalePhrase(language, Phrase.SaveReplayBufferInactive);
    } else {
      tooltip = getLocalePhrase(
        language,
        Phrase.SaveReplayBufferTooltip,
      ).replace('{seconds}', String(replayBufferSeconds));
    }

    return (
      <Tooltip content={tooltip}>
        <div className="w-full h-full min-w-0">
          <Button
            type="button"
            variant="ghost"
            disabled={disabled}
            className={cn(
              // Override the Button defaults to match the menu items, and allow
              // the label to wrap as we only have half the row width.
              'justify-center gap-x-2 w-full h-full min-w-0 py-1 whitespace-normal transition-all',
              'text-foreground font-semibold font-sans',
              '[text-shadow:_0px_1px_1px_rgba(0,0,0,66)]',
              !disabled &&
                cn(
                  // Same glow and pulse as the active instant replay tab.
                  'hover:bg-card/60 cursor-pointer',
                  'text-[#bb4420] hover:text-[#bb4420]',
                  'drop-shadow-[0_0_6px_rgba(187,68,32,0.35)]',
                ),
            )}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              // Drops spam clicks, only let one click per second.
              const now = Date.now();
              if (now - lastSaveReplayClickRef.current < 1000) return;
              lastSaveReplayClickRef.current = now;
              ipc.saveReplayBuffer();
            }}
          >
            {/* Duration sits under the icon to leave the width for the label. */}
            <span className="flex flex-col items-center shrink-0">
              <ClockArrowDown size={20} />
              {!disabled && (
                <span className="text-[10px] leading-none opacity-75 font-mono tabular-nums mt-0.5">
                  {formatBufferDuration(replayBufferSeconds)}
                </span>
              )}
            </span>
            <span className="min-w-0 text-left leading-tight break-words">
              {getLocalePhrase(language, Phrase.SaveBufferLabel)}
            </span>
          </Button>
        </div>
      </Tooltip>
    );
  };

  const renderCategoryTab = (
    tabCategory: VideoCategory,
    tabIcon: string | React.ReactNode,
  ) => {
    const numTotalVideos = Object.values(videoCounters).reduce((t, v) => t + v);
    const numCategoryVideos = videoCounters[tabCategory];

    const forceShowManual =
      tabCategory === VideoCategory.Manual && config.manualRecord;

    if (
      config.hideEmptyCategories && // Hide empty categories is enabled.
      numTotalVideos > 0 && // Only hide categories if there are atleast some videos.
      !forceShowManual && // Always show manual if manual recording is enabled, it has buttons on it.
      numCategoryVideos < 1 // If this category has no videos, so hide it.
    ) {
      return <></>;
    }

    return (
      <Menu.Item value={tabCategory} className="py-[4px]">
        <Menu.Item.Icon>
          {typeof tabIcon === 'string' ? (
            <img
              src={tabIcon}
              alt={tabCategory}
              width="25"
              height="25"
              style={{ transform: 'translate(-15px, 0px)' }}
            />
          ) : (
            tabIcon
          )}
        </Menu.Item.Icon>
        {getLocaleCategoryLabel(language, tabCategory)}
        {tabCategory === VideoCategory.Manual && renderManualStopStartButton()}
        {tabCategory === VideoCategory.Manual && renderStartFromBufferButton()}
        <Menu.Item.Badge
          value={numCategoryVideos}
          pulse={videoPulses[tabCategory]}
        />
      </Menu.Item>
    );
  };

  const renderSettingsTab = () => {
    return (
      <Menu.Item value={Pages.Settings} className="py-[4px]">
        <Menu.Item.Icon>
          <Cog />
        </Menu.Item.Icon>
        {getLocalePhrase(language, Phrase.GeneralButtonText)}
      </Menu.Item>
    );
  };

  const renderSceneTab = () => {
    return (
      <Menu.Item value={Pages.SceneEditor} className="py-[4px]">
        <Menu.Item.Icon>
          <MonitorCog />
        </Menu.Item.Icon>
        {getLocalePhrase(language, Phrase.SceneButtonText)}
      </Menu.Item>
    );
  };

  const renderInstantReplayTab = () => {
    const disabled = !(
      instantReplayState.current || appState.page === Pages.InstantReplay
    );

    const spanClassName =
      'inline-flex items-center justify-center w-full min-w-0';
    let radioClassName = '';
    let textClassName =
      'font-semibold min-w-0 text-center leading-tight break-words ';

    if (!disabled) {
      radioClassName = 'text-[#bb4420]';
      textClassName += ' text-[#bb4420]';
      textClassName += ' drop-shadow-[0_0_6px_rgba(187,68,32,0.35)]';
    }

    const tooltip = disabled
      ? getLocalePhrase(language, Phrase.InstantReplayDisabled)
      : getLocalePhrase(language, Phrase.InstantReplayLabel);

    return (
      <Menu.Item
        value={Pages.InstantReplay}
        className="h-full px-2 py-1"
        disabled={disabled}
      >
        <Tooltip content={tooltip}>
          <span className={spanClassName}>
            <Radio className={cn('shrink-0', radioClassName)} />

            <span className={textClassName}>
              {getLocalePhrase(language, Phrase.InstantReplayLabel)}
            </span>
          </span>
        </Tooltip>
      </Menu.Item>
    );
  };

  const handleChangeCategory = (value: VideoCategory) => {
    const index = getCategoryIndex(value);
    setConfigValue('selectedCategory', index);
    persistentProgressRef.current = 0;

    setAppState((prevState) => {
      return {
        ...prevState,
        videoFilterTags: [],
        page: Pages.None,
        category: value,
        selectedVideos: [],
        multiPlayerMode: false,
        playing: false,
      };
    });
  };

  const handleChangePage = (newPage: Pages) => {
    persistentProgressRef.current = 0;

    if (
      newPage === Pages.InstantReplay &&
      appState.page !== Pages.InstantReplay
    ) {
      setInstantReplayState((prev) => {
        return {
          ...prev,
          open: prev.current,
        };
      });
    }

    setAppState((prevState) => {
      return {
        ...prevState,
        page: newPage,
        // Start on the first tab, unless we're already on the page.
        settingsTab:
          prevState.page === newPage
            ? prevState.settingsTab
            : SettingsTab.APPLICATION,
      };
    });
  };

  // Only one status card can be expanded at a time.
  const [openCard, setOpenCard] = useState<'recorder' | 'cloud' | null>(null);

  const mythicPlusIcon = <FontAwesomeIcon icon={faDungeon} size="xl" />;
  const raidsIcon = <FontAwesomeIcon icon={faDragon} size="lg" />;

  return (
    <ScrollArea
      // Radix wraps the content in a table, which grows to fit long text and
      // can't fill the height, so make it a flexbox instead.
      // The scrollbar is inset to line up with the top of the first card.
      className={cn(
        'h-full w-[284px] shrink-0 bg-background',
        '[&>[data-radix-scroll-area-viewport]>div]:!flex [&>[data-radix-scroll-area-viewport]>div]:min-h-full',
        '[&>[data-orientation=vertical]]:mr-0.5 [&>[data-orientation=vertical]]:pb-1 [&>[data-orientation=vertical]]:pt-4',
      )}
      withScrollIndicators={false}
    >
      <div className="flex w-full min-w-0 flex-col px-4 pb-2 pt-4">
        {/* The cards sit slightly closer to the edges than the menu. */}
        <div className="-mx-1">
          <ApplicationStatusCard
            recorderStatus={recorderStatus}
            activityStatus={activityStatus}
            error={error}
            micStatus={micStatus}
            errorReports={errorReports}
            savingStatus={savingStatus}
            config={config}
            appState={appState}
            combatLoggingStatus={combatLoggingStatus}
            open={openCard === 'recorder'}
            setOpen={(open) => setOpenCard(open ? 'recorder' : null)}
          />
          <CloudStatusCard
            appState={appState}
            config={config}
            open={openCard === 'cloud'}
            setOpen={(open) => setOpenCard(open ? 'cloud' : null)}
          />
        </div>

        <>
          <Separator />
          <div className="grid grid-cols-[1fr_auto_1fr] gap-x-1 w-full my-1">
            <Menu
              className="min-w-0"
              initialValue={
                appState.page === Pages.InstantReplay ? appState.page : false
              }
              onChange={handleChangePage}
            >
              {renderInstantReplayTab()}
            </Menu>
            <Separator
              orientation="vertical"
              className="h-auto self-stretch my-1.5"
            />
            {renderSaveBufferButton()}
          </div>
        </>

        <Menu
          initialValue={appState.page === Pages.None ? category : false}
          onChange={handleChangeCategory}
        >
          <Separator className="mb-4" />
          <Menu.Label>
            {getLocalePhrase(language, Phrase.RecordingsHeading)}
          </Menu.Label>
          {renderCategoryTab(VideoCategory.TwoVTwo, <Dice2 />)}
          {renderCategoryTab(VideoCategory.ThreeVThree, <Dice3 />)}
          {renderCategoryTab(VideoCategory.FiveVFive, <Dice5 />)}
          {renderCategoryTab(VideoCategory.Skirmish, <Sword />)}
          {renderCategoryTab(VideoCategory.SoloShuffle, <Swords />)}
          {renderCategoryTab(VideoCategory.MythicPlus, mythicPlusIcon)}
          {renderCategoryTab(VideoCategory.Raids, raidsIcon)}
          {renderCategoryTab(VideoCategory.Battlegrounds, <Goal />)}
          {renderCategoryTab(VideoCategory.Manual, <HardHat />)}
          {renderCategoryTab(VideoCategory.Clips, <Clapperboard />)}
        </Menu>
        <Separator className="my-5" />
        <Menu
          initialValue={
            appState.page === Pages.Settings ||
            appState.page === Pages.SceneEditor
              ? appState.page
              : false
          }
          onChange={handleChangePage}
        >
          <Menu.Label>
            {getLocalePhrase(language, Phrase.SettingsHeading)}
          </Menu.Label>
          {renderSettingsTab()}
          {renderSceneTab()}
        </Menu>
        <div className="mt-auto pt-5">
          <Separator className="mb-4" />
          <div className="flex items-center justify-center gap-x-4">
            <UpdateNotifier
              updateAvailable={updateAvailable}
              appState={appState}
            />
            <DiagnosticsDialog
              appState={appState}
              setPreviewEnabled={setPreviewEnabled}
            >
              <Button variant="ghost" size="icon">
                <FileText size={20} />
              </Button>
            </DiagnosticsDialog>
            <TestButton recorderStatus={recorderStatus} appState={appState} />
            <DiscordButton appState={appState} />
            <PatreonButton appState={appState} />
          </div>
          {!!appVersion && (
            <div className="w-full mt-1 text-foreground font-sans text-[11px] font-bold text-center opacity-75">
              {getLocalePhrase(language, Phrase.Version)} {appVersion}
            </div>
          )}
        </div>
      </div>
    </ScrollArea>
  );
};

export default SideMenu;
