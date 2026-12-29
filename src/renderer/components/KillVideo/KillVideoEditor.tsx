import { RendererVideo } from 'main/types';
import { getLocalePhrase } from 'localisation/translations';
import { DialogClose } from '../Dialog/Dialog';
import { Button } from '../Button/Button';
import { Language, Phrase } from 'localisation/phrases';
import React, { useEffect, useEffectEvent, useRef, useState } from 'react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../Select/Select';
import { Tooltip } from '../Tooltip/Tooltip';
import { cn } from '../utils';
import { Gauge, Headphones, Monitor } from 'lucide-react';
import { obsResolutions } from 'main/constants';
import { toast } from '../Toast/useToast';
import {
  canRemoveSegment,
  duplicateSegment,
  EditorState,
  getClipLength,
  getInitialState,
  getSegmentPlayers,
  getSingleAudioIndex,
  isSingleAudio,
  MusicClip,
  placeNewClip,
  removeSegment,
  Resolution,
  Selection,
  toKillVideoAudio,
} from './editor';
import { useHistory } from './useHistory';
import { toMediaUrl, usePreviewPlayer } from './usePreviewPlayer';
import { loadMusicFile } from './waveforms';
import KillVideoPreview from './KillVideoPreview';
import KillVideoTimeline, { TimeAtPoint } from './KillVideoTimeline';
import { getClassColor, getSpecIcon } from './trackUtils';
import { isHevcEncoder } from '../../rendererutils';
import { useLinuxTranscodedSources } from '../../useLinuxTranscodedSources';

const ipc = window.electron.ipcRenderer;

interface IProps {
  sources: RendererVideo[];
  language: Language;
  isLinux: boolean;
  hevcTranscodeEnabled: boolean; // Linux only.
  onOpenSettings: () => void;
}

// A dropdown in the timeline toolbar, sized and styled like the ghost
// buttons beside it.
// The value isn't line clamped, as the trigger usually does: that makes it
// a -webkit-box, which drops an icon in the value below the text's centre.
const toolbarControl =
  'h-8 w-auto gap-1.5 px-2 border-transparent bg-transparent text-xs ' +
  'text-card-foreground hover:bg-card [&>span]:line-clamp-none';

interface ToolbarSelectProps {
  tooltip: string;
  icon?: React.ReactNode; // Left out when the options carry their own.
  value: string;
  options: { value: string; label: React.ReactNode }[];
  onChange: (value: string) => void;
}

/**
 * A dropdown styled as a toolbar button, to sit with undo and redo: an icon
 * and the current value, with what it is in a tooltip.
 */
