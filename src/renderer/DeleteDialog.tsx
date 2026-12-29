import { AppState, RendererVideo } from 'main/types';
import { getLocalePhrase } from 'localisation/translations';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from './components/Dialog/Dialog';
import { Button } from './components/Button/Button';
import { Tooltip } from './components/Tooltip/Tooltip';
import {
  Dispatch,
  ReactNode,
  SetStateAction,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { ColumnDef, useTable, stockFeatures } from '@tanstack/react-table';
import { Language, Phrase } from 'localisation/phrases';
import { getVideoGroup, getVideoGroupIds } from './rendererutils';
import {
  populateLockLabelCell,
  populatePlayerCell,
  populateStorageLabelCell,
} from './components/Tables/Cells';
import DialogVideoTable from './components/Tables/DialogVideoTable';
import { Check, Cloud, Film, HardDrive, LockKeyhole } from 'lucide-react';
import useVideoActions from './useVideoActions';
import CircularProgress from '@mui/material/CircularProgress';
import VideoActionError from './components/VideoActionError';
import DialogNotice from './components/DialogNotice/DialogNotice';

// The recordings in the target rows when the dialog opened, one ID list per
// row. Its identity also marks the dialog session.
type DeleteSession = {
  open: boolean;
  groups: Array<Array<string>>;
};

const byPlayerName = (a: RendererVideo, b: RendererVideo) => {
  const aName = a.player?._name ?? '';
  const bName = b.player?._name ?? '';
  return aName.localeCompare(bName);
};

type DeleteDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
  tooltip: string;
  targetVideoIds: Array<string>;
  language: Language;
  parentLookupMap: Map<string, RendererVideo>;
  setVideoState: Dispatch<SetStateAction<Array<RendererVideo>>>;
  appState: AppState;
};

