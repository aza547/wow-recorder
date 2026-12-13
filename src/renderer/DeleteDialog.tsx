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
import { isEqual } from 'lodash';
import { Check, Cloud, Film, HardDrive, LockKeyhole } from 'lucide-react';
import useVideoActions from './useVideoActions';
import CircularProgress from '@mui/material/CircularProgress';

type DeleteDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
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
    appState,
  } = props;
  const { run, isPending } = useVideoActions(setVideoState, language);

  const { cloudStatus } = appState;
  const [rowSelection, setRowSelection] = useState({});

  const previousOpen = useRef(open);
  const previousMemberIds = useRef<Array<string>>([]);

  // Tracks the current dialog session, so a delete that completes after the
  // user has closed (and possibly reopened) the dialog doesn't close it.
  const session = useRef(0);

  useEffect(() => {
    // Keep remaining targets after a partial deletion, but close if the
    // selection moves to another recording. Compare against every member of
    // the previous groups, not just their parents: if a parent is deleted but
    // a copy of it isn't, the survivor becomes the parent with a new ID and
    // should stay in the dialog for a retry.
    if (
      open &&
      previousOpen.current &&
      (targetVideoIds.length === 0 ||
        targetVideoIds.some((id) => !previousMemberIds.current.includes(id)))
    ) {
      onOpenChange(false);
    }

    if (open !== previousOpen.current) {
      session.current += 1;
    }

    previousMemberIds.current = targetVideoIds.flatMap((id) =>
      getVideoGroupIds(id, parentLookupMap),
    );

    previousOpen.current = open;
  }, [onOpenChange, open, parentLookupMap, targetVideoIds]);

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

  const data = useMemo<Array<RendererVideo>>(() => {
    const group = getVideoGroup(targetVideoIds[0], parentLookupMap);

    group.sort((a, b) => {
      const aName = a.player?._name ?? '';
      const bName = b.player?._name ?? '';
      return aName.localeCompare(bName);
    });

    return group;
  }, [targetVideoIds, parentLookupMap]);

  const table = useTable({
    columns,
    data,
    features: stockFeatures,
    getRowId: (row) => row.uniqueId,
    enableRowSelection: true,
    state: { rowSelection },
    onRowSelectionChange: setRowSelection,
  });

  // Default to the first row being selected whenever the dialog opens or the
  // target videos change. Done during render rather than in an effect so the
  // user is free to uncheck every row afterwards. Keyed on the target IDs by
  // value rather than on data, which gets a new identity on any unrelated
  // video state update and would otherwise wipe the user's selection.
  const [selectionKey, setSelectionKey] = useState<{
    targetVideoIds: Array<string>;
    open: boolean;
  }>();

  if (
    !selectionKey ||
    selectionKey.open !== open ||
    !isEqual(selectionKey.targetVideoIds, targetVideoIds)
  ) {
    setSelectionKey({ targetVideoIds, open });
    setRowSelection(data.length > 0 ? { [data[0].uniqueId]: true } : {});
  }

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
          <div className="flex items-start gap-2 rounded-sm border border-error-border bg-[hsla(0,70%,35%,0.15)] px-3 py-2 text-sm text-error-text">
            <LockKeyhole size={16} className="shrink-0 mt-[2px]" />
            <p>
              {getLocalePhrase(language, Phrase.DeleteSelectionContainsLocked)}
            </p>
          </div>
        )}
      </>
    );
  };

  const getVideosToDelete = () => {
    const multipleParentRowsSelected = targetVideoIds.length > 1;

    const toDelete = multipleParentRowsSelected
      ? targetVideoIds.flatMap((uniqueId) =>
          getVideoGroup(uniqueId, parentLookupMap),
        )
      : table.getSelectedRowModel().rows.map((row) => row.original);

    return toDelete;
  };

  const doDelete = async () => {
    const toDelete = getVideosToDelete();
    const startSession = session.current;
    const succeeded = await run({ type: 'delete' }, toDelete);

    // The user may have closed the dialog while this was in flight, and opened
    // another since. Only close the dialog this delete was started from.
    const sameSession = session.current === startSession;

    if (sameSession && succeeded.length === toDelete.length) {
      onOpenChange(false);
    }
  };

  // Don't really expect this to happen as we don't allow the delete dialog to
  // open in the case of no permission, but there are edge cases like a user
  // opens the delete dialog and then an uploaded video is added while open.
  const { del } = cloudStatus;
  const noPermission = !del && getVideosToDelete().some((v) => v.cloud);
  const pending = isPending(getVideosToDelete());
  const disabled = getVideosToDelete().length < 1 || noPermission || pending;
  const showTable = targetVideoIds.length === 1;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>{children}</DialogTrigger>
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
        <DialogFooter>
          {showTable && data.length > 1 && (
            <Button
              variant="ghost"
              className="sm:mr-auto"
              onClick={() => table.toggleAllRowsSelected()}
            >
              {getLocalePhrase(language, Phrase.ToggleAll)}
            </Button>
          )}
          <DialogClose asChild>
            <Button variant="ghost">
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
