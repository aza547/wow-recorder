import * as React from 'react';
import {
  AppState,
  DialogType,
  RendererClip,
  RendererVideo,
  StorageFilter,
} from 'main/types';
import {
  Dispatch,
  RefObject,
  SetStateAction,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  GripHorizontal,
  LockKeyhole,
  Trash,
  LockOpen,
  CloudUpload,
  CloudDownload,
  ArrowLeftFromLine,
  ArrowRightToLine,
  Users,
  Cloud,
} from 'lucide-react';
import { getLocalePhrase } from 'localisation/translations';
import { VideoCategory } from '../types/VideoCategory';
import SearchBar from './SearchBar';
import VideoMarkerToggles from './VideoMarkerToggles';
import { useSettings } from './useSettings';
import {
  findClipParent,
  getFriendlyCodecName,
  getRosterCoverage,
  getVideoCategoryFilter,
  getVideoParent,
  getVideoStorageFilter,
  povDiskFirstNameSort,
} from './rendererutils';
import Separator from './components/Separator/Separator';
import { Button } from './components/Button/Button';
import VideoSelectionTable from './components/Tables/VideoSelectionTable';
import DeleteDialog from './DeleteDialog';
import MultiPovPlaybackToggles from './MultiPovPlaybackToggles';
import VideoFilter from './VideoFilter';
import { Resizable, ResizeCallback } from 're-resizable';
import { Direction } from 're-resizable/lib/resizer';
import VideoPlayer, { VideoPlayerRef } from './VideoPlayer';
import Label from './components/Label/Label';
import ViewpointSelection from './components/Viewpoints/ViewpointSelection';
import useVideoSelectionTable from './components/Tables/useVideoSelectionTable';
import { Tooltip } from './components/Tooltip/Tooltip';
import DateRangePicker from './DateRangePicker';
import StorageFilterToggle from './StorageFilterToggle';
import VideoCorrelator from './VideoCorrelator';
import { Phrase } from 'localisation/phrases';
import BulkTransferDialog from './BulkTransferDialog';
import VideoChat from './VideoChat';
import ConfirmChatNamePrompt from './ConfirmChatNamePrompt';
import { findVideoChatViewpoint } from './videoChatLinks';
import LockDialog from './LockDialog';
import TagDialog from './TagDialog';
import KillVideoDialog from './components/KillVideo/KillVideoDialog';
import useVideoActions from './useVideoActions';
import CircularProgress from '@mui/material/CircularProgress';

interface IProps {
  category: VideoCategory;
  videoState: RendererVideo[];
  setVideoState: Dispatch<SetStateAction<RendererVideo[]>>;
  appState: AppState;
  setAppState: Dispatch<SetStateAction<AppState>>;
  persistentProgressRef: RefObject<number>;
  playerHeightRef: RefObject<number>;
}

/**
 * A page representing a video category.
 */