const DeleteDialog = (props: DeleteDialogProps) => {
  const {
    open,
    onOpenChange,
    language,
    targetVideoIds,
    parentLookupMap,
    setVideoState,
    children,
    tooltip,
    appState,
  } = props;
  const { run, isPending } = useVideoActions(setVideoState, language);

  const { cloudStatus } = appState;
  const [rowSelection, setRowSelection] = useState({});
  const [failed, setFailed] = useState(false);
  const [session, setSession] = useState<DeleteSession>();
  const activeSession = useRef<DeleteSession>(undefined);

  // Take the targets when the dialog opens, and default to the first row being
  // selected. Done during render rather than in an effect so the user is free
  // to uncheck every row afterwards. The targets aren't followed while open: a
  // partial deletion can promote a surviving viewpoint to parent, or briefly
  // move the table selection, and the survivors must stay available to retry.
  if (!session || session.open !== open) {
    const first = getVideoGroup(targetVideoIds[0], parentLookupMap).sort(
      byPlayerName,
    )[0];

    setSession({
      open,
      groups: targetVideoIds.map((id) => getVideoGroupIds(id, parentLookupMap)),
    });

    setRowSelection(first ? { [first.uniqueId]: true } : {});
    setFailed(false);
  }

  useEffect(() => {
    activeSession.current = open ? session : undefined;
  }, [open, session]);

  // The recordings of each target row that still exist.
  const groups = useMemo(
    () =>
      (session?.groups ?? []).map((ids) =>
        ids.flatMap((id) =>
          getVideoGroup(id, parentLookupMap).filter((v) => v.uniqueId === id),
        ),
      ),
    [session, parentLookupMap],
  );

  const remaining = groups.flat();
  const showTable = groups.length === 1;

  useEffect(() => {
    // Close an open dialog once none of its recordings remain, for example
    // when another user has deleted them.
    if (open && session?.open && remaining.length === 0) {
      onOpenChange(false);
    }
  }, [onOpenChange, open, remaining.length, session]);

  const columns: ColumnDef<typeof stockFeatures, RendererVideo, unknown>[] = [
    {
      id: 'Select',
      accessorFn: (v) => v,
      cell: (ctx) => (
        <div className="flex justify-center items-center">
          <div className="relative flex w-4 h-4">
            <input
              type="checkbox"
              className="peer appearance-none w-4 h-4 m-0 rounded-sm border border-white/30 bg-transparent cursor-pointer checked:bg-primary checked:border-primary"
              checked={ctx.row.getIsSelected()}
              onChange={() => ctx.row.toggleSelected()}
              onClick={(event) => event.stopPropagation()}
            />
            <Check
              size={12}
              strokeWidth={3}
              className="absolute inset-0 m-auto hidden peer-checked:block pointer-events-none text-primary-foreground"
            />
          </div>
        </div>
      ),
    },
    {
      id: 'Name',
      accessorFn: (v) => v,
      cell: (ctx) => populatePlayerCell(ctx, language),
    },
    {
      id: 'Lock',
      accessorFn: (v) => v,
      cell: (ctx) => populateLockLabelCell(ctx, language),
    },
    {
      id: 'Storage',
      accessorFn: (v) => v,
      cell: (ctx) => populateStorageLabelCell(ctx, language),
    },
  ];

  const data = useMemo<Array<RendererVideo>>(
    () => (groups.length === 1 ? [...groups[0]].sort(byPlayerName) : []),
    [groups],
  );

  const table = useTable({
    columns,
    data,
    features: stockFeatures,
    getRowId: (row) => row.uniqueId,
    enableRowSelection: true,
    state: { rowSelection },
    onRowSelectionChange: setRowSelection,
  });

  const renderTable = () => (
    <DialogVideoTable
      rows={table.getRowModel().rows}
      colWidths={[36, 1, 1, undefined]}
      onRowClick={(row) => row.toggleSelected()}
      rowSelection={rowSelection}
    />
  );

  // A centred value with a small icon and label underneath. Zero values are
  // dimmed so the counts that matter stand out.
  const renderStatCard = (icon: ReactNode, value: number, label: string) => (
    <div className="flex flex-col items-center gap-1.5 min-w-0 rounded-sm border border-white/10 bg-secondary/15 px-2 py-2.5">
      <span
        className={`text-2xl font-semibold leading-none tabular-nums ${
          value > 0 ? 'text-foreground-lighter' : 'text-foreground'
        }`}
      >
        {value}
      </span>
      <div className="flex items-center justify-center gap-1.5 min-w-0 max-w-full text-xs text-foreground">
        <span className="shrink-0">{icon}</span>
        <span className="truncate">{label}</span>
      </div>
    </div>
  );

  const getWarningMessage = () => {
    const videos = getVideosToDelete();

    const locked = videos.filter((rv) => rv.isProtected);

    return (
      <>
        {/* With a single row the table and the delete button already show
            what will be deleted, so only summarise for multi-row deletes. */}
        {!showTable && (
          <div className="grid grid-cols-4 gap-2">
            {renderStatCard(
              <Film size={14} />,
              videos.length,
              getLocalePhrase(language, Phrase.DeleteVideos),
            )}
            {renderStatCard(
              <LockKeyhole size={14} />,
              locked.length,
              getLocalePhrase(language, Phrase.Locked),
            )}
            {renderStatCard(
              <HardDrive size={14} />,
              videos.filter((rv) => !rv.cloud).length,
              getLocalePhrase(language, Phrase.Disk),
            )}
            {renderStatCard(
              <Cloud size={14} />,
              videos.filter((rv) => rv.cloud).length,
              getLocalePhrase(language, Phrase.Cloud),
            )}
          </div>
        )}
        {locked.length > 0 && (
          <DialogNotice variant="warning" icon={<LockKeyhole size={16} />}>
            {getLocalePhrase(language, Phrase.DeleteSelectionContainsLocked)}
          </DialogNotice>
        )}
      </>
    );
  };

  const getVideosToDelete = () =>
    showTable
      ? table.getSelectedRowModel().rows.map((row) => row.original)
      : remaining;

  const doDelete = async () => {
    const started = session;
    const toDelete = getVideosToDelete();
    setFailed(false);

    // Report a failure in the dialog while it's open, with a toast otherwise.
    const succeeded = await run({ type: 'delete' }, toDelete, {
      notify: () => activeSession.current !== started,
    });

    // Leave a dialog alone that has since been closed or reopened, which may
    // be a different dialog by now.
    if (!succeeded || activeSession.current !== started) return;

    if (succeeded.length === toDelete.length) {
      onOpenChange(false);
    } else {
      setFailed(true);
    }
  };

  // Don't really expect this to happen as we don't allow the delete dialog to
  // open in the case of no permission, but there are edge cases like a user
  // opens the delete dialog and then an uploaded video is added while open.
  const { del } = cloudStatus;
  const noPermission = !del && getVideosToDelete().some((v) => v.cloud);
  const pending = isPending(remaining);
  const disabled = getVideosToDelete().length < 1 || noPermission || pending;

  // Keep the dialog open while deleting so its result can be shown.
  const handleOpenChange = (value: boolean) => {
    if (!value && pending) return;
    onOpenChange(value);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      {/* Only wrap the trigger. React events bubble through portals, so if the
          tooltip wrapped the dialog, interacting with it would open it. */}
      <Tooltip content={tooltip}>
        <div>
          <DialogTrigger asChild>{children}</DialogTrigger>
        </div>
      </Tooltip>
      <DialogContent className="max-w-[498px]">
        <DialogHeader>
          <DialogTitle>
            {getLocalePhrase(language, Phrase.DeleteButtonTooltip)}
          </DialogTitle>
          <DialogDescription>
            {getLocalePhrase(language, Phrase.DeleteIsPermanent)}
            {!showTable &&
              ` ${getLocalePhrase(language, Phrase.DeleteSelectionIncludes)}`}
          </DialogDescription>
        </DialogHeader>
        {showTable && renderTable()}
        {getWarningMessage()}
        {failed && <VideoActionError language={language} action="delete" />}
        <DialogFooter>
          {showTable && data.length > 1 && (
            <Button
              variant="ghost"
              className="sm:mr-auto"
              disabled={pending}
              onClick={() => table.toggleAllRowsSelected()}
            >
              {getLocalePhrase(language, Phrase.ToggleAll)}
            </Button>
          )}
          <DialogClose asChild>
            <Button variant="ghost" disabled={pending}>
              {getLocalePhrase(language, Phrase.Close)}
            </Button>
          </DialogClose>
          <Button variant="destructive" onClick={doDelete} disabled={disabled}>
            {pending ? (
              <CircularProgress color="inherit" size={18} />
            ) : (
              <>
                {getLocalePhrase(language, Phrase.DeleteButtonTooltip)} (
                {getVideosToDelete().length})
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default DeleteDialog;
