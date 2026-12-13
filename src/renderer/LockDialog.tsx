import { CloudStatus, RendererVideo } from 'main/types';
import {
  Dispatch,
  SetStateAction,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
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
import { getVideoGroup, stopPropagation } from './rendererutils';
import useVideoActions from './useVideoActions';
import CircularProgress from '@mui/material/CircularProgress';
import { getLocalePhrase } from 'localisation/translations';
import {
  populateLockLabelCell,
  populatePlayerCell,
  populateStorageLabelCell,
} from './components/Tables/Cells';
import DialogVideoTable from './components/Tables/DialogVideoTable';
import { Tooltip } from './components/Tooltip/Tooltip';
import { LockKeyhole, LockOpen } from 'lucide-react';
import VideoActionError from './components/VideoActionError';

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
  const { run, isPending } = useVideoActions(setVideoState, language);

  // Failures are shown in the dialog while it's open, and cleared each time
  // it opens.
  const [failed, setFailed] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  const openRef = useRef(open);

  // Counts dialog sessions, so a result that arrives after the dialog was
  // closed or reopened (perhaps for another video) isn't shown in it.
  const sessionRef = useRef(0);

  if (open !== wasOpen) {
    setWasOpen(open);
    setFailed(false);
  }

  useEffect(() => {
    openRef.current = open;
    sessionRef.current += 1;
  }, [open]);

  const lock = async (videos: RendererVideo[], value: boolean) => {
    setFailed(false);
    const started = sessionRef.current;
    const isSameSession = () =>
      openRef.current && sessionRef.current === started;

    const succeeded = await run({ type: 'protect', value }, videos, {
      notify: () => !isSameSession(),
    });

    if (succeeded && succeeded.length !== videos.length && isSameSession()) {
      setFailed(true);
    }
  };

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

  const renderLockAction = (video: RendererVideo) => {
    const { write, del } = cloudStatus;
    const { isProtected, cloud } = video;

    // Same rules as the lock button in the main table.
    const noPermission = (!write && cloud) || (!del && cloud && isProtected);
    const pending = isPending([video]);

    const button = (
      <Button
        variant="ghost"
        size="xs"
        disabled={noPermission || pending}
        onClick={(event) => {
          stopPropagation(event);
          lock([video], !isProtected);
        }}
      >
        {pending ? (
          <CircularProgress color="inherit" size={18} />
        ) : isProtected ? (
          <LockOpen size={18} />
        ) : (
          <LockKeyhole size={18} />
        )}
      </Button>
    );

    // The icon shows the action, so name it in the tooltip too.
    const tooltip = noPermission
      ? getLocalePhrase(language, Phrase.GuildNoPermission)
      : getLocalePhrase(language, isProtected ? Phrase.Unlock : Phrase.Lock);

    return (
      <Tooltip content={tooltip}>
        <div>{button}</div>
      </Tooltip>
    );
  };

  const columns: ColumnDef<typeof stockFeatures, RendererVideo, unknown>[] = [
    {
      id: 'Action',
      accessorFn: (v) => v,
      cell: (ctx) => (
        <div className="pr-2">{renderLockAction(ctx.row.original)}</div>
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
      colWidths={[1, 1, 1, undefined]}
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
        className="gap-2"
        disabled={!permission || isPending(data)}
        onClick={(event) => {
          stopPropagation(event);
          lock(data, actionIsLock);
        }}
      >
        {isPending(data) ? (
          <CircularProgress color="inherit" size={16} />
        ) : actionIsLock ? (
          <LockKeyhole size={16} />
        ) : (
          <LockOpen size={16} />
        )}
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
        {failed && <VideoActionError language={language} action="protect" />}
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
