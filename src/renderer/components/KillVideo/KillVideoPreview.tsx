import { Slider } from '@mui/material';
import { RendererVideo } from 'main/types';
import { Language, Phrase } from 'localisation/phrases';
import { getLocalePhrase } from 'localisation/translations';
import { secToMmSs } from '../../rendererutils';
import { TranscodedSources } from '../../useLinuxTranscodedSources';
import { Button } from '../Button/Button';
import {
  ControlBar,
  FullscreenButton,
  PlaybackRateButton,
  PlayPauseButton,
  ProgressText,
  sliderBaseSx,
  VolumeButton,
  VolumeSlider,
} from '../PlayerControls/PlayerControls';
import Separator from '../Separator/Separator';
import { useClock } from './clock';
import { EditorState, getSegmentIndexAt, getSingleAudioIndex } from './editor';
import { PreviewPlayer } from './usePreviewPlayer';

interface KillVideoPreviewProps {
  state: EditorState;
  player: PreviewPlayer;
  language: Language;
  getUrl: (video: RendererVideo) => string;
  transcode: TranscodedSources; // Linux only, always ready elsewhere.
  unsupported: RendererVideo[]; // Viewpoints that can't be played.
  onOpenSettings: () => void;
}

const progressSx = {
  ...sliderBaseSx,
  mx: 2,
  width: '100%',
  '& .MuiSlider-mark': {
    backgroundColor: 'white',
    width: '2px',
    height: '4px',
  },
};

/**
 * The progress bar. Ticks mark where the viewpoint changes.
 */
const PreviewProgress = (props: {
  state: EditorState;
  player: PreviewPlayer;
}) => {
  const { state, player } = props;

  // A tenth of a second is smooth enough, and spares re-rendering the
  // slider every frame.
  const time = useClock(player.clock, (t) => Math.round(t * 10) / 10);

  const marks = state.segments.slice(0, -1).map((seg) => ({ value: seg.stop }));

  return (
    <Slider
      sx={progressSx}
      value={time}
      max={player.duration}
      step={0.01}
      marks={marks}
      valueLabelFormat={secToMmSs}
      valueLabelDisplay="auto"
      onChange={(_event, value) => {
        if (typeof value === 'number') player.seek(value);
      }}
      onKeyDown={(e) => {
        // Leave the arrow keys to the player shortcuts.
        e.preventDefault();
      }}
    />
  );
};

const PreviewTime = (props: { player: PreviewPlayer }) => {
  const { player } = props;
  const seconds = useClock(player.clock, (t) => Math.round(t));
  return <ProgressText progress={seconds} duration={player.duration} />;
};

/**
 * Shown on Linux while HEVC viewpoints are transcoded for the preview.
 */
const TranscodeOverlay = (props: {
  progress: TranscodedSources['progress'];
  language: Language;
}) => {
  const { progress, language } = props;

  const phrase = progress
    ? Phrase.TranscodingVideoForPlayback
    : Phrase.PreparingVideoForPlayback;

  return (
    <div className="flex flex-col items-center justify-center gap-2 w-full h-full text-white text-sm">
      <div className="animate-spin rounded-full h-8 w-8 border-2 border-white/30 border-t-white" />
      <div>
        {getLocalePhrase(language, phrase)}&hellip;
        {progress && ` ${Math.floor(progress.percent)}%`}
      </div>
    </div>
  );
};

/**
 * Shown on Linux for HEVC viewpoints when transcoding is turned off.
 */
const HevcUnsupported = (props: {
  language: Language;
  onOpenSettings: () => void;
}) => {
  const { language, onOpenSettings } = props;

  return (
    <div className="flex flex-col items-center justify-center gap-3 w-full h-full bg-background-higher text-foreground p-6 text-center">
      <div className="font-semibold text-base">
        {getLocalePhrase(language, Phrase.HevcUnsupportedTitle)}
      </div>
      <div className="text-sm max-w-md">
        {getLocalePhrase(language, Phrase.HevcUnsupportedBody)}
      </div>
      <Button onClick={onOpenSettings}>
        {getLocalePhrase(language, Phrase.HevcUnsupportedEnableButton)}
      </Button>
    </div>
  );
};

/**
 * The preview of the kill video, with the same controls as the main video
 * player. See usePreviewPlayer for how it plays.
 */
const KillVideoPreview = (props: KillVideoPreviewProps) => {
  const {
    state,
    player,
    language,
    getUrl,
    transcode,
    unsupported,
    onOpenSettings,
  } = props;

  const { segments } = state;
  const ready = transcode.allReady;

  // Callback refs, taken off the player so it's not mistaken for a ref.
  const { setVideo, setSingleAudio, setFullscreen, setMusic } = player;

  // Only re-render when the viewpoint on screen changes.
  const index = useClock(player.clock, (t) => getSegmentIndexAt(segments, t));
  const segment = segments[index];
  const singleIndex = getSingleAudioIndex(state);
  const singleAudio = singleIndex === -1 ? null : segments[singleIndex].video;

  const playable =
    segment &&
    !unsupported.some((rv) => rv.uniqueId === segment.video.uniqueId);

  return (
    <div
      ref={setFullscreen}
      className="flex flex-col w-full h-full min-h-0 bg-black rounded-md overflow-hidden border border-background-dark-gradient-to"
    >
      <div className="relative flex-1 min-h-0">
        {!ready && (
          <TranscodeOverlay progress={transcode.progress} language={language} />
        )}
        {ready && segment && !playable && (
          <HevcUnsupported
            language={language}
            onOpenSettings={onOpenSettings}
          />
        )}
        {ready && playable && (
          <video
            ref={setVideo}
            src={getUrl(segment.video)}
            className="w-full h-full object-contain cursor-pointer"
            onLoadedData={player.onVideoLoaded}
            onEnded={() => player.setPlaying(false)}
            onClick={player.togglePlaying}
            preload="auto"
          />
        )}
      </div>

      {ready && singleAudio && (
        <audio
          ref={setSingleAudio}
          src={getUrl(singleAudio)}
          preload="auto"
          onLoadedMetadata={player.resync}
        />
      )}

      {ready &&
        state.music.map((clip) => (
          <audio
            key={clip.id}
            ref={(el) => setMusic(clip.id, el)}
            src={clip.url}
            preload="auto"
            onLoadedMetadata={player.resync}
          />
        ))}

      <ControlBar>
        <PlayPauseButton
          playing={player.playing}
          onClick={player.togglePlaying}
        />
        <VolumeButton
          volume={player.volume}
          muted={player.muted}
          onClick={player.toggleMuted}
        />
        <VolumeSlider
          volume={player.volume}
          muted={player.muted}
          onChange={player.setVolume}
        />
        <PreviewProgress state={state} player={player} />
        <PreviewTime player={player} />
        <Separator className="mx-2" orientation="vertical" />
        <PlaybackRateButton
          rate={player.rate}
          onClick={() => player.cycleRate(true)}
          language={language}
        />
        <FullscreenButton
          onClick={player.toggleFullscreen}
          language={language}
        />
      </ControlBar>
    </div>
  );
};

export default KillVideoPreview;
