import { CloudStatus, RendererVideo } from 'main/types';
import { Dispatch, SetStateAction, useEffect, useMemo, useRef } from 'react';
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
import { ColumnDef, stockFeatures, useTable } from '@tanstack/react-table';
import { getVideoGroup, lockVideos, stopPropagation } from './rendererutils';
import { getLocalePhrase } from 'localisation/translations';
import LockButton from './components/Tables/LockButton';
import {
  populatePlayerCell,
  populateStorageLabelCell,
} from './components/Tables/Cells';
import DialogVideoTable from './components/Tables/DialogVideoTable';
import { Tooltip } from './components/Tooltip/Tooltip';

interface IProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  targetVideoId: string | null;
  parentLookupMap: Map<string, RendererVideo>;
  setVideoState: Dispatch<SetStateAction<Array<RendererVideo>>>;
  language: Language;
  cloudStatus: CloudStatus;
}

export default function LockDialog(props: IProps) {
  const {
    open,
    onOpenChange,
    targetVideoId,
    parentLookupMap,
    setVideoState,
    language,
    cloudStatus,
  } = props;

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
  }, [onOpenChange, open, parentLookupMap, targetVideoId]);

  const columns: ColumnDef<typeof stockFeatures, RendererVideo, unknown>[] = [
    {
      id: 'Lock',
      accessorFn: (v) => v,
      cell: (ctx) => (
        // Pull the button left so its icon lines up with the cell padding.
        <div className="flex items-center gap-1 -ml-2 pr-4 text-sm">
          <LockButton
            video={ctx.row.original}
            language={language}
            cloudStatus={cloudStatus}
            setVideoState={setVideoState}
          />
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
      cell: (ctx) => populateStorageLabelCell(ctx, language),
    },
    {
      id: 'Name',
      accessorFn: (v) => v,
      cell: (ctx) => populatePlayerCell(ctx, language),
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

  const table = useTable({
    columns,
    data,
    features: stockFeatures,
    getRowId: (row) => row.uniqueId,
  });

  const renderTable = () => (
    <DialogVideoTable
      rows={table.getRowModel().rows}
      colWidths={[1, 1, undefined]}
    />
  );

  const renderLockAllButton = () => {
    const actionIsLock = data.some((v) => !v.isProtected);
    const includesCloud = data.some((v) => v.cloud);

    const label = actionIsLock
      ? getLocalePhrase(language, Phrase.LockAll)
      : getLocalePhrase(language, Phrase.UnlockAll);

    const { write, del } = cloudStatus;
    let permission = true;

    if (includesCloud && actionIsLock) {
      permission = write;
    } else if (includesCloud && !actionIsLock) {
      permission = write && del;
    }

    const button = (
      <Button
        disabled={!permission}
        onClick={(event) => {
          stopPropagation(event);
          lockVideos(data, actionIsLock, setVideoState);
        }}
      >
        {label}
      </Button>
    );

    if (!permission) {
      return (
        <Tooltip content={getLocalePhrase(language, Phrase.GuildNoPermission)}>
          <div>{button}</div>
        </Tooltip>
      );
    }

    return button;
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[498px]">
        <DialogHeader>
          <DialogTitle>{getLocalePhrase(language, Phrase.Lock)}</DialogTitle>
          <DialogDescription>
            {getLocalePhrase(language, Phrase.LockedDescription)}
          </DialogDescription>
        </DialogHeader>
        {renderTable()}
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="ghost">
              {getLocalePhrase(language, Phrase.Close)}
            </Button>
          </DialogClose>
          {renderLockAllButton()}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
