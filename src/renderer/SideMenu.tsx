import {
  Clapperboard,
  Cog,
  Dice2,
  Dice3,
  Dice5,
  FileText,
  FlaskConical,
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
import DiscordButton from './DiscordButton';
import ApplicationStatusCard from './containers/ApplicationStatusCard/ApplicationStatusCard';
import { ScrollArea } from './components/ScrollArea/ScrollArea';
import UpdateNotifier from './containers/UpdateNotifier/UpdateNotifier';
import CloudStatusCard from './containers/ApplicationStatusCard/CloudStatusCard';
import { Phrase } from 'localisation/phrases';
import PatreonButton from './PatreonButton';
import { Badge } from './components/Badge/Badge';
import { Button } from './components/Button/Button';
import { Tooltip } from './components/Tooltip/Tooltip';
import DiagnosticsDialog from './DiagnosticsDialog';
import TestDialog from './TestDialog';
import { cn } from './components/utils';

const ipc = window.electron.ipcRenderer;

interface IProps {
  recorderStatus: RecStatus;
  replayBufferSeconds: number;
  replayBufferSizeMb: number;
  videoCounters: Record<VideoCategory, number>;
  appState: AppState;
  setAppState: React.Dispatch<React.SetStateAction<AppState>>;
  persistentProgressRef: RefObject<number>;
  error: string;
  micStatus: MicStatus;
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
    replayBufferSizeMb,
    recorderCategory,
    videoCounters,
    appState,
    setAppState,
    persistentProgressRef,
    error,
    micStatus,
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
    const online = Boolean(instantReplayState.current);
    const disabled = !online && appState.page !== Pages.InstantReplay;

    return (
      <Menu.Item
        value={Pages.InstantReplay}
        className="py-[4px]"
        disabled={disabled}
      >
        <Menu.Item.Icon>
          <Radio />
        </Menu.Item.Icon>
        {/* Don't wrap, so the menu doesn't move when the badge changes. */}
        <span className="min-w-0 truncate">
          {getLocalePhrase(language, Phrase.InstantReplayLabel)}
        </span>
        {online ? (
          <Badge variant="default" className="ml-auto shrink-0 px-2">
            {getLocalePhrase(language, Phrase.InstantReplayOnline)}
          </Badge>
        ) : (
          <Tooltip
            content={getLocalePhrase(language, Phrase.InstantReplayDisabled)}
          >
            <span className="ml-auto inline-flex shrink-0">
              <Badge variant="secondary" className="px-2">
                {getLocalePhrase(language, Phrase.InstantReplayOffline)}
              </Badge>
            </span>
          </Tooltip>
        )}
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
            savingStatus={savingStatus}
            config={config}
            appState={appState}
            combatLoggingStatus={combatLoggingStatus}
            replayBufferSeconds={replayBufferSeconds}
            replayBufferSizeMb={replayBufferSizeMb}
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

        {/* The menu can be scrolled underneath the title bar, and its drag
            region would otherwise swallow the clicks. */}
        <div className="flex flex-1 flex-col [-webkit-app-region:no-drag]">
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
            {/* A page rather than a category, so needs its own menu. */}
            <Menu
              initialValue={
                appState.page === Pages.InstantReplay ? appState.page : false
              }
              onChange={handleChangePage}
            >
              {renderInstantReplayTab()}
            </Menu>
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
              <TestDialog
                recorderStatus={recorderStatus}
                config={config}
                appState={appState}
                setPreviewEnabled={setPreviewEnabled}
              >
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={getLocalePhrase(language, Phrase.TestDialogTitle)}
                >
                  <FlaskConical size={20} />
                </Button>
              </TestDialog>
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
      </div>
    </ScrollArea>
  );
};

export default SideMenu;
