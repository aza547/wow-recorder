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
import {
  ColumnDef,
  flexRender,
  useTable,
  stockFeatures,
} from '@tanstack/react-table';
import { Language, Phrase } from 'localisation/phrases';
import { ScrollArea } from './components/ScrollArea/ScrollArea';
import { getVideoGroup } from './rendererutils';
import {
  populateLockCell,
  populatePlayerCell,
  populateStorageCell,
} from './components/Tables/Cells';
import { isEqual } from 'lodash';
import { Check, Cloud, Film, HardDrive, LockKeyhole } from 'lucide-react';

const ipc = window.electron.ipcRenderer;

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

  const { cloudStatus } = appState;
  const [rowSelection, setRowSelection] = useState({});

  const previousOpen = useRef(open);
  const previousParentIds = useRef(targetVideoIds);

  useEffect(() => {
    // Close an open dialog if any of the parent video has been deleted by
    // another user. That should be rare enough that this isn't too annoying.
    if (
      open &&
      previousOpen.current &&
      !isEqual(previousParentIds.current, targetVideoIds)
    ) {
      onOpenChange(false);
    }

    previousParentIds.current = targetVideoIds;
    previousOpen.current = open;
  }, [onOpenChange, open, targetVideoIds]);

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
      id: 'Lock',
      accessorFn: (v) => v,
      cell: (ctx) => (
        <div className="flex items-center gap-2 pr-4 text-sm">
          {populateLockCell(ctx)}
          <span className="text-white/40">
            {getLocalePhrase(
              language,
              ctx.row.original.isProtected ? Phrase.Locked : Phrase.Unlocked,
            )}
          </span>
        </div>
      ),
    },
    {
      id: 'Storage',
      accessorFn: (v) => v,
      cell: (ctx) => (
        <div className="flex items-center gap-2 pr-4 text-sm">
          {populateStorageCell(ctx)}
          <span className="text-white/40">
            {getLocalePhrase(
              language,
              ctx.row.original.cloud ? Phrase.Cloud : Phrase.Disk,
            )}
          </span>
        </div>
      ),
    },
    {
      id: 'Name',
      accessorFn: (v) => v,
      cell: (ctx) => populatePlayerCell(ctx, language),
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
  // row data changes. Done during render rather than in an effect so the user
  // is free to uncheck every row afterwards.
  const [selectionKey, setSelectionKey] = useState<{
    data: Array<RendererVideo>;
    open: boolean;
  }>();

  if (selectionKey?.data !== data || selectionKey?.open !== open) {
    setSelectionKey({ data, open });
    setRowSelection(data.length > 0 ? { [data[0].uniqueId]: true } : {});
  }

  const renderTable = () => {
    const { rows } = table.getRowModel();

    return (
      <div className="w-full">
        <div className="rounded-sm border border-white/10 overflow-hidden">
          <ScrollArea
            withScrollIndicators={false}
            className="flex flex-col max-h-[300px] w-full"
          >
            <div>
              <table className="table-auto w-full border-separate border-spacing-y-0 overflow-hidden rounded-sm">
                <colgroup>
                  <col style={{ width: 36 }} />
                  <col style={{ width: 1 }} />
                  <col style={{ width: 1 }} />
                  <col />
                </colgroup>
                <tbody>
                  {rows.map((row, idx) => (
                    <tr
                      key={row.id}
                      className={
                        'cursor-pointer hover:bg-secondary/80 ' +
                        (idx % 2 === 0 ? 'bg-secondary/15' : 'bg-secondary/40')
                      }
                      onClick={() => row.toggleSelected()}
                    >
                      {row.getVisibleCells().map((cell) => (
                        <td
                          key={cell.id}
                          className="relative h-[36px] whitespace-nowrap last:!pl-1 last:pr-6 [&:not(:first-child)]:pl-3 [&:not(:first-child)]:before:absolute [&:not(:first-child)]:before:left-0 [&:not(:first-child)]:before:inset-y-[8px] [&:not(:first-child)]:before:w-px [&:not(:first-child)]:before:bg-white/10 [&:not(:first-child)]:before:content-['']"
                        >
                          {flexRender(
                            cell.column.columnDef.cell,
                            cell.getContext(),
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </ScrollArea>
        </div>
      </div>
    );
  };

  const statCardClass =
    'flex items-center gap-2 min-w-0 rounded-sm border border-white/10 bg-secondary/15 px-2 py-3';

  const renderStatCard = (icon: ReactNode, value: number, label: string) => (
    <div className={statCardClass}>
      <div className="flex items-center justify-center shrink-0 w-8 h-8 rounded-sm bg-white/5 text-foreground-lighter">
        {icon}
      </div>
      <div className="flex flex-col min-w-0">
        <span className="text-xl font-semibold leading-none text-foreground">
          {value}
        </span>
        <span className="mt-1 text-xs text-foreground-lighter truncate">
          {label}
        </span>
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
              <Film size={16} />,
              videos.length,
              getLocalePhrase(language, Phrase.DeleteVideos),
            )}
            {renderStatCard(
              <LockKeyhole size={16} />,
              locked.length,
              getLocalePhrase(language, Phrase.Locked),
            )}
            {renderStatCard(
              <HardDrive size={16} />,
              videos.filter((rv) => !rv.cloud).length,
              getLocalePhrase(language, Phrase.Disk),
            )}
            {renderStatCard(
              <Cloud size={16} />,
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

  const doDelete = () => {
    const toDelete = getVideosToDelete();

    const toDeleteDisk = toDelete.filter((rv) => !rv.cloud);
    const toDeleteCloud = toDelete.filter((rv) => rv.cloud);

    ipc.sendMessage('deleteVideosDisk', toDeleteDisk);
    ipc.sendMessage('deleteVideosCloud', toDeleteCloud);

    setVideoState((prev) => {
      return [...prev].filter((rv) => {
        return !toDelete.find((v) => v.uniqueId === rv.uniqueId);
      });
    });

    onOpenChange(false);
  };

  // Don't really expect this to happen as we don't allow the delete dialog to
  // open in the case of no permission, but there are edge cases like a user
  // opens the delete dialog and then an uploaded video is added while open.
  const { del } = cloudStatus;
  const noPermission = !del && getVideosToDelete().some((v) => v.cloud);
  const disabled = getVideosToDelete().length < 1 || noPermission;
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
            {getLocalePhrase(language, Phrase.DeleteButtonTooltip)} (
            {getVideosToDelete().length})
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default DeleteDialog;
