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
import Label from '../Label/Label';
import Switch from '../Switch/Switch';
import { Tooltip } from '../Tooltip/Tooltip';
import { Info } from 'lucide-react';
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
  MusicClip,
  placeNewClip,
  removeSegment,
  Resolution,
  Selection,
  toKillVideoAudio,
} from './editor';
import { useHistory } from './useHistory';
import { usePreviewPlayer } from './usePreviewPlayer';
import { loadMusicFile } from './waveforms';
import KillVideoPreview from './KillVideoPreview';
import KillVideoTimeline, { TimeAtPoint } from './KillVideoTimeline';

const ipc = window.electron.ipcRenderer;

interface IProps {
  sources: RendererVideo[];
  language: Language;
}

// Keys pressed in these are theirs, not shortcuts.
const ownsKeys =
  'input, textarea, [contenteditable="true"], [role="combobox"], ' +
  '[role="listbox"], [role="option"], [role="slider"], [role="menu"]';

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
  const { sources: initialSources, language } = props;

  // Snapshot the viewpoints on open. Another user in the guild changing the
  // video list mustn't reset the editor.
  const [sources] = useState(initialSources);

  const history = useHistory<EditorState>(() => getInitialState(sources));
  const { state, apply, undo, redo } = history;
  const [selection, setSelection] = useState<Selection>(null);
  const [fileDragOver, setFileDragOver] = useState(false);
  const player = usePreviewPlayer(state);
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
    state.singleAudio && getSingleAudioIndex(state) === -1;

  const createKillVideo = () => {
    const { width, height } = obsResolutions[state.resolution];

    ipc.createKillVideo(
      width,
      height,
      parseInt(state.fps, 10),
      state.segments,
      getSingleAudioIndex(state),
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

  /**
   * A render setting in the timeline toolbar: its label, then its value
   * beside it.
   */
  const renderSetting = (label: string, control: React.ReactNode) => (
    <div className="flex items-center gap-2">
      <Label className="whitespace-nowrap mb-0">{label}</Label>
      {control}
    </div>
  );

  const getFpsSelect = () => {
    // Our select component only accepts strings annoyingly.
    const options = ['10', '20', '30', '60'];

    return renderSetting(
      getLocalePhrase(language, Phrase.FPSLabel),
      <Select
        value={state.fps}
        onValueChange={(fps) => apply((s) => ({ ...s, fps }))}
      >
        <SelectTrigger className="w-20 h-9">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option} value={option}>
              {option}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>,
    );
  };

  const getResolutionSelect = () => {
    const options = Object.keys(obsResolutions);

    return renderSetting(
      getLocalePhrase(language, Phrase.KillVideoResolutionLabel),
      <Select
        value={state.resolution}
        onValueChange={(value) =>
          apply((s) => ({ ...s, resolution: value as Resolution }))
        }
      >
        <SelectTrigger className="w-36 h-9">
          <SelectValue
            placeholder={getLocalePhrase(language, Phrase.SelectResolution)}
          />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option} value={option}>
              {option}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>,
    );
  };

  const getSingleAudioSetting = () => {
    const players = getSegmentPlayers(state.segments);

    return renderSetting(
      getLocalePhrase(language, Phrase.KillVideoSingleAudioTrackLabel),
      <>
        <Switch
          checked={state.singleAudio}
          onCheckedChange={(checked) =>
            apply((s) => ({ ...s, singleAudio: checked }))
          }
        />
        {state.singleAudio && (
          <Select
            value={state.singleAudioPlayer}
            onValueChange={(value) =>
              apply((s) => ({ ...s, singleAudioPlayer: value }))
            }
          >
            <SelectTrigger className="w-40 h-9">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {players.map((name) => (
                <SelectItem key={name} value={name}>
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        <Tooltip
          content={getLocalePhrase(
            language,
            Phrase.KillVideoSingleAudioTrackTooltip,
          )}
        >
          <Info size={14} className="text-foreground-lighter flex-shrink-0" />
        </Tooltip>
      </>,
    );
  };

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
        <KillVideoPreview state={state} player={player} language={language} />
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
        settings={
          <>
            {getFpsSelect()}
            {getResolutionSelect()}
            {getSingleAudioSetting()}
          </>
        }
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
