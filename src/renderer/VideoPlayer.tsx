import {
  AppState,
  DeathMarkers,
  InstantReplayData,
  RendererVideo,
  SliderMark,
  StorageFilter,
  VideoMarker,
  VideoPlayerSettings,
} from 'main/types';
import {
  forwardRef,
  RefObject,
  useCallback,
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { Backdrop, Box, CircularProgress, Slider } from '@mui/material';
import MovieIcon from '@mui/icons-material/Movie';
import ClearIcon from '@mui/icons-material/Clear';
import DoneIcon from '@mui/icons-material/Done';
import ReactPlayer from 'react-player';
import screenfull from 'screenfull';
import { ConfigurationSchema } from 'config/configSchema';
import { getLocalePhrase } from 'localisation/translations';
import DeathIcon from '../../assets/icon/death.png';
import { ExcalidrawElement } from '@excalidraw/excalidraw/dist/types/excalidraw/element/types';
import {
  convertNumToDeathMarkers,
  getAllDeathMarkers,
  getEncounterMarkers,
  getOwnDeathMarkers,
  getRoundMarkers,
  isClip,
  secToMmSs,
} from './rendererutils';
import { Button } from './components/Button/Button';
import { Tooltip } from './components/Tooltip/Tooltip';
import { DrawingOverlay } from './components/DrawingOverlay/DrawingOverlay';
import {
  CloudDownload,
  CloudUpload,
  FolderOpen,
  Link,
  Pencil,
  RotateCw,
  Star,
} from 'lucide-react';
import CloudIcon from '@mui/icons-material/Cloud';
import SaveIcon from '@mui/icons-material/Save';
import CloudOffIcon from '@mui/icons-material/CloudOff';
import Separator from './components/Separator/Separator';
import {
  ControlBar,
  FullscreenButton,
  nextPlaybackRate,
  PlaybackRateButton,
  PlayPauseButton,
  ProgressText,
  sliderBaseSx,
  VolumeButton,
  VolumeSlider,
} from './components/PlayerControls/PlayerControls';
import ClipTimeline from './components/ClipTimeline/ClipTimeline';
import ShortcutLegendDialog from './ShortcutLegendDialog';
import { toast } from './components/Toast/useToast';
import { Phrase } from 'localisation/phrases';
import { VideoCategory } from 'types/VideoCategory';

interface IProps {
  videos: RendererVideo[];
  // Instant replay takes precedence over the videos prop if present.
  instantReplay: InstantReplayData | null;
  filteredState: Array<RendererVideo>;
  persistentProgressRef: RefObject<number>;
  config: ConfigurationSchema;
  appState: AppState;
  setAppState: React.Dispatch<React.SetStateAction<AppState>>;
}

const ipc = window.electron.ipcRenderer;
const style = { backgroundColor: 'black' };

export interface VideoPlayerRef {
  // Exposes external seeking of the video player.
  // For example from by clicking a timestamp in chat.
  seekAllPlayersTo: (seconds: number) => void;
}

export const VideoPlayer = forwardRef<VideoPlayerRef, IProps>((props, ref) => {
  const {
    videos,
    persistentProgressRef,
    config,
    appState,
    setAppState,
    filteredState,
    instantReplay,
  } = props;

  const { playing, multiPlayerMode, language, selectedVideos, storageFilter } =
    appState;

  if (!instantReplay && (videos.length < 1 || videos.length > 4)) {
    // Protect against stupid programmer errors.
    throw new Error('VideoPlayer should only be passed up to 4 videos');
  }

  // Typically just have one player but we may have up to 4.
  const player1 = useRef<HTMLVideoElement>(null);
  const player2 = useRef<HTMLVideoElement>(null);
  const player3 = useRef<HTMLVideoElement>(null);
  const player4 = useRef<HTMLVideoElement>(null);
  const players = [player1, player2, player3, player4];

  const seekPlayer = (
    player: RefObject<HTMLVideoElement | null>,
    seconds: number,
  ) => {
    if (!player.current) return;
    player.current.currentTime = seconds;
  };

  /**
   * Seek all the players, and show the new position right away. When
   * clipping, the position is kept within the clip.
   */
  const seekAllPlayers = (seconds: number) => {
    const target = clipMode
      ? Math.max(clipStartValue, Math.min(clipStopValue, seconds))
      : seconds;

    players.forEach((p) => seekPlayer(p, target));
    persistentProgressRef.current = target;
    setProgress(target);
    jumpedMarks.current = [];
  };

  /**
   * Seek to a mark, remembering it so the next jump moves on from it.
   */
  const seekToMark = (value: number, seekTime: number) => {
    // If going back, the marks we jumped to after this point are ahead again.
    const jumped = jumpedMarks.current.filter((m) => m.seekTime <= seekTime);
    seekAllPlayers(seekTime);
    jumpedMarks.current = [...jumped, { value, seekTime }];
  };

  // Allows triggering seek from outside the component.
  useImperativeHandle(ref, () => ({
    seekAllPlayersTo(seconds: number) {
      seekAllPlayers(seconds);
    },
  }));

  const numReady = useRef<number>(0);
  const progressSlider = useRef<HTMLSpanElement>(null);

  // The marks jumped to since the last seek elsewhere. We stop short of a mark
  // when jumping to it, so without this it would look like it's still to come.
  const jumpedMarks = useRef<{ value: number; seekTime: number }[]>([]);

  // Progress is in seconds. Strictly it is the position of the
  // slider, which is usally the same as the video except for
  // when the user is dragging.
  const [progress, setProgress] = useState<number>(0);

  // While the user is dragging the thumb of the slider, we don't
  // want to update the video position. This is used to conditionally
  // avoid this.
  const isDragging = useRef<boolean>(false);

  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [duration, setDuration] = useState<number>(0);

  // In clipping mode, the clip timeline replaces the progress slider. As
  // well as the video position, the user controls a start and stop handle
  // to indicate where the clip should be made from.
  const [clipMode, setClipMode] = useState<boolean>(false);
  const [clipStartValue, setClipStartValue] = useState<number>(0);
  const [clipStopValue, setClipStopValue] = useState<number>(100);

  // This exists to force a re-render on resizing of the window, so that
  // the coloring of the progress slider remains correct across a resize.
  const [, refreshSlider] = useState<number>(0);

  // We show a progress spinner until the video is ready to play.
  const [spinner, setSpinner] = useState<boolean>(true);

  // Make the duration and progress show refresh state.
  const [refreshingInstantReplay, setRefreshingInstantReplay] =
    useState<boolean>(false);

  // On the initial seek we will attempt to resume playback from the
  // persistentProgressRef prop. The ideas is that when switching between
  // different POVs of the same activity we want to play from the same
  // point.
  const timestamp = useRef(`#t=${persistentProgressRef.current}`);

  // Check the category state to see if we have a cloud and/or disk
  // copy of this video. These variables refer to the total state of
  // the app rather than the selected video which is still either
  // local or remote.
  let nameMatches: RendererVideo[] = [];

  if (!instantReplay) {
    const videoName = videos[0].videoName;
    nameMatches = filteredState
      .flatMap((v) => [v, ...v.multiPov])
      .filter((v) => v.videoName === videoName);
  }

  const cloudVideo = nameMatches.find((v) => v.cloud);
  const diskVideo = nameMatches.find((v) => !v.cloud);
  const clippable =
    !multiPlayerMode && !instantReplay && !clipMode && !isClip(videos[0]);

  const srcs = instantReplay
    ? [instantReplay.path]
    : videos.map((rv) => rv.videoSource);

  // Read and store the video player state of 'volume' and 'muted' so that we may
  // restore it when selecting a different video. This config gets stored as a
  // variable in the main process that we update and retrieve, but is not written
  // to config so is lost on app restart.
  const videoPlayerSettings = ipc.sendSync('videoPlayerSettings', [
    'get',
  ]) as VideoPlayerSettings;

  const [volume, setVolume] = useState<number>(videoPlayerSettings.volume);
  const [muted, setMuted] = useState<boolean>(videoPlayerSettings.muted);

  const [isDrawingEnabled, setIsDrawingEnabled] = useState(false);
  const [shortcutDialogOpen, setShortcutDialogOpen] = useState(false);
  const [, setDrawingElements] = useState<readonly ExcalidrawElement[]>([]);

  /**
   * Set if the video is playing or not.
   */
  const setPlaying = useCallback(
    (v: boolean) => {
      setAppState((prevState) => {
        return {
          ...prevState,
          playing: v,
        };
      });
    },
    [setAppState],
  );

  /**
   * Return a death marker appropriate for the MUI slider component.
   */
  const getDeathMark = (marker: VideoMarker): SliderMark => {
    // Slightly before the death so the user can see what led to it.
    const seekTime = Math.max(0, marker.time - 2);

    return {
      value: marker.time,
      seekTime,
      label: (
        <Tooltip content={marker.text}>
          <Box
            component="img"
            src={DeathIcon}
            onClick={() => seekToMark(marker.time, seekTime)}
            sx={{
              p: '1px',
              height: '13px',
              width: '13px',
              objectFit: 'fill',
            }}
          />
        </Tooltip>
      ),
    };
  };

  /**
   * Return a mark for a marker added by the user with the hotkey.
   */
  const getTimelineMark = (time: number): SliderMark => {
    // The user presses the hotkey after something happens, so go back further
    // than for a death.
    const seekTime = Math.max(0, time - 10);

    // It may even be pressed just after the video ends, e.g. for a wipe, so
    // show those at the end. Not for instant replay, which is still growing.
    const isLate = !instantReplay && time > duration && time <= duration + 5;
    const value = isLate ? duration : time;

    return {
      value,
      seekTime,
      label: (
        <Tooltip content={getLocalePhrase(language, Phrase.TimelineMarker)}>
          <Star
            size={13}
            className="text-yellow-400 fill-yellow-400"
            onClick={() => seekToMark(value, seekTime)}
          />
        </Tooltip>
      ),
    };
  };

  /**
   * Get the video timeline markers appropriate for the current video and
   * configuration.
   */
  const getMarks = () => {
    const marks: SliderMark[] = [];

    const loaded = duration !== 0;
    const clip = !instantReplay && isClip(videos[0]);

    if (!loaded || clip) {
      return marks;
    }

    const { deaths, flavour } = instantReplay ?? videos[0];
    const deathMarkerConfig = convertNumToDeathMarkers(config.deathMarkers);

    // Unlike deaths, these are only in the recording of whoever added them.
    (instantReplay ? [instantReplay] : videos)
      .flatMap((v) => v.timelineMarkers ?? [])
      .map(getTimelineMark)
      .forEach((m) => marks.push(m));

    if (instantReplay || deathMarkerConfig === DeathMarkers.ALL) {
      getAllDeathMarkers(deaths ?? [], flavour, language)
        .map(getDeathMark)
        .forEach((m) => marks.push(m));
    } else if (deathMarkerConfig === DeathMarkers.OWN) {
      const { player } = videos[0];

      if (player) {
        getOwnDeathMarkers(deaths ?? [], player, flavour, language)
          .map(getDeathMark)
          .forEach((m) => marks.push(m));
      }
    }

    return marks.filter((m) => m.value <= duration);
  };

  /**
   * Jump to just before the next or previous mark shown on the timeline. If
   * we're already too close to the next mark for that, jump to the mark itself.
   */
  const jumpToMark = (next: boolean) => {
    if (!player1.current || clipMode) {
      return;
    }

    const current = player1.current.currentTime;

    const getJumpTime = ({ value, seekTime }: SliderMark) => {
      const tooClose = next && seekTime <= current + 0.1;

      // Several players can die at once, so treat those marks as one.
      const jumped = jumpedMarks.current.some(
        (m) => Math.abs(m.value - value) <= 0.1,
      );

      return tooClose && !jumped ? value : seekTime;
    };

    const jumps = getMarks()
      .map((m) => ({ value: m.value, time: getJumpTime(m) }))
      .sort((a, b) => a.time - b.time);

    // While playback advances after a jump, step back from the last landing
    // point so we don't revisit it or skip a nearby earlier mark.
    const lastSeek = jumpedMarks.current.at(-1)?.seekTime;
    const previousFrom =
      lastSeek !== undefined && Math.abs(current - lastSeek) < 0.75
        ? lastSeek
        : current;

    const target = next
      ? jumps.find((j) => j.time > current + 0.1)
      : jumps.findLast((j) => j.time < previousFrom - 0.1);

    if (target) {
      seekToMark(target.value, target.time);
    }
  };

  /**
   * Return all the active video markers given the current video and config.
   */
  const getActiveMarkers = () => {
    const activeMarkers: VideoMarker[] = [];

    const { category } = instantReplay ? instantReplay : videos[0];

    if (category === VideoCategory.MythicPlus) {
      const { challengeModeTimeline } = instantReplay
        ? instantReplay
        : videos[0];

      activeMarkers.push(...getEncounterMarkers(challengeModeTimeline));
    } else if (category === VideoCategory.SoloShuffle) {
      const { soloShuffleTimeline } = instantReplay ? instantReplay : videos[0];
      activeMarkers.push(...getRoundMarkers(soloShuffleTimeline));
    }

    return activeMarkers.filter((m) => m.time + m.duration <= duration);
  };

  /**
   * Build a linear gradient CSS property from a list of video makers.
   * Returned string is something of the form:
   *   "linear-gradient(90deg, rgba(1, 1, 1, 1) 0px, rgba(1, 1, 1, 1) 10px, ... max)".
   */
  const markersToLinearGradient = (
    markers: VideoMarker[],
    fillerColor: string,
  ) => {
    const loaded = duration !== 0;
    const clip = !instantReplay && isClip(videos[0]);

    if (!progressSlider.current || !loaded || clip) {
      // Initial render shows a flash of the default color without this,
      // and this branch also protects us loading anything on the clips
      // category where the markers are bogus as they are just lifted
      // from the parent.
      return `linear-gradient(90deg, ${fillerColor} 0%, ${fillerColor} 100%)`;
    }

    let ptr = 0;
    const gradients = [];
    const sliderWidth = progressSlider.current.getBoundingClientRect().width;
    const pxToSecRatio = sliderWidth / duration;

    markers
      .sort((a, b) => a.time - b.time) // Chronological sort
      .forEach((marker) => {
        if (ptr !== marker.time) {
          // If we've not moved the pointer to this point yet, then add a
          // filler block to the gradient.
          const start = Math.round(ptr * pxToSecRatio);
          const end = Math.round(marker.time * pxToSecRatio);
          gradients.push(`${fillerColor} ${start}px`);
          gradients.push(`${fillerColor} ${end}px`);
        }

        // The pointer must have caught up now, so add the current marker.
        const start = Math.round(marker.time * pxToSecRatio);
        const end = Math.round((marker.time + marker.duration) * pxToSecRatio);
        gradients.push(`${marker.color} ${start}px`);
        gradients.push(`${marker.color} ${end}px`);

        // Move the pointer on.
        ptr = marker.time + marker.duration;
      });

    // If we didn't reach the end, add filler to there. We don't want the
    // last gradient to continue to the end.
    if (ptr !== duration) {
      const start = Math.round(ptr * pxToSecRatio);
      gradients.push(`${fillerColor} ${start}px`);
      gradients.push(`${fillerColor} ${sliderWidth}px`);
    }

    // Build the string from the list of colors and locations.
    const gradient = `linear-gradient(90deg, ${gradients.join(', ')})`;
    return gradient;
  };

  /**
   * Get a linear gradient style for the video rail for the encounter (M+ only)
   * and round (Solo Shuffle only) markers.
   */
  const getRailGradient = () => {
    const fillerColor = '#5A2F27';
    const activeMarkers = getActiveMarkers();
    return markersToLinearGradient(activeMarkers, fillerColor);
  };

  /**
   * Get a linear gradient for the video track for the encounter (M+ only)
   * and round (Solo Shuffle only) markers.
   */
  const getTrackGradient = () => {
    const fillerColor = '#BB4420';
    const activeMarkers = getActiveMarkers();

    // Lower the opacity of everything in the linear gradient otherwise it
    // looks out of place on the slider track. This doesn't need to happen
    // on the slider rail as it has blanket low opacity. Makes a replacement
    // like: "rgba(0, 0, 0, 1) -> rgba(0, 0, 0, 0.4)"
    return markersToLinearGradient(activeMarkers, fillerColor).replace(
      /, 1\)/g,
      ', 0.4)',
    );
  };

  /**
   * Conveince method to get an appropriate sx prop for the regular
   * progress slider.
   */
  const getProgressSliderSx = () => {
    return {
      ...sliderBaseSx,
      m: 2,
      width: '100%',
      '& .MuiSlider-markLabel': {
        top: '20px',
      },
      '& .MuiSlider-mark': {
        backgroundColor: 'white',
        width: '2px',
        height: '4px',
      },
      '& .MuiSlider-rail': {
        background: getRailGradient(),
        height: '4px',
      },
      '& .MuiSlider-track': {
        background: getTrackGradient(),
        border: 'none',
        height: '4px',
      },
    };
  };

  /**
   * Toggle playback. When clipping, playing from the end of the clip starts
   * it again.
   */
  const togglePlaying = () => {
    if (
      clipMode &&
      player1.current?.paused &&
      player1.current.currentTime >= clipStopValue - 0.05
    ) {
      seekAllPlayers(clipStartValue);
    }

    players.forEach((player) => {
      if (!player1.current) return;
      if (!player.current) return;
      setPlaying(player1.current.paused); // Always use player1 as the source of truth.
    });
  };

  const progressBarSyncRef = useRef<number | null>(null);

  const startProgressBarSync = () => {
    if (progressBarSyncRef.current) return;

    progressBarSyncRef.current = window.setInterval(() => {
      if (!player1.current) return;
      if (isDragging.current) return;
      if (
        player1.current.seeking ||
        player2.current?.seeking ||
        player3.current?.seeking ||
        player4.current?.seeking
      ) {
        return;
      }

      setProgress(player1.current.currentTime);
      persistentProgressRef.current = player1.current.currentTime;
    }, 100); // 10fps-ish smooth UI
  };

  const stopProgressBarSync = () => {
    if (!progressBarSyncRef.current) return;
    window.clearInterval(progressBarSyncRef.current);
    progressBarSyncRef.current = null;
  };

  const onDurationChange = () => {
    if (!player1.current || Number.isNaN(player1.current.duration)) {
      return;
    }

    setDuration(player1.current.duration);

    if (instantReplay) {
      setRefreshingInstantReplay(false);
      setSpinner(false);
    }
  };

  // By default the window hijacks media keys even when
  // the window isn't focused or it is minimized
  // so we override the action handlers
  useEffect(() => {
    ipc.on('window-focus-status', (arg: unknown) => {
      const focused = arg as boolean;
      if (focused) {
        // unset action handlers when focused, making them work like initially
        navigator.mediaSession.setActionHandler('play', null);
        navigator.mediaSession.setActionHandler('pause', null);
      } else {
        navigator.mediaSession.setActionHandler('play', () => {});
        navigator.mediaSession.setActionHandler('pause', () => {});
      }
      // note that this kind of solution doesn't work for the stop key for some reason.
      // it seems to behave differently and it clears the entire session
    });
    return () => {
      ipc.removeAllListeners('window-focus-status');
    };
  }, []);

  /**
   * Handle the user clicking on the rate button by going to the next rate
   * option.
   */
  const handleRateChange = (forward = true) => {
    setPlaybackRate(nextPlaybackRate(playbackRate, forward));
  };

  /**
   * Handle a click from the user on the progress slider by seeking to that
   * position.
   */
  const handleProgressSliderChange = (
    _event: Event,
    value: number | number[],
  ) => {
    if (typeof value === 'number') {
      setProgress(value);
    }
  };

  const handleChangeCommitted = (
    event: React.SyntheticEvent | Event,
    value: number | number[],
  ) => {
    isDragging.current = false;

    // When focused, the slider also commits its unchanged value on shift and
    // arrow keys. Seeking to it would forget the marks we've jumped to.
    if (event.type === 'keydown') {
      return;
    }

    if (typeof value === 'number') {
      seekAllPlayers(value);
    }
  };

  /**
   * Handle a mouse down event for the slider.
   */
  const onSliderMouseDown = () => {
    isDragging.current = true;

    if (multiPlayerMode) {
      // Force a pause in multi player mode to avoid any risk of video
      // desync or weird slider behaviour.
      numReady.current = 0;
      setSpinner(true);
      setPlaying(false);
    }
  };

  /**
   * Enter / exit fullscreen mode.
   */
  const toggleFullscreen = () => {
    const playerElement = document.getElementById('player-and-controls');

    if (playerElement) {
      screenfull.toggle(playerElement);
    }
  };

  /**
   * Handle the onReady event. This is fired by each player when it is ready
   * to play, shortly after initial mount and also on completion of a seek.
   */
  const onReady = () => {
    numReady.current++;
    const check = instantReplay ? 1 : videos.length;

    if (numReady.current < check) {
      // Don't react until all the players have emitted a ready event.
      return;
    }

    if (persistentProgressRef.current > 0) {
      // Without this the progress bar will show zero until playback starts.
      setProgress(persistentProgressRef.current);
    }

    if (!instantReplay) {
      setSpinner(false);
    }
  };

  /**
   * A video player error. Maybe should pass this through to the actual
   * log file for debug sake? Occasionally see R2 give a 503 when loading
   * videos. Don't know why, and goes away on retry. Maybe can make that
   * retry happen automatically?
   */
  const onError = (e: unknown) => {
    console.error('[VideoPlayer] Video Player Error', e);
  };

  /**
   * Returns the progress slider for the video controls.
   */
  const renderProgressSlider = () => {
    const marks = getMarks();

    return (
      <Slider
        ref={progressSlider}
        sx={getProgressSliderSx()}
        value={progress}
        valueLabelFormat={secToMmSs}
        valueLabelDisplay="auto"
        onChange={handleProgressSliderChange}
        onChangeCommitted={handleChangeCommitted}
        onMouseDown={onSliderMouseDown}
        onKeyDown={(e) => {
          // Don't have keys interact with the slider directly. This lets
          // arrow keys seek as if the video player is in focus.
          e.preventDefault();
        }}
        max={duration}
        marks={marks}
        step={0.01}
        // The slider handles shift and arrow keys itself when focused, which
        // would seek before we jump to a death.
        shiftStep={0}
      />
    );
  };

  /**
   * Move the start of the clip, pushing the playhead along if it's in the
   * way. These run throughout a drag, so read the position from the player
   * as the progress state may be stale.
   */
  const handleClipStartChange = (time: number) => {
    setClipStartValue(time);

    if (player1.current && player1.current.currentTime < time) {
      seekAllPlayers(time);
    }
  };

  /**
   * Move the end of the clip, pushing the playhead along if it's in the way.
   */
  const handleClipStopChange = (time: number) => {
    setClipStopValue(time);

    if (player1.current && player1.current.currentTime > time) {
      seekAllPlayers(time);
    }
  };

  /**
   * Returns the timeline that replaces the progress slider when clipping.
   */
  const renderClipProgressSlider = () => (
    <ClipTimeline
      duration={duration}
      progress={progress}
      start={clipStartValue}
      stop={clipStopValue}
      onStartChange={handleClipStartChange}
      onStopChange={handleClipStopChange}
      onScrubStart={() => {
        isDragging.current = true;
      }}
      onScrub={setProgress}
      onScrubEnd={(time) => {
        isDragging.current = false;
        seekAllPlayers(time);
      }}
      language={language}
    />
  );

  // Queued media events may describe a playback state that has already changed.
  const onPlay = (
    primary: boolean,
    event: React.SyntheticEvent<HTMLVideoElement>,
  ) => {
    if (primary && !event.currentTarget.paused) {
      setPlaying(true);
      startProgressBarSync();
    }
  };

  const onPause = (
    primary: boolean,
    event: React.SyntheticEvent<HTMLVideoElement>,
  ) => {
    if (primary && event.currentTarget.paused) {
      setPlaying(false);
      stopProgressBarSync();
    }
  };

  const onEnded = (
    primary: boolean,
    event: React.SyntheticEvent<HTMLVideoElement>,
  ) => {
    if (primary) {
      // ReactPlayer may have restarted before this queued event is handled.
      event.currentTarget.pause();
      setPlaying(false);
      stopProgressBarSync();
    }
  };

  /**
   * Returns the video player itself, passing through all necessary callbacks
   * and props for it to function and be controlled.
   */
  const renderPlayer = (src: string, index: number) => {
    const primary = index === 0;
    const player = players[index];

    if (!player) {
      // Protect against stupid programmer errors.
      throw new Error('No player reference');
    }

    let safe = src.startsWith('https://') ? src : `vod://wcr/${src}`;
    safe += timestamp.current;

    return (
      <ReactPlayer
        id="react-player"
        preload={'auto'}
        ref={player}
        height="100%"
        width="100%"
        key={src}
        src={safe}
        style={style}
        playing={playing}
        volume={volume}
        muted={primary ? muted : true}
        playbackRate={playbackRate}
        onDurationChange={primary ? onDurationChange : undefined}
        onClick={togglePlaying}
        onDoubleClick={toggleFullscreen}
        onPlay={(event) => onPlay(primary, event)}
        onPause={(event) => onPause(primary, event)}
        onEnded={(event) => onEnded(primary, event)}
        onReady={onReady}
        onSeeked={onReady}
        onError={onError}
      />
    );
  };

  /**
   * Toggles if the volume is muted.
   */
  const toggleMuted = () => {
    setMuted(!muted);
  };

  /**
   * Message the backend to download a video.
   */
  const downloadVideo = async () => {
    if (!cloudVideo) return;
    ipc.sendMessage('videoButtonCloud', ['download', cloudVideo]);
  };

  /**
   * Message the backend to upload a video.
   */
  const uploadVideo = async () => {
    if (!diskVideo) return;
    ipc.sendMessage('videoButtonCloud', ['upload', diskVideo.videoSource]);
  };

  /**
   * Render the download button.
   */
  const renderDownloadButton = () => {
    const disabled = storageFilter !== StorageFilter.BOTH;
    const tooltip = disabled
      ? getLocalePhrase(language, Phrase.DisabledDueToFilter)
      : getLocalePhrase(language, Phrase.DownloadButtonTooltip);

    return (
      <Tooltip content={tooltip}>
        <div>
          <Button
            onClick={downloadVideo}
            variant="ghost"
            size="xs"
            disabled={disabled}
          >
            <CloudDownload size={20} color="white" />
          </Button>
        </div>
      </Tooltip>
    );
  };

  /**
   * Render the upload button.
   */
  const renderUploadButton = () => {
    const disabled = storageFilter !== StorageFilter.BOTH;
    const tooltip = disabled
      ? getLocalePhrase(language, Phrase.DisabledDueToFilter)
      : getLocalePhrase(language, Phrase.UploadButtonTooltip);

    return (
      <Tooltip content={tooltip}>
        <div>
          <Button
            onClick={uploadVideo}
            variant="ghost"
            size="xs"
            disabled={disabled}
          >
            <CloudUpload size={20} color="white" />
          </Button>
        </div>
      </Tooltip>
    );
  };

  /**
   * Return the no cloud icon.
   */
  const getNoCloudIcon = () => {
    return (
      <Button disabled variant="ghost" size="xs">
        <CloudOffIcon sx={{ height: '20px', width: '20px' }} />
      </Button>
    );
  };

  /**
   * Set the selected videos.
   */
  const setSelectedVideos = (v: RendererVideo | undefined) => {
    if (!v) {
      return;
    }

    const sameActivity = selectedVideos[0]?.uniqueHash === v.uniqueHash;

    if (!sameActivity) {
      persistentProgressRef.current = 0;
    }

    setAppState((prevState) => {
      const playing = sameActivity ? prevState.playing : false;

      return {
        ...prevState,
        selectedVideos: [v],
        multiPlayerMode: false,
        playing,
      };
    });
  };

  /**
   * Return the cloud icon.
   */
  const getCloudIcon = () => {
    const isSelected = cloudVideo?.uniqueId === videos[0].uniqueId;
    const color = cloudVideo ? 'white' : 'gray';
    const opacity = isSelected ? 1 : 0.3;

    if (!cloudVideo && !config.cloudUpload) {
      return getNoCloudIcon();
    }

    if (!cloudVideo && config.cloudUpload) {
      return renderUploadButton();
    }

    const disableDueToFilter =
      !isSelected && storageFilter !== StorageFilter.BOTH;

    let tooltip = getLocalePhrase(language, Phrase.CloudButtonTooltip);

    if (disableDueToFilter) {
      tooltip = getLocalePhrase(language, Phrase.DisabledDueToFilter);
    }

    return (
      <Tooltip content={tooltip}>
        <div>
          <Button
            disabled={!cloudVideo || disableDueToFilter}
            onClick={() => setSelectedVideos(cloudVideo)}
            variant="ghost"
            size="xs"
          >
            <CloudIcon sx={{ height: '20px', width: '20px', color, opacity }} />
          </Button>
        </div>
      </Tooltip>
    );
  };

  /**
   * Return the disk icon.
   */
  const getDiskIcon = () => {
    const isSelected = diskVideo?.uniqueId === videos[0].uniqueId;
    const color = diskVideo ? 'white' : 'gray';
    const opacity = isSelected ? 1 : 0.3;

    if (!diskVideo && cloudVideo) {
      return renderDownloadButton();
    }

    let tooltip = getLocalePhrase(language, Phrase.DiskButtonTooltip);

    const disableDueToFilter =
      !isSelected && storageFilter !== StorageFilter.BOTH;

    if (disableDueToFilter) {
      tooltip = getLocalePhrase(language, Phrase.DisabledDueToFilter);
    }

    return (
      <Tooltip content={tooltip}>
        <Button
          value="disk"
          disabled={!diskVideo || disableDueToFilter}
          onClick={() => setSelectedVideos(diskVideo)}
          variant="ghost"
          size="xs"
        >
          <SaveIcon sx={{ height: '20px', width: '20px', color, opacity }} />
        </Button>
      </Tooltip>
    );
  };

  const renderVideoSourceToggle = () => {
    return (
      <div className="flex flex-row items-center">
        {getCloudIcon()}
        {getDiskIcon()}
      </div>
    );
  };

  /**
   * Open the folder containing the video.
   */
  const openLocation = (event: React.SyntheticEvent | null) => {
    if (event) {
      event.stopPropagation();
    }

    if (!diskVideo) return;

    window.electron.ipcRenderer.sendMessage('videoButtonDisk', [
      'open',
      diskVideo.videoSource,
      false,
    ]);
  };

  /**
   * Render the open folder button.
   */
  const renderOpenFolderButton = () => {
    let disabled = false;
    let tooltip = getLocalePhrase(language, Phrase.OpenFolderButtonTooltip);

    if (storageFilter === StorageFilter.CLOUD) {
      disabled = true;
      tooltip = getLocalePhrase(language, Phrase.DisabledDueToFilter);
    } else if (!diskVideo) {
      disabled = true;
    }

    return (
      <Tooltip content={tooltip}>
        <div>
          <Button
            variant="ghost"
            size="xs"
            onClick={openLocation}
            disabled={disabled}
          >
            <FolderOpen size={20} color="white" />
          </Button>
        </div>
      </Tooltip>
    );
  };

  /**
   * Get a shareable URL for the video.
   */
  const getShareableLink = async (
    event: React.MouseEvent<HTMLElement> | null,
  ) => {
    if (event) {
      event.stopPropagation();
      event.preventDefault();
    }

    if (!cloudVideo) return;

    try {
      await ipc.invoke('getShareableLink', [cloudVideo.videoName]);
      toast({
        title: getLocalePhrase(appState.language, Phrase.ShareableLinkTitle),
        description: getLocalePhrase(
          appState.language,
          Phrase.ShareableLinkText,
        ),
        duration: 5000,
      });
    } catch {
      toast({
        title: getLocalePhrase(
          appState.language,
          Phrase.ShareableLinkFailedTitle,
        ),
        description: getLocalePhrase(
          appState.language,
          Phrase.SeeLogsForDetails,
        ),
        variant: 'destructive',
        duration: 5000,
      });
    }
  };

  /**
   * Render the get link button.
   */
  const renderGetLinkButton = () => {
    let disabled = false;
    let tooltip = getLocalePhrase(language, Phrase.ShareLinkButtonTooltip);

    if (storageFilter === StorageFilter.DISK) {
      disabled = true;
      tooltip = getLocalePhrase(language, Phrase.DisabledDueToFilter);
    } else if (!cloudVideo) {
      disabled = true;
    }

    return (
      <Tooltip content={tooltip}>
        <div>
          <Button
            variant="ghost"
            size="xs"
            onClick={getShareableLink}
            disabled={disabled}
          >
            <Link size={20} color="white" />
          </Button>
        </div>
      </Tooltip>
    );
  };

  /**
   * Enter clipping mode, with a clip around the current position selected.
   * That's 12 seconds by default, but a 30th of the video for videos of 10
   * minutes or more, as 12 seconds is tiny on their timeline.
   */
  const enterClipMode = () => {
    if (!clippable || duration === 0) return;
    const long = duration >= 10 * 60;
    const before = long ? duration / 60 : 7;
    const after = long ? duration / 60 : 5;
    setClipStartValue(Math.max(0, progress - before));
    setClipStopValue(Math.min(duration, progress + after));
    setClipMode(true);
  };

  /**
   * Returns the clip button for the video controls.
   */
  const renderClipButton = () => {
    if (!clippable) {
      return null;
    }

    const color = 'white';
    const tooltip = getLocalePhrase(language, Phrase.ClipTooltip);

    return (
      <Tooltip content={tooltip}>
        <div>
          <Button variant="ghost" size="xs" onClick={enterClipMode}>
            <MovieIcon sx={{ color, fontSize: '22px' }} />
          </Button>
        </div>
      </Tooltip>
    );
  };

  /**
   * Make a request to the main process to clip a video.
   */
  const doClip = () => {
    const clipDuration = clipStopValue - clipStartValue;
    const clipOffset = clipStartValue;
    ipc.clipVideo(videos[0], clipOffset, clipDuration);
    setClipMode(false);
  };

  /**
   * Render the button to end the clipping session.
   */
  const renderClipFinishedButton = () => {
    return (
      <Tooltip content={getLocalePhrase(language, Phrase.ConfirmTooltip)}>
        <Button variant="ghost" size="xs" onClick={doClip}>
          <DoneIcon sx={{ color: 'white' }} />
        </Button>
      </Tooltip>
    );
  };

  /**
   * Render the cancel clipping mode button.
   */
  const renderClipCancelButton = () => {
    return (
      <Tooltip content={getLocalePhrase(language, Phrase.CancelTooltip)}>
        <Button variant="ghost" size="xs" onClick={() => setClipMode(false)}>
          <ClearIcon sx={{ color: 'white' }} />
        </Button>
      </Tooltip>
    );
  };

  /**
   * Handle a change event from the volume slider.
   */
  const handleVolumeChange = (value: number) => {
    setMuted(false);
    setVolume(value);
  };

  /**
   * Returns the drawing button for the video controls.
   */
  const renderDrawingButton = () => (
    <Tooltip content={getLocalePhrase(language, Phrase.ToggleDrawingMode)}>
      <Button
        variant="ghost"
        size="xs"
        onClick={() => setIsDrawingEnabled(!isDrawingEnabled)}
      >
        <Pencil size={20} color={isDrawingEnabled ? '#bb4420' : 'white'} />
      </Button>
    </Tooltip>
  );

  const doInstantReplayRefresh = () => {
    if (!player1.current || !instantReplay) {
      return;
    }

    setPlaying(false);
    setRefreshingInstantReplay(true);
    setSpinner(true);

    player1.current.pause();
    player1.current.src = `vod://wcr/${instantReplay.path}?${Date.now()}#t=${persistentProgressRef.current}`;
    player1.current.load();
  };

  const renderInstantReplayRefreshButton = () => (
    <Tooltip content={getLocalePhrase(language, Phrase.InstantReplayRefresh)}>
      <Button variant="ghost" size="xs" onClick={doInstantReplayRefresh}>
        <RotateCw size={20} color="white" />
      </Button>
    </Tooltip>
  );

  /**
   * Returns the entire video control component.
   */
  const renderControls = () => {
    return (
      <ControlBar>
        <PlayPauseButton playing={playing} onClick={togglePlaying} />
        <VolumeButton volume={volume} muted={muted} onClick={toggleMuted} />
        <VolumeSlider
          volume={volume}
          muted={muted}
          onChange={handleVolumeChange}
        />
        {clipMode ? renderClipProgressSlider() : renderProgressSlider()}
        <ProgressText
          progress={progress}
          duration={duration}
          unknownDuration={refreshingInstantReplay}
        />
        {!multiPlayerMode && !clipMode && !instantReplay && (
          <Separator className="mx-2" orientation="vertical" />
        )}
        {!multiPlayerMode &&
          !clipMode &&
          !instantReplay &&
          renderVideoSourceToggle()}
        {!multiPlayerMode && !clipMode && !instantReplay && (
          <Separator className="mx-2" orientation="vertical" />
        )}
        {!multiPlayerMode &&
          !clipMode &&
          !instantReplay &&
          renderOpenFolderButton()}
        {!multiPlayerMode &&
          !clipMode &&
          !instantReplay &&
          renderGetLinkButton()}
        <Separator className="mx-2" orientation="vertical" />
        {instantReplay && (
          <>
            {renderInstantReplayRefreshButton()}
            <Separator className="mx-2" orientation="vertical" />
          </>
        )}
        {renderDrawingButton()}
        {renderClipButton()}
        {!clipMode && <Separator className="mx-2" orientation="vertical" />}
        {!clipMode && (
          <PlaybackRateButton
            rate={playbackRate}
            onClick={() => handleRateChange(true)}
            language={language}
          />
        )}
        {!clipMode && (
          <FullscreenButton onClick={toggleFullscreen} language={language} />
        )}
        {clipMode && renderClipFinishedButton()}
        {clipMode && renderClipCancelButton()}
      </ControlBar>
    );
  };

  /**
   * Handle a key down event. It would be nice to pass a "onKeyDown" react
   * callback to the player / controls box, but the player seems to swallow
   * such events, so instead we do this.
   */
  const handleKeyDown = useEffectEvent((e: KeyboardEvent) => {
    // A dialog over the player, like the kill video creator, has its own
    // use for the keyboard. Dialogs don't always take focus, so check for
    // one being open rather than where the key went. Our own shortcut
    // legend is handled below.
    const dialogOpen = document.querySelector(
      '[role="dialog"][data-state="open"]',
    );

    if (dialogOpen && !shortcutDialogOpen) {
      return;
    }

    if (e.key === '?') {
      const target = e.target as HTMLElement | null;

      const typing =
        target?.isContentEditable ||
        // The sliders are range inputs, and stay focused after being clicked.
        (target instanceof HTMLInputElement && target.type !== 'range') ||
        target instanceof HTMLTextAreaElement;

      // The dialog portals to document.body, which isn't visible while the
      // player is fullscreen, so don't open it then.
      if (!typing && !screenfull.isFullscreen) {
        e.preventDefault();
        setShortcutDialogOpen((prev) => !prev);
      }

      return;
    }

    // Don't drive the player from behind the shortcut legend. The dialog
    // handles Escape itself to close.
    if (shortcutDialogOpen) {
      return;
    }

    if (e.code === 'KeyK' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();

      if (player1.current && !e.repeat) {
        togglePlaying();
      }

      return;
    }

    if (!player1.current) {
      return;
    }

    if (e.shiftKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      jumpToMark(e.key === 'ArrowRight');
      return;
    }

    if (e.code === 'KeyJ' || e.key === 'ArrowLeft') {
      const current = player1.current.currentTime;
      seekAllPlayers(current - 5);
    }

    if (e.code === 'KeyL' || e.key === 'ArrowRight') {
      const current = player1.current.currentTime;
      seekAllPlayers(current + 5);
    }

    if (e.key === '.') {
      const current = player1.current.currentTime;
      const frame = 1 / 30; // Assume 30fps, not the end of the world if we skip 2 frames.
      seekAllPlayers(current + frame);
    }

    if (e.key === ',') {
      const current = player1.current.currentTime;
      const frame = 1 / 30; // Assume 30fps, not the end of the world if we skip 2 frames.
      seekAllPlayers(current - frame);
    }

    if (e.code === 'KeyF') {
      toggleFullscreen();
    }

    if (e.code === 'KeyM') {
      setMuted((prev) => !prev);
    }

    if (e.key === 'Home') {
      seekAllPlayers(0);
    }

    if (e.key === 'End') {
      const duration = player1.current.duration;
      seekAllPlayers(duration);
    }

    if (e.key === '>') {
      handleRateChange(true);
    }

    if (e.key === '<') {
      handleRateChange(false);
    }

    // Table navigation uses these. Maybe could make it focus-aware?
    // if (e.key === 'ArrowUp') {
    //   setVolume((prev) => Math.min(prev + 0.1, 1));
    // }

    // if (e.key === 'ArrowDown') {
    //   setVolume((prev) => Math.max(prev - 0.1, 0));
    // }

    if (e.key === 'x' && e.altKey) {
      enterClipMode();
    }

    if (e.key === 'a' && e.altKey) {
      openLocation(null);
    }

    if (e.key === 's' && e.altKey) {
      getShareableLink(null);
    }

    if (e.key === 'd' && e.altKey) {
      setIsDrawingEnabled(true);
    }

    if (e.key === 'Escape') {
      setClipMode(false);

      // Drawing mode controls swallow this so can't actually be used to
      // exit drawing mode.
      setIsDrawingEnabled(false);
    }
  });

  // Listener for keydown events when the player is open.
  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  /**
   * Pause if playback has reached the end of the clip.
   */
  const pauseAtClipEnd = useEffectEvent(() => {
    const player = player1.current;
    if (!player || player.seeking || isDragging.current) return;
    if (player.currentTime < clipStopValue) return;

    player.pause();
    setPlaying(false);
    seekAllPlayers(clipStopValue);
  });

  // Keep playback within the clip when clipping.
  useEffect(() => {
    if (!clipMode || !playing) return undefined;
    const interval = window.setInterval(() => pauseAtClipEnd(), 50);
    return () => window.clearInterval(interval);
  }, [clipMode, playing]);

  // This hook updates some state to force a re-render on window resize,
  // otherwise resizing the window (and hence the progress bar) causes
  // all the makers to be offset until next render. The slider is unmounted
  // in clip mode, so start again with the new one afterwards.
  useLayoutEffect(() => {
    const slider = progressSlider.current;
    if (!slider) return;

    const onResize = () => {
      refreshSlider((v) => v + 1);
    };

    const resizeObserver = new ResizeObserver(onResize);
    resizeObserver.observe(slider);

    return () => {
      resizeObserver.disconnect();
    };
  }, [refreshSlider, clipMode]);

  // Inform the main process of a volume or muted state change.
  useEffect(() => {
    const soundSettings: VideoPlayerSettings = { volume, muted };
    ipc.sendMessage('videoPlayerSettings', ['set', soundSettings]);
  }, [volume, muted]);

  // Used to pause when the app is minimized to the system tray.
  useEffect(() => {
    ipc.on('pausePlayer', () => setPlaying(false));

    return () => {
      ipc.removeAllListeners('pausePlayer');
    };
  }, [setPlaying]);

  let playerDivClass = 'w-full h-full ';

  if (srcs.length === 2) {
    playerDivClass += 'grid grid-cols-2 grid-rows-1';
  } else if (srcs.length === 3) {
    playerDivClass += 'grid grid-cols-2 grid-rows-2';
  } else if (srcs.length === 4) {
    playerDivClass += 'grid grid-cols-2 grid-rows-2';
  }

  const renderDrawingOverlay = () => {
    return (
      <div className="absolute top-0 left-0 w-full h-full">
        <DrawingOverlay
          isDrawingEnabled={isDrawingEnabled}
          onDrawingChange={setDrawingElements}
          appState={appState}
        />
      </div>
    );
  };

  const renderLoadingSpinner = () => {
    return (
      <Backdrop
        sx={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          zIndex: 1,
          backgroundColor: 'rgba(0, 0, 0, 0.5)',
        }}
        open={spinner}
      >
        <CircularProgress color="inherit" />
      </Backdrop>
    );
  };

  return (
    <div id="player-and-controls" className="w-full h-full">
      <div style={{ height: 'calc(100% - 40px)' }}>
        <div className="w-full h-full relative">
          <div className={playerDivClass}>{srcs.map(renderPlayer)}</div>
          {isDrawingEnabled && renderDrawingOverlay()}
          {renderLoadingSpinner()}
        </div>
      </div>

      {renderControls()}
      <ShortcutLegendDialog
        open={shortcutDialogOpen}
        onOpenChange={setShortcutDialogOpen}
        language={language}
      />
    </div>
  );
});
VideoPlayer.displayName = 'VideoPlayer';

export default VideoPlayer;
