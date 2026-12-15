import { CloudStatus, RendererVideo } from 'main/types';
import {
  Dispatch,
  SetStateAction,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { getLocalePhrase } from 'localisation/translations';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './components/Dialog/Dialog';
import { Button } from './components/Button/Button';
import { Language, Phrase } from 'localisation/phrases';
import { Textarea } from './components/TextArea/textarea';
import { ColumnDef, Row, stockFeatures, useTable } from '@tanstack/react-table';
import { getVideoGroup } from './rendererutils';
import CircularProgress from '@mui/material/CircularProgress/CircularProgress';
import {
  populatePlayerCell,
  populateStorageLabelCell,
} from './components/Tables/Cells';
import DialogVideoTable from './components/Tables/DialogVideoTable';
import VideoActionError from './components/VideoActionError';
import useVideoActions from './useVideoActions';

interface IProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  targetVideoId: string | null;
  parentLookupMap: Map<string, RendererVideo>;
  setVideoState: Dispatch<SetStateAction<Array<RendererVideo>>>;
  language: Language;
  cloudStatus: CloudStatus;
}

export default function TagDialog(props: IProps) {
  const {
    open,
    onOpenChange,
    parentLookupMap,
    setVideoState,
    language,
    targetVideoId,
    cloudStatus,
  } = props;
  const { run, isPending } = useVideoActions(setVideoState, language);

  const { write } = cloudStatus;
  const [rowSelection, setRowSelection] = useState({});
  const [innerTag, setInnerTag] = useState<string>('');
  const dirty = useRef(false);
  const [saveFailed, setSaveFailed] = useState(false);
  // Whether the text has been edited since the last failed save. Such an edit
  // is saved on close rather than discarded.
  const editedSinceFailure = useRef(false);
  const openRef = useRef(open);
  const debounceRef = useRef<NodeJS.Timeout | null>(null);
  const debounceStartRef = useRef<number | null>(null);
  const debounceTimer = 2000;
  const [debounceProgress, setDebounceProgress] = useState<number | null>(null);

  const previousOpen = useRef(open);
  const previousParentId = useRef(targetVideoId);

  useEffect(() => {
    const openButNotOpening = open && previousOpen.current;
    const group = getVideoGroup(targetVideoId, parentLookupMap);

    if (openButNotOpening && group.length < 1) {
      // Close an open dialog if:
      //   - The video has been deleted remotely by another user.
      //   - The video has been modified in a way that the filters exclude it.
      onOpenChange(false);
    }

    previousParentId.current = targetVideoId;
    previousOpen.current = open;
    openRef.current = open;
  }, [onOpenChange, open, parentLookupMap, targetVideoId]);

  // Failures are shown in the dialog while it's open.
  const notify = () => !openRef.current;

  const saveTag = async (video: RendererVideo, tag: string) => {
    const succeeded = await run({ type: 'tag', value: tag }, [video], {
      notify,
    });

    // Null means a save for this video is already in progress.
    if (!succeeded) return false;
    const saved = succeeded.includes(video.uniqueId);
    setSaveFailed(!saved);
    editedSinceFailure.current = false;
    if (saved) dirty.current = false;
    return saved;
  };

  const clearAllTags = async () => {
    if (debounceRef.current) {
      clearInterval(debounceRef.current);
      debounceRef.current = null;
    }

    setDebounceProgress(null);

    const videos = table.getRowModel().rows.map((r) => r.original);
    const selectedId = table.getSelectedRowModel().rows[0]?.id;
    const succeeded = await run({ type: 'tag', value: '' }, videos, {
      notify,
    });

    if (!succeeded) return;
    setSaveFailed(succeeded.length !== videos.length);
    editedSinceFailure.current = false;

    if (succeeded.includes(selectedId)) {
      setInnerTag('');
      dirty.current = false;
    }
  };

  // Save any edit to the selected video, resolving false if that failed.
  const saveCurrentTag = async () => {
    if (debounceRef.current) {
      clearInterval(debounceRef.current);
      debounceRef.current = null;
    }

    setDebounceProgress(null);
    const video = table.getSelectedRowModel().rows[0]?.original;
    return !dirty.current || !video || saveTag(video, innerTag);
  };

  // Drop an edit that couldn't be saved, restoring the video's current tag.
  const discardChanges = () => {
    if (debounceRef.current) clearInterval(debounceRef.current);
    debounceRef.current = null;
    setDebounceProgress(null);
    dirty.current = false;
    setSaveFailed(false);
    setInnerTag(table.getSelectedRowModel().rows[0]?.original.tag ?? '');
  };

  const columns: ColumnDef<typeof stockFeatures, RendererVideo, unknown>[] = [
    {
      id: 'Name',
      accessorFn: (v) => v,
      cell: (ctx) => populatePlayerCell(ctx, language),
    },
    {
      id: 'Storage',
      accessorFn: (v) => v,
      cell: (ctx) => populateStorageLabelCell(ctx, language),
    },
    {
      id: 'Tag',
      accessorFn: (v) => v,
      cell: (ctx) => {
        const { tag } = ctx.row.original;

        return (
          <div className="truncate text-sm">
            {tag || (
              <span className="text-white/40">
                {getLocalePhrase(language, Phrase.NoCustomTag)}
              </span>
            )}
          </div>
        );
      },
    },
  ];

  const data = useMemo<Array<RendererVideo>>(() => {
    const group = getVideoGroup(targetVideoId, parentLookupMap);

    group.sort((a, b) => {
      const aName = a.player?._name ?? '';
      const bName = b.player?._name ?? '';
      return aName.localeCompare(bName);
    });

    return group;
  }, [parentLookupMap, targetVideoId]);

  // Closing saves any edit first, and stays open with the edited text if that
  // fails. Once a save has failed, closing again without further edits
  // discards the edit instead.
  const handleOpenChange = async (value: boolean) => {
    if (isPending(data)) return;

    if (!value && saveFailed && !editedSinceFailure.current) {
      discardChanges();
    } else if (!value && !(await saveCurrentTag())) {
      return;
    }

    onOpenChange(value);
  };

  const table = useTable({
    columns,
    data,
    features: stockFeatures,
    getRowId: (row) => row.uniqueId,
    enableRowSelection: true,
    state: { rowSelection },
    onRowSelectionChange: setRowSelection,
  });

  useEffect(() => {
    const selectedRows = table.getSelectedRowModel().rows;

    if (selectedRows.length > 0) {
      return;
    }

    if (data.length > 0) {
      setRowSelection({ [data[0].uniqueId]: true });
      setInnerTag(data[0]?.tag ?? '');
      dirty.current = false;
      setSaveFailed(false);
    }
  }, [data, table]);

  const onRowClick = async (row: Row<typeof stockFeatures, RendererVideo>) => {
    if (row.getIsSelected() || isPending(data)) {
      return;
    }

    // Save any pending tag edit on the previous row before moving on. If that
    // fails, stay on the previous row so the user can retry or discard.
    if (!(await saveCurrentTag())) {
      return;
    }

    setRowSelection({ [row.id]: true });
    setInnerTag(row.original.tag ?? '');
  };

  const renderTable = () => (
    <DialogVideoTable
      rows={table.getRowModel().rows}
      colWidths={[1, 1, undefined]}
      onRowClick={onRowClick}
      isRowHighlighted={(row) => row.getIsSelected()}
      fillColumnId="Tag"
      rowSelection={rowSelection}
    />
  );

  const renderTextArea = () => {
    const selected = table.getSelectedRowModel().rows;
    let tooltip = getLocalePhrase(language, Phrase.TagButtonTooltip);
    const pending = isPending(selected.map((row) => row.original));
    let disabled = false;

    if (selected.length !== 1) {
      disabled = true;
    } else if (!write && selected[0].original.cloud) {
      disabled = true;
      tooltip = getLocalePhrase(language, Phrase.GuildNoPermission);
    }

    return (
      <div className="relative">
        <Textarea
          maxLength={1024}
          className="h-20 flex-1 resize-none rounded-sm border border-white/10
                    bg-secondary/15 px-3 py-2 text-sm scrollbar-thin
                    placeholder:text-white/40 focus-visible:ring-0
                    focus-visible:border-white/20"
          placeholder={tooltip}
          spellCheck={false}
          value={innerTag}
          disabled={disabled}
          // Read-only rather than disabled while saving, as disabling the
          // textarea drops its focus.
          readOnly={pending}
          onChange={(e) => {
            if (debounceRef.current) {
              clearInterval(debounceRef.current);
              debounceRef.current = null;
            }

            const tag = e.target.value;
            setInnerTag(tag);
            dirty.current = true;
            editedSinceFailure.current = true;
            const video = table.getSelectedRowModel().rows[0]?.original;

            if (!video) {
              return;
            }

            const startTime = Date.now();
            debounceStartRef.current = startTime;
            setDebounceProgress(0);

            debounceRef.current = setInterval(() => {
              const elapsed = Date.now() - startTime;
              const progress = (elapsed / debounceTimer) * 100;

              setDebounceProgress(progress);

              // Better UX to go a bit beyond 100% so that the user sees the
              // progress fill up completely before it disappears.
              if (progress < 125) {
                return;
              }

              if (debounceRef.current) {
                clearInterval(debounceRef.current);
                debounceRef.current = null;
              }

              debounceStartRef.current = null;
              setDebounceProgress(null);
              saveTag(video, tag);
            }, 100);
          }}
          onKeyDown={(e) => {
            // Need this to prevent "k" triggering video play/pause while
            // dialog is open and other similar things.
            e.stopPropagation();
          }}
        />
        {(pending || debounceProgress !== null) && (
          <div className="absolute right-2 top-2">
            <CircularProgress
              variant={pending ? 'indeterminate' : 'determinate'}
              color="inherit"
              value={Math.min(debounceProgress ?? 0, 100)}
              size={16}
            />
          </div>
        )}
      </div>
    );
  };

  const includesAnyCloud = table
    .getRowModel()
    .rows.some((r) => r.original.cloud);

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-[498px]">
        <DialogHeader>
          <DialogTitle>
            {getLocalePhrase(language, Phrase.TableHeaderTag)}
          </DialogTitle>
          <DialogDescription>
            {getLocalePhrase(language, Phrase.TagDescription)}
          </DialogDescription>
        </DialogHeader>
        {renderTable()}
        {renderTextArea()}
        {saveFailed && <VideoActionError language={language} action="tag" />}
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="ghost" disabled={isPending(data)}>
              {getLocalePhrase(language, Phrase.Close)}
            </Button>
          </DialogClose>
          <Button
            onClick={clearAllTags}
            disabled={(includesAnyCloud && !write) || isPending(data)}
          >
            {getLocalePhrase(language, Phrase.ClearAll)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