const ToolbarSelect = (props: ToolbarSelectProps) => {
  const { tooltip, icon, value, options, onChange } = props;

  return (
    <Select value={value} onValueChange={onChange}>
      <Tooltip content={tooltip} interactiveTrigger>
        <SelectTrigger className={toolbarControl}>
          {icon}
          <SelectValue />
        </SelectTrigger>
      </Tooltip>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
};

// Keys pressed in these are theirs, not shortcuts. Range inputs are left
// out: they're the preview's sliders, which take focus when clicked but
// leave their keys to the shortcuts, as in the main player.
const ownsKeys =
  'input:not([type="range"]), textarea, [contenteditable="true"], ' +
  '[role="combobox"], [role="listbox"], [role="option"], [role="menu"]';

// A slider, like a track's volume, only owns the keys that move it.
const sliderKeys = [
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'Home',
  'End',
  'PageUp',
  'PageDown',
];

/**
 * True if a drag event is carrying files from outside the app, rather than
 * something being dragged around the timeline.
 */
const isFileDrag = (e: React.DragEvent) =>
  e.dataTransfer.types.includes('Files');

/**
 * The kill video creator: arrange viewpoints of a fight, add music, preview
 * the result and render it. Mounted each time the dialog opens, so it
 * starts afresh every time.
 */
const KillVideoEditor = (props: IProps) => {
  const {
    sources: initialSources,
    language,
    isLinux,
    hevcTranscodeEnabled,
    onOpenSettings,
  } = props;

  // Snapshot the viewpoints on open. Another user in the guild changing the
  // video list mustn't reset the editor.
  const [sources] = useState(initialSources);

  const history = useHistory<EditorState>(() => getInitialState(sources));
  const { state, apply, undo, redo } = history;
  const [selection, setSelection] = useState<Selection>(null);
  const [fileDragOver, setFileDragOver] = useState(false);

  // Chromium can't play HEVC on Linux, so preview transcoded copies. The
  // render still uses the originals.
  const hevcSources = isLinux
    ? sources.filter((rv) => isHevcEncoder(rv.encoder))
    : [];

  const transcode = useLinuxTranscodedSources(
    hevcTranscodeEnabled
      ? hevcSources.map((rv) => ({
          source: rv.videoSource,
          cacheKey: rv.uniqueId,
          isHevc: true,
        }))
      : [],
  );

  const getUrl = (video: RendererVideo) => {
    const index = hevcSources.findIndex((rv) => rv.uniqueId === video.uniqueId);
    return transcode.srcs[index] ?? toMediaUrl(video);
  };

  const player = usePreviewPlayer(state, getUrl);
  const timeAtPointRef = useRef<TimeAtPoint | null>(null);

  // Object URLs of dropped music, for the preview. Released when the editor
  // closes, not when a clip is removed, as undo can bring it back.
  const [musicUrls] = useState(() => new Set<string>());

  useEffect(
    () => () => {
      musicUrls.forEach((url) => URL.revokeObjectURL(url));
      musicUrls.clear();
    },
    [musicUrls],
  );

  const singleAudioMissing =
    isSingleAudio(state) && getSingleAudioIndex(state) === -1;

  const createKillVideo = () => {
    const { width, height } = obsResolutions[state.resolution];

    ipc.createKillVideo(
      width,
      height,
      parseInt(state.fps, 10),
      state.segments,
      toKillVideoAudio(state),
    );
  };

  /**
   * Add dropped audio files as music: at the point they were dropped on
   * the timeline (or the playhead if they missed it), one after another.
   */
  const addMusic = async (files: File[], time: number) => {
    const loaded = await Promise.all(files.map(loadMusicFile));
    const clips = loaded.filter((clip): clip is MusicClip => clip !== null);

    if (clips.length < loaded.length) {
      toast({
        title: getLocalePhrase(language, Phrase.KillVideoMusicInvalid),
        variant: 'destructive',
        duration: 5000,
      });
    }

    if (clips.length < 1) return;
    clips.forEach((clip) => musicUrls.add(clip.url));

    apply((s) => {
      let music = s.music;
      let cursor = time;

      clips.forEach((clip) => {
        const length = getClipLength(clip);
        const start = placeNewClip(cursor, length, music);
        music = [...music, { ...clip, start }];
        cursor = start + length;
      });

      return { ...s, music };
    });

    setSelection({ kind: 'music', id: clips[clips.length - 1].id });
  };

  const handleDragOver = (e: React.DragEvent) => {
    if (!isFileDrag(e)) return;
    // Without this, a drop would make Electron navigate to the file.
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    setFileDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setFileDragOver(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    if (!isFileDrag(e)) return;
    e.preventDefault();
    setFileDragOver(false);

    const time =
      timeAtPointRef.current?.(e.clientX, e.clientY) ?? player.clock.get();

    addMusic(Array.from(e.dataTransfer.files), Math.max(0, time));
  };

  const removeSelected = () => {
    if (!selection) return;

    if (selection.kind === 'segment') {
      if (!canRemoveSegment(state.segments)) return;

      apply((s) => ({
        ...s,
        segments: removeSegment(s.segments, selection.id),
      }));
    } else {
      apply((s) => ({
        ...s,
        music: s.music.filter((clip) => clip.id !== selection.id),
      }));
    }

    setSelection(null);
  };

  const duplicateSelected = () => {
    if (selection?.kind !== 'segment') return;
    // Nothing to splice with a lone viewpoint, the button is hidden too.
    if (state.segments.length < 2) return;

    apply((s) => ({
      ...s,
      segments: duplicateSegment(s.segments, selection.id),
    }));
  };

  // The editor and player shortcuts. The player ones match the main video
  // player's.
  const handleKeyDown = useEffectEvent((e: KeyboardEvent) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest?.(ownsKeys)) return;

    if (target?.closest?.('[role="slider"]') && sliderKeys.includes(e.key)) {
      return;
    }

    const ctrl = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();

    const handled = () => {
      e.preventDefault();
      e.stopPropagation();
    };

    if (ctrl) {
      if (key === 'z' && e.shiftKey) {
        handled();
        redo();
      } else if (key === 'z' || key === 'y') {
        handled();
        if (key === 'z') undo();
        else redo();
      } else if (key === 'd') {
        handled();
        duplicateSelected();
      }

      return;
    }

    if (e.altKey) return;
    const t = player.clock.get();
    const frame = 1 / 30; // Same assumption as the main player.

    if (e.key === 'Delete' || e.key === 'Backspace') {
      handled();
      removeSelected();
    } else if (key === 'k' || e.key === ' ') {
      handled();
      if (!e.repeat) player.togglePlaying();
    } else if (key === 'j' || e.key === 'ArrowLeft') {
      handled();
      player.seek(t - 5);
    } else if (key === 'l' || e.key === 'ArrowRight') {
      handled();
      player.seek(t + 5);
    } else if (e.key === '.') {
      handled();
      player.seek(t + frame);
    } else if (e.key === ',') {
      handled();
      player.seek(t - frame);
    } else if (e.key === 'Home') {
      handled();
      player.seek(0);
    } else if (e.key === 'End') {
      handled();
      player.seek(player.duration);
    } else if (e.key === '>') {
      handled();
      player.cycleRate(true);
    } else if (e.key === '<') {
      handled();
      player.cycleRate(false);
    } else if (key === 'm') {
      handled();
      player.toggleMuted();
    } else if (key === 'f') {
      handled();
      player.toggleFullscreen();
    }
  });

  useEffect(() => {
    const listener = (e: KeyboardEvent) => handleKeyDown(e);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);

  const resetAll = (event: React.MouseEvent<HTMLElement>) => {
    event.stopPropagation();
    // One undo step, so a mistaken reset can be undone.
    apply(() => getInitialState(sources));
    setSelection(null);
    player.seek(0);
  };

  const resolutionOptions = Object.keys(obsResolutions).map((r) => ({
    value: r,
    label: r.replace('x', '×'),
  }));

  // Our select component only accepts strings annoyingly.
  const fpsOptions = ['10', '20', '30', '60'].map((f) => ({
    value: f,
    label: `${f} fps`,
  }));

  // Each player in their class colour, with their spec icon, as on the
  // timeline. The trigger shows the chosen one the same way.
  const playerOptions = getSegmentPlayers(state.segments).map((name) => {
    const { video } = state.segments.find(
      (seg) => (seg.video.player?._name || seg.video.videoName) === name,
    )!;

    return {
      value: name,
      label: (
        <span className="flex items-center gap-1.5">
          <img
            src={getSpecIcon(video)}
            alt=""
            className="w-5 h-5 rounded-sm border border-black object-cover"
          />
          <span
            className="font-semibold"
            style={{ color: getClassColor(video) }}
          >
            {name}
          </span>
        </span>
      ),
    };
  });

  const settings = (
    <>
      <ToolbarSelect
        tooltip={getLocalePhrase(language, Phrase.KillVideoResolutionLabel)}
        icon={<Monitor size={16} />}
        value={state.resolution}
        options={resolutionOptions}
        onChange={(value) =>
          apply((s) => ({ ...s, resolution: value as Resolution }))
        }
      />
      <ToolbarSelect
        tooltip={getLocalePhrase(language, Phrase.FPSLabel)}
        icon={<Gauge size={16} />}
        value={state.fps}
        options={fpsOptions}
        onChange={(fps) => apply((s) => ({ ...s, fps }))}
      />
      {playerOptions.length > 1 && (
        <Tooltip
          content={getLocalePhrase(
            language,
            Phrase.KillVideoSingleAudioTrackTooltip,
          )}
        >
          <Button
            variant="ghost"
            size="xs"
            aria-pressed={state.singleAudio}
            // Shown pressed while it's on.
            className={cn(
              'gap-1.5',
              state.singleAudio && 'bg-card text-foreground-lighter',
            )}
            onClick={() =>
              apply((s) => ({ ...s, singleAudio: !s.singleAudio }))
            }
          >
            <Headphones size={16} />
            {getLocalePhrase(language, Phrase.KillVideoSingleAudioTrackLabel)}
          </Button>
        </Tooltip>
      )}
      {isSingleAudio(state) && (
        <ToolbarSelect
          tooltip={getLocalePhrase(
            language,
            Phrase.KillVideoSingleAudioTrackLabel,
          )}
          value={state.singleAudioPlayer}
          options={playerOptions}
          onChange={(value) =>
            apply((s) => ({ ...s, singleAudioPlayer: value }))
          }
        />
      )}
    </>
  );

  // Laid out to fit the dialog without scrolling: the preview takes what
  // height is left after the timeline and buttons.
  return (
    <div
      className="flex flex-col gap-3 flex-1 min-h-0 min-w-0"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <div className="flex-1 min-h-0">
        <KillVideoPreview
          state={state}
          player={player}
          language={language}
          getUrl={getUrl}
          transcode={transcode}
          unsupported={hevcTranscodeEnabled ? [] : hevcSources}
          onOpenSettings={onOpenSettings}
        />
      </div>

      <KillVideoTimeline
        state={state}
        apply={apply}
        preview={history.preview}
        commit={history.commit}
        undo={undo}
        redo={redo}
        canUndo={history.canUndo}
        canRedo={history.canRedo}
        player={player}
        selection={selection}
        setSelection={setSelection}
        fileDragOver={fileDragOver}
        timeAtPointRef={timeAtPointRef}
        settings={settings}
        language={language}
      />

      <div className="flex items-center justify-end gap-2 flex-shrink-0">
        <DialogClose asChild>
          <Button variant="ghost">
            {getLocalePhrase(language, Phrase.CancelTooltip)}
          </Button>
        </DialogClose>
        <Button onClick={resetAll} variant="ghost">
          {getLocalePhrase(language, Phrase.Reset)}
        </Button>
        <DialogClose asChild>
          <Button
            onClick={() => createKillVideo()}
            type="submit"
            disabled={singleAudioMissing}
          >
            {getLocalePhrase(language, Phrase.Render)}
          </Button>
        </DialogClose>
      </div>
    </div>
  );
};

export default KillVideoEditor;