const CategoryPage = (props: IProps) => {
  const {
    category,
    videoState,
    setVideoState,
    appState,
    setAppState,
    persistentProgressRef,
    playerHeightRef,
  } = props;

  const {
    selectedVideos,
    videoFilterTags,
    language,
    dateRangeFilter,
    cloudStatus,
    storageFilter,
    chatOpen,
  } = appState;

  const { write, del } = cloudStatus;
  const { run, isPending } = useVideoActions(setVideoState, language);
  const [config, setConfig] = useSettings();
  const [dialog, setDialog] = useState<DialogType>(DialogType.NONE);

  const setLockDialog = (open: boolean) =>
    setDialog(open ? DialogType.LOCK : DialogType.NONE);

  const setTagDialog = (open: boolean) =>
    setDialog(open ? DialogType.TAG : DialogType.NONE);

  const setDeleteDialog = (open: boolean) =>
    setDialog(open ? DialogType.DELETE : DialogType.NONE);

  const setKillVideoDialog = (open: boolean) =>
    setDialog(open ? DialogType.KILL : DialogType.NONE);

  const [lockDialogVideoTargetId, setLockDialogVideoTargetId] = useState<
    string | null
  >(null);

  const [tagDialogVideoTargetId, setTagDialogVideoTargetId] = useState<
    string | null
  >(null);

  const [killDialogVideoTargetId, setKillDialogVideoTargetId] = useState<
    string | null
  >(null);

  // The category state, recalculated only when required.
  const categoryState = useMemo<RendererVideo[]>(() => {
    const categoryFilter = getVideoCategoryFilter(category);
    return videoState.filter(categoryFilter);
  }, [videoState, category]);

  // Filter by storage type before we apply grouping.
  const correlatedState = useMemo(() => {
    const storageFilterFn = getVideoStorageFilter(storageFilter);
    const storageFilteredState = categoryState.filter(storageFilterFn);
    return VideoCorrelator.correlate(storageFilteredState);
  }, [categoryState, storageFilter]);

  // Now apply filtering based on search tags and date range. Build a lookup
  // map here for efficient finding of the parent row of a video, which is a
  // generally useful thing to have for downstream components.
  const { filteredState, parentLookupMap } = useMemo(() => {
    const queryFilter = (rv: RendererVideo) =>
      new VideoFilter(rv, videoFilterTags, dateRangeFilter, language).filter();

    const filteredState = correlatedState.filter(queryFilter);
    const parentLookupMap = new Map<string, RendererVideo>();

    for (let i = 0; i < filteredState.length; i++) {
      const parent = filteredState[i];
      parentLookupMap.set(parent.uniqueId, parent);

      for (let j = 0; j < parent.multiPov.length; j++) {
        const child = parent.multiPov[j];
        parentLookupMap.set(child.uniqueId, parent);
      }
    }

    return { filteredState, parentLookupMap };
  }, [correlatedState, dateRangeFilter, videoFilterTags, language]);

  // Tanstack table relies on stable references, so while we have the React
  // compiler enabled we still need useCallback here or weird stuff will happen.
  const getClipParent = useCallback(
    (clip: RendererClip) => {
      return findClipParent(clip, videoState);
    },
    [videoState],
  );

  const goToClipParent = useCallback(
    (clip: RendererClip) => {
      const parent = getClipParent(clip);

      if (parent) {
        persistentProgressRef.current =
          clip.parentVideoOffset && clip.parentVideoOffset > 0
            ? clip.parentVideoOffset
            : 0;

        setAppState((prevState) => ({
          ...prevState,
          category: parent.category,
          selectedVideos: [parent],
          multiPlayerMode: false,
          playing: false,
          videoFilterTags: [],
          storageFilter: StorageFilter.BOTH,
          dateRangeFilter: {
            startDate: null,
            endDate: null,
          },
        }));
      }
    },
    [getClipParent, persistentProgressRef, setAppState],
  );

  const table = useVideoSelectionTable(
    filteredState,
    parentLookupMap,
    appState,
    setAppState,
    setVideoState,
    getClipParent,
    goToClipParent,
    setDialog,
    setLockDialogVideoTargetId,
    setTagDialogVideoTargetId,
    setKillDialogVideoTargetId,
  );

  const haveVideos = categoryState.length > 0;
  const isClips = category === VideoCategory.Clips;

  // Handle to reset the video player height.
  const resizableRef = useRef<Resizable>(null);
  const videoPlayerRef = useRef<VideoPlayerRef>(null);

  useEffect(() => {
    const handleWindowResize = () => {
      if (!resizableRef.current) {
        // Could on only happen if we're resizing in the
        // middle of the initial mount.
        return;
      }

      // 96px = 32 (top bar) + 40 (video controls) + 24 (grip)
      if (playerHeightRef.current + 96 > window.innerHeight) {
        // The video is bigger than the window. Reset it
        // to the original size. Could probably check that
        // 500 is smaller than the window but who resizes
        // their window to be smaller than 500px?
        resizableRef.current.updateSize({ height: 500 });
        playerHeightRef.current = 500;
      }
    };

    window.addEventListener('resize', handleWindowResize);

    return () => {
      window.removeEventListener('resize', handleWindowResize);
    };
  }, [playerHeightRef]);

  const renderChat = (
    video: RendererVideo | undefined,
    availablePovs: RendererVideo[],
  ) => {
    if (!video) {
      return (
        <div className="flex-1 flex flex-col items-center justify-center text-foreground text-sm font-bold">
          <Cloud size={35} className="mb-2" />
          {getLocalePhrase(language, Phrase.ChatUploadToCloudText)}
        </div>
      );
    }

    if (config.cloudAccountName !== config.chatUserNameAgreed) {
      return (
        <ConfirmChatNamePrompt
          cloudAccountName={config.cloudAccountName}
          setConfig={setConfig}
          language={language}
        />
      );
    }

    const currentPov =
      selectedVideos.length === 1
        ? selectedVideos[0]
        : selectedVideos.length === 0
          ? availablePovs[0]
          : undefined;

    const switchToViewpoint = (target: RendererVideo, timestamp?: number) => {
      const currentActivity = selectedVideos[0] || availablePovs[0];
      const sameActivity = currentActivity?.uniqueHash === target.uniqueHash;

      if (!sameActivity || timestamp !== undefined) {
        persistentProgressRef.current = timestamp ?? 0;
      }

      setAppState((prevState) => ({
        ...prevState,
        selectedVideos: [target],
        multiPlayerMode: false,
        playing:
          sameActivity && !prevState.multiPlayerMode
            ? prevState.playing
            : false,
        preferredViewpoint:
          target.player?._name || prevState.preferredViewpoint,
      }));
    };

    const isViewpointSelected = (target: RendererVideo) => {
      return (
        currentPov?.videoName === target.videoName &&
        currentPov.cloud === target.cloud
      );
    };

    const handleTimestampClick = (seconds: number, viewpoint?: string) => {
      if (!viewpoint) {
        videoPlayerRef.current?.seekAllPlayersTo(seconds);
        return;
      }

      const target = findVideoChatViewpoint(availablePovs, viewpoint);

      if (!target) {
        return;
      }

      if (isViewpointSelected(target)) {
        videoPlayerRef.current?.seekAllPlayersTo(seconds);
        return;
      }

      // Switching videos remounts VideoPlayer; persistentProgressRef carries the
      // clicked timestamp into the new POV's initial seek.
      switchToViewpoint(target, seconds);
    };

    const handleViewpointClick = (viewpoint: string) => {
      const target = findVideoChatViewpoint(availablePovs, viewpoint);

      if (!target || isViewpointSelected(target)) {
        return;
      }

      // For @Player without a timestamp, keep the current playback position
      // carried in persistentProgressRef and only change the selected POV.
      switchToViewpoint(target);
    };

    return (
      <VideoChat
        key={video.videoName}
        video={video}
        availablePovs={availablePovs}
        currentPov={currentPov}
        language={language}
        deletePermissions={del}
        onTimestampClick={handleTimestampClick}
        onViewpointClick={handleViewpointClick}
      />
    );
  };

  /**
   * Handle a resize event.
   */
  const onResize: ResizeCallback = (
    event: MouseEvent | TouchEvent,
    direction: Direction,
    element: HTMLElement,
  ) => {
    const height = element.clientHeight;
    playerHeightRef.current = height;
  };

  // Only the first row in the selection is relevant for the drawer display.
  const getActiveParentVideo = (): RendererVideo | undefined =>
    table.getSelectedRowModel().rows[0]?.original ?? filteredState[0];

  const renderDrawerOpen = (
    appVersion: string | undefined,
    encoder: string | undefined,
  ) => {
    const activeParentVideo = getActiveParentVideo();

    const activePovs = activeParentVideo
      ? [activeParentVideo, ...activeParentVideo.multiPov].sort(
          povDiskFirstNameSort,
        )
      : [];

    // Only try to find a chat video if we have a video with cloud storage,
    // a start time and a hash, else we cannot find the chat correlator.
    const chatVideo = activePovs.find(
      (rv) => rv.cloud && rv.uniqueHash && rv.start,
    );
    const renderTextDescr = () => {
      return (
        <div className="flex items-center justify-start w-full h-[40px] pt-2 mx-2 text-sm font-bold text-foreground">
          {appVersion && (
            <>
              {getLocalePhrase(language, Phrase.RecordedAt)} v{appVersion}.{' '}
            </>
          )}
          {encoder && (
            <>
              {getLocalePhrase(language, Phrase.EncodedWith)}{' '}
              {getFriendlyCodecName(encoder)}.
            </>
          )}
        </div>
      );
    };

    return (
      <div className="max-w-[500px] min-w-[500px] h-full bg-background-higher flex flex-col mx-2 gap-y-2">
        <div className="flex items-start">
          <Button
            onClick={() =>
              setAppState((prev) => ({ ...prev, chatOpen: false }))
            }
            variant="ghost"
            className="mt-2"
            size="xs"
          >
            <ArrowRightToLine size={18} />
          </Button>
          {renderTextDescr()}
        </div>
        <div className="flex items-center justify-center w-full">
          {activeParentVideo && (
            <ViewpointSelection
              video={activeParentVideo}
              appState={appState}
              setAppState={setAppState}
              persistentProgressRef={persistentProgressRef}
            />
          )}
        </div>
        {renderChat(chatVideo, activePovs)}
      </div>
    );
  };

  const renderDrawerClosed = () => {
    const video = getActiveParentVideo();
    const roster = video ? getRosterCoverage(video) : null;

    return (
      <div className="h-full relative">
        <Button
          onClick={() => setAppState((prev) => ({ ...prev, chatOpen: true }))}
          variant="ghost"
          className="absolute top-0 right-0 m-2 h-auto flex-col gap-y-2"
          size="xs"
        >
          <ArrowLeftFromLine size={18} />
          <span className="flex flex-col items-center gap-y-0.5 font-semibold tabular-nums">
            <Users size={18} />
            {roster && roster.total > 0 && `${roster.covered}/${roster.total}`}
          </span>
        </Button>
      </div>
    );
  };

  /**
   * Render the video player. Safe to assume we have videos at this point
   * as we don't call this if haveVideos isn't true.
   *
   * If there is no selected videos (because we've just launched, or just
   * changed category) then just play the first video in the table.
   */
  const getVideoPlayer = () => {
    const toShow = filteredState[0] ? filteredState[0] : categoryState[0];
    const povs = [toShow, ...toShow.multiPov].sort(povDiskFirstNameSort);

    const videosToPlay =
      selectedVideos.length > 0 ? selectedVideos : povs.slice(0, 1);

    const selectedVideoAppVersion =
      videosToPlay.length > 1 ? undefined : videosToPlay[0].appVersion;

    const selectedVideoEncoder =
      videosToPlay.length > 1 ? undefined : videosToPlay[0].encoder;

    return (
      <Resizable
        ref={resizableRef}
        defaultSize={{
          height: `${playerHeightRef.current}px`,
          width: '100%',
        }}
        enable={{
          top: false,
          right: false,
          bottom: true,
          left: false,
          topRight: false,
          bottomRight: false,
          bottomLeft: false,
          topLeft: false,
        }}
        bounds="parent"
        onResize={onResize}
        minHeight={chatOpen ? 500 : undefined}
        handleStyles={{
          bottom: {
            width: '50%',
            left: '25%',
            height: '10px',
            bottom: '-10px',
            position: 'absolute',
            display: 'flex',
            justifyContent: 'center',
          },
        }}
        handleComponent={{
          bottom: <GripHorizontal />,
        }}
      >
        <div className="flex h-full w-full">
          <VideoPlayer
            ref={videoPlayerRef}
            instantReplay={null}
            key={videosToPlay.map((rv) => rv.videoName + rv.cloud).join(', ')}
            videos={videosToPlay}
            filteredState={filteredState}
            persistentProgressRef={persistentProgressRef}
            config={config}
            appState={appState}
            setAppState={setAppState}
          />

          {chatOpen &&
            renderDrawerOpen(selectedVideoAppVersion, selectedVideoEncoder)}
          {!chatOpen && renderDrawerClosed()}
        </div>
      </Resizable>
    );
  };

  const getAllSelectedViewpoints = () => {
    const { rows } = table.getSelectedRowModel();

    if (rows.length > 0) {
      const parents = rows.map((r) => r.original);
      const children = parents.flatMap((v) => v.multiPov);
      return parents.concat(children);
    }

    const first = filteredState[0] ? filteredState[0] : categoryState[0];
    return [first, ...first.multiPov];
  };

  const getVideoSelection = () => {
    const selectedRows = table.getSelectedRowModel().rows;
    const selectedViewpoints = getAllSelectedViewpoints();

    // We don't want multi player mode to be accessible if there isn't
    // multiple viewpoints, so check for that. Important to filter by
    // unique name here so we don't allow multi player mode for two
    // identical videos with different storage (i.e. disk/cloud).
    //
    // Handle the case where no row is selected yet but we do have atleast
    // an entry in the video selection table so default to the first to
    // decide if we can do multi player mode or not.
    //
    // The dedup function here removes videos with matching names, but
    // possibly alternative storage. We don't want to load a disk and cloud
    // pov of the same video.
    const dedup = (rv: RendererVideo, idx: number, arr: RendererVideo[]) =>
      arr.findIndex((i) => i.videoName === rv.videoName) === idx;

    const selectedRow = selectedRows[0];

    const multiPlayerOpts = (
      selectedRow
        ? [selectedRow.original, ...selectedRow.original.multiPov]
        : filteredState[0]
          ? [filteredState[0], ...filteredState[0].multiPov]
          : [categoryState[0], ...categoryState[0].multiPov]
    )
      .sort(povDiskFirstNameSort)
      .filter(dedup);

    const names = multiPlayerOpts.map((rv) => rv.videoName);
    const unique = [...new Set(names)];
    const allowMultiPlayer = unique.length > 1;

    const renderBulkLockButton = () => {
      const toLock = selectedViewpoints;

      // If any videos in our selection are not protected, then the button's
      // action is to lock.
      const lock = !toLock.every((v) => v.isProtected);

      // Disable the lock button if there are no selected viewpoints, if we
      // don't have write permissions, or if the action is to unlock and we
      // don't have delete permissions.
      const noPermission =
        (!write && toLock.some((v) => v.cloud)) || // Some in the selection are cloud videos and no write permission.
        (!del && !lock && toLock.some((v) => v.cloud)); // Some in the selection are locked cloud videos no delete permission.

      const pending = isPending(toLock);
      const disabled = noPermission || toLock.length < 1 || pending;
      let icon = lock ? <LockKeyhole size={18} /> : <LockOpen size={18} />;

      // Other actions disable the button, but only locking should show progress.
      if (isPending(toLock, 'protect')) {
        icon = <CircularProgress color="inherit" size={18} />;
      }

      let tooltip = '';

      if (noPermission) {
        tooltip = getLocalePhrase(language, Phrase.GuildNoPermission);
      } else if (lock) {
        tooltip = getLocalePhrase(language, Phrase.StarSelected);
      } else {
        tooltip = getLocalePhrase(language, Phrase.UnstarSelected);
      }

      return (
        <Tooltip content={tooltip}>
          <div>
            <Button
              variant="secondary"
              size="sm"
              disabled={disabled}
              onClick={() => run({ type: 'protect', value: lock }, toLock)}
              className="border border-background"
            >
              {icon}
            </Button>
          </div>
        </Tooltip>
      );
    };

    const renderBulkDeleteButton = () => {
      const toDelete = selectedViewpoints;
      const noPermission = !del && toDelete.some((v) => v.cloud);
      const disabled = toDelete.length < 1 || noPermission;

      const tooltip = noPermission
        ? getLocalePhrase(language, Phrase.GuildNoPermission)
        : getLocalePhrase(language, Phrase.BulkDeleteButtonTooltip);

      // Only want to pass the parent IDs into the delete dialog.
      const ids = [
        ...new Set(
          toDelete
            .map((rv) => rv.uniqueId)
            .map((id) => getVideoParent(id, parentLookupMap))
            .filter((rv): rv is RendererVideo => Boolean(rv))
            .map((rv) => rv.uniqueId),
        ),
      ];

      return (
        <DeleteDialog
          tooltip={tooltip}
          open={dialog === DialogType.DELETE}
          onOpenChange={setDeleteDialog}
          targetVideoIds={ids}
          parentLookupMap={parentLookupMap}
          setVideoState={setVideoState}
          language={language}
          appState={appState}
        >
          <Button
            variant="secondary"
            size="sm"
            disabled={disabled}
            className="border border-background"
          >
            <Trash size={18} />
          </Button>
        </DeleteDialog>
      );
    };

    const renderBulkTransferButton = (upload: boolean) => {
      const toTransfer = selectedViewpoints
        .filter((rv) => rv.cloud === !upload)
        .filter(
          (rv) =>
            selectedViewpoints.filter((v) => v.videoName === rv.videoName)
              .length < 2, // If we have 2 or more viewpoints with the same name then one must be disk and one cloud.
        );

      const noPermission = upload && !write;

      const disabled =
        storageFilter !== StorageFilter.BOTH ||
        toTransfer.length < 1 ||
        noPermission ||
        !cloudStatus.authorized;

      let tooltip = upload
        ? getLocalePhrase(language, Phrase.BulkUploadButtonTooltip)
        : getLocalePhrase(language, Phrase.BulkDownloadButtonTooltip);

      if (storageFilter !== StorageFilter.BOTH) {
        tooltip = getLocalePhrase(language, Phrase.DisabledDueToFilter);
      } else if (noPermission) {
        tooltip = getLocalePhrase(language, Phrase.GuildNoPermission);
      }

      const icon = upload ? (
        <CloudUpload size={18} />
      ) : (
        <CloudDownload size={18} />
      );

      return (
        <BulkTransferDialog
          tooltip={tooltip}
          // Forces a remount on selection change. The prefix keeps the upload and
          // download buttons distinct, as they are siblings and both can be empty.
          key={`${upload ? 'upload' : 'download'}:${toTransfer.map((v) => v.videoName).join(',')}`}
          inScope={toTransfer}
          appState={appState}
          upload={upload}
        >
          <Button
            variant="secondary"
            size="sm"
            disabled={disabled}
            className="border border-background"
          >
            {icon}
          </Button>
        </BulkTransferDialog>
      );
    };

    const renderSelectionLabel = () => {
      const { language } = appState;
      let text = getLocalePhrase(language, Phrase.Selection);

      if (selectedRows.length > 1) {
        text += ` (${selectedRows.length})`;
      }

      if (!config.cloudStorage || (write && del)) {
        // Cloud storage if off, or we have full permission. No need
        // to render the disk only switch.
        return <Label>{text}</Label>;
      }

      return <Label>{text}</Label>;
    };

    return (
      <>
        <div className="w-full flex justify-evenly items-center gap-x-2 px-4 py-2">
          <MultiPovPlaybackToggles
            appState={appState}
            setAppState={setAppState}
            allowMultiPlayer={allowMultiPlayer}
            opts={multiPlayerOpts}
          />
          {!isClips && (
            <VideoMarkerToggles
              category={category}
              config={config}
              setConfig={setConfig}
              appState={appState}
            />
          )}

          <div className="flex flex-grow gap-x-2">
            <div className="flex-grow">
              <SearchBar
                key={category}
                appState={appState}
                setAppState={setAppState}
                filteredState={filteredState}
              />
            </div>
            <div>
              <Label>{getLocalePhrase(language, Phrase.DateFilter)}</Label>
              <DateRangePicker appState={appState} setAppState={setAppState} />
            </div>
            <div>
              <Label>
                {getLocalePhrase(language, Phrase.StorageFilterLabel)}
              </Label>
              <StorageFilterToggle
                categoryState={categoryState}
                appState={appState}
                setAppState={setAppState}
              />
            </div>
          </div>

          <div>
            {renderSelectionLabel()}
            <div className="flex gap-x-1 mr-2 py-[1px]">
              {config.cloudUpload && renderBulkTransferButton(true)}
              {config.cloudStorage && renderBulkTransferButton(false)}
              {renderBulkLockButton()}
              {renderBulkDeleteButton()}
            </div>
          </div>
        </div>
        <div className="w-full h-full overflow-hidden">
          <LockDialog
            open={dialog === DialogType.LOCK}
            onOpenChange={setLockDialog}
            targetVideoId={lockDialogVideoTargetId}
            parentLookupMap={parentLookupMap}
            setVideoState={setVideoState}
            language={language}
            cloudStatus={cloudStatus}
          />
          <TagDialog
            open={dialog === DialogType.TAG}
            onOpenChange={setTagDialog}
            targetVideoId={tagDialogVideoTargetId}
            parentLookupMap={parentLookupMap}
            setVideoState={setVideoState}
            language={language}
            cloudStatus={cloudStatus}
          />
          <KillVideoDialog
            open={dialog === DialogType.KILL}
            onOpenChange={setKillVideoDialog}
            targetVideoId={killDialogVideoTargetId}
            parentLookupMap={parentLookupMap}
            language={language}
          />
          <VideoSelectionTable
            table={table}
            appState={appState}
            setAppState={setAppState}
            persistentProgressRef={persistentProgressRef}
            dialogOpen={dialog !== DialogType.NONE}
          />
        </div>
      </>
    );
  };

  const openSetupInstructions = () => {
    window.electron.ipcRenderer.sendMessage('openURL', [
      'https://www.warcraftrecorder.com/setup',
    ]);
  };

  const renderFirstTimeUserPrompt = () => {
    return (
      <div className="flex items-center justify-center flex-col w-1/2 h-1/2 text-center font-sans text-foreground gap-y-6">
        <h1 className="text-xl font-bold">
          {getLocalePhrase(language, Phrase.NoVideosSaved)}
        </h1>
        <Separator className="my-2" />
        <h2 className="text-foreground font-sans text-lg">
          {getLocalePhrase(language, Phrase.FirstTimeHere)}
        </h2>
        <Button onClick={openSetupInstructions}>
          {getLocalePhrase(language, Phrase.SetupInstructions)}
        </Button>
      </div>
    );
  };

  const renderFirstTimeClipPrompt = () => {
    return (
      <div className="flex items-center justify-center flex-col w-1/2 h-1/2 text-center font-sans text-foreground gap-y-6">
        <h1 className="text-xl font-bold">
          {getLocalePhrase(language, Phrase.NoClipsSaved)}
        </h1>
        <Separator className="my-2" />
        <h2 className="text-foreground font-sans text-lg">
          {getLocalePhrase(language, Phrase.ClipsDisplayedHere)}
        </h2>
      </div>
    );
  };

  const renderVideoPage = () => {
    return (
      <div className="flex flex-col h-full w-full bg-background-higher pt-[32px]">
        {getVideoPlayer()}
        {getVideoSelection()}
      </div>
    );
  };

  if (haveVideos) {
    return renderVideoPage();
  }

  return (
    <div className="flex flex-col items-center justify-center h-full w-full bg-background-higher pt-[32px]">
      {isClips && renderFirstTimeClipPrompt()}
      {!isClips && renderFirstTimeUserPrompt()}
    </div>
  );
};

export default CategoryPage;
