import { ConfigurationSchema } from 'config/configSchema';
import { Phrase } from 'localisation/phrases';
import { getLocalePhrase } from 'localisation/translations';
import { CloudDownload, CloudUpload } from 'lucide-react';
import { AppState, CloudState } from 'main/types';
import { useEffect, useState } from 'react';
import Progress from 'renderer/components/Progress/Progress';
import Separator from 'renderer/components/Separator/Separator';
import { toast } from 'renderer/components/Toast/useToast';
import { StatusLightVariant } from 'renderer/components/StatusLight/StatusLight';
import ExpandableStatusCard, { ExpandableProps } from './ExpandableStatusCard';
import StatusCardHeader from './StatusCardHeader';

type StatusProps = ExpandableProps & {
  appState: AppState;
  config: ConfigurationSchema;
};

const ipc = window.electron.ipcRenderer;

const CloudStatus = ({ appState, config, open, setOpen }: StatusProps) => {
  const { cloudStatus, language } = appState;

  const [cloudState, setCloudState] = useState<CloudState>({
    uploadProgress: 0,
    downloadProgress: 0,
    queuedUploads: 0,
    queuedDownloads: 0,
  });

  useEffect(() => {
    ipc.on('updateUploadProgress', (progress) => {
      setCloudState((prevState) => ({
        ...prevState,
        uploadProgress: progress as number,
      }));
    });

    ipc.on('updateDownloadProgress', (progress) => {
      setCloudState((prevState) => ({
        ...prevState,
        downloadProgress: progress as number,
      }));
    });

    ipc.on('updateDownloadQueueLength', (queued) => {
      setCloudState((prevState) => ({
        ...prevState,
        queuedDownloads: queued as number,
      }));
    });

    ipc.on('updateUploadQueueLength', (queued) => {
      setCloudState((prevState) => ({
        ...prevState,
        queuedUploads: queued as number,
      }));
    });

    return () => {
      ipc.removeAllListeners('updateUploadProgress');
      ipc.removeAllListeners('updateDownloadProgress');
      ipc.removeAllListeners('updateDownloadQueueLength');
      ipc.removeAllListeners('updateUploadQueueLength');
    };
  }, []);

  useEffect(() => {
    return ipc.on('uploadFailed', (videoName) => {
      toast({
        variant: 'destructive',
        title: getLocalePhrase(language, Phrase.UploadFailedTitle),
        description: (
          <>
            <p className="break-all">{videoName as string}</p>
            <p>{getLocalePhrase(language, Phrase.UploadFailedText)}</p>
          </>
        ),
        duration: Infinity,
      });
    });
  }, [language]);

  const getStatus = (): {
    title: Phrase;
    description: Phrase;
    variant: StatusLightVariant;
  } => {
    if (!cloudStatus.enabled) {
      return {
        title: Phrase.StatusTitleDisconnected,
        description: Phrase.StatusDescrDisconnected,
        variant: 'disconnected',
      };
    }

    if (!cloudStatus.authenticated) {
      return {
        title: Phrase.StatusTitleNotAuthenticated,
        description: Phrase.StatusDescrNotAuthenticated,
        variant: 'error',
      };
    }

    if (!cloudStatus.authorized) {
      return cloudStatus.guild
        ? {
            title: Phrase.StatusTitleNotAuthorized,
            description: Phrase.StatusDescrNotAuthorized,
            variant: 'error',
          }
        : {
            title: Phrase.StatusTitleNoGuild,
            description: Phrase.StatusDescrNoGuild,
            variant: 'error',
          };
    }

    if (cloudStatus.migrated) {
      return {
        title: Phrase.StatusTitleMigrated,
        description: Phrase.StatusDescrMigrated,
        variant: 'error',
      };
    }

    const busy = cloudState.queuedDownloads > 0 || cloudState.queuedUploads > 0;

    return {
      title: Phrase.StatusTitleConnected,
      description: Phrase.StatusDescrConnected,
      variant: busy ? 'active' : 'connected',
    };
  };

  const { title, description, variant } = getStatus();

  const transfers = [
    {
      label: Phrase.CloudDownloading,
      Icon: CloudDownload,
      progress: cloudState.downloadProgress,
      queued: cloudState.queuedDownloads,
    },
    {
      label: Phrase.CloudUploading,
      Icon: CloudUpload,
      progress: cloudState.uploadProgress,
      queued: cloudState.queuedUploads,
    },
  ].filter((transfer) => transfer.queued > 0);

  // When expanded these are in the details instead.
  const showTransfers = (expanded: boolean) =>
    !expanded && transfers.length > 0;

  // Describes the connection in a sentence, with the values highlighted.
  const renderSummary = () => {
    const permissions = [
      cloudStatus.read && Phrase.PermissionReadLabel,
      cloudStatus.write && Phrase.PermissionWriteLabel,
      cloudStatus.del && Phrase.PermissionDeleteLabel,
    ]
      .filter((phrase) => phrase !== false)
      .map((phrase) => getLocalePhrase(language, phrase))
      .join(', ');

    const values: Record<string, string> = {
      '{guild}': cloudStatus.guild,
      '{user}': config.cloudAccountName,
      '{permissions}': permissions,
    };

    return (
      <p className="break-words text-xs text-popover-foreground/60">
        {getLocalePhrase(language, Phrase.CloudConnectionSummary)
          .split(/(\{\w+\})/)
          .map((part) =>
            part in values ? (
              <span
                key={part}
                className="font-semibold text-popover-foreground"
              >
                {values[part]}
              </span>
            ) : (
              part
            ),
          )}
      </p>
    );
  };

  const renderUsage = () => {
    const { usage, limit } = cloudStatus;
    const usageGB = Math.round(usage / 1024 ** 3);
    const limitGB = Math.round(limit / 1024 ** 3);
    const percent = limit > 0 ? Math.min(100, (100 * usage) / limit) : 0;

    return (
      <div className="flex flex-col gap-y-1.5 text-xs">
        <div className="flex justify-between gap-x-4">
          <span className="text-popover-foreground/60">
            {getLocalePhrase(language, Phrase.CloudUsageDescription)}
          </span>
          <span className="shrink-0 font-semibold tabular-nums">
            {usageGB}GB / {limitGB}GB
          </span>
        </div>
        <Progress value={percent} className="h-1.5" />
      </div>
    );
  };

  const renderTransferSummary = () => (
    <span className="flex shrink-0 flex-col justify-center gap-y-0.5 text-xs font-semibold text-foreground-lighter">
      {transfers.map(({ label, Icon, progress, queued }) => (
        <span key={label} className="flex items-center gap-x-0.5">
          <Icon size={16} />
          <span className="tabular-nums">{progress.toFixed(0)}%</span>
          {queued > 1 && (
            <span className="ml-0.5 text-[0.60rem] text-foreground">
              +{queued - 1}
            </span>
          )}
        </span>
      ))}
    </span>
  );

  const renderConnectedDetails = () => (
    <>
      {renderSummary()}
      {renderUsage()}
      {transfers.length > 0 && <Separator />}
      {transfers.map(({ label, Icon, progress, queued }) => (
        <div key={label} className="flex flex-col gap-y-1.5 text-xs">
          <div className="flex items-center gap-x-1.5">
            <Icon size={14} />
            <span>{getLocalePhrase(language, label)}</span>
            {queued > 1 && (
              <span className="text-popover-foreground/60">+{queued - 1}</span>
            )}
            <span className="ml-auto tabular-nums">{progress.toFixed(0)}%</span>
          </div>
          <Progress value={progress} className="h-1.5" />
        </div>
      ))}
    </>
  );

  const connected = title === Phrase.StatusTitleConnected;

  return (
    <ExpandableStatusCard
      open={open}
      setOpen={setOpen}
      variant={variant}
      renderHeader={(expanded, toggle) => (
        <StatusCardHeader
          expanded={expanded}
          toggle={toggle}
          label={getLocalePhrase(language, Phrase.StatusTitlePro)}
          // Leaves space for the logo.
          className={showTransfers(expanded) ? 'pr-10' : undefined}
          aside={showTransfers(expanded) && renderTransferSummary()}
        >
          <span className="truncate">{getLocalePhrase(language, title)}</span>
        </StatusCardHeader>
      )}
    >
      {connected ? (
        renderConnectedDetails()
      ) : (
        <p className="text-xs text-popover-foreground/60">
          {getLocalePhrase(language, description)}
        </p>
      )}
    </ExpandableStatusCard>
  );
};

export default CloudStatus;
