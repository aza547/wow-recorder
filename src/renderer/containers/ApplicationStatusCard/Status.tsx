import {
  getLocaleCategoryLabel,
  getLocalePhrase,
} from 'localisation/translations';
import { Phrase } from 'localisation/phrases';
import {
  HardDriveDownload,
  ShieldAlert,
  Square,
  TriangleAlert,
} from 'lucide-react';
import { ConfigurationSchema } from 'config/configSchema';
import {
  ActivityStatus,
  CombatLoggingStatus,
  AppState,
  ErrorReport,
  MicStatus,
  RecStatus,
  SaveStatus,
} from 'main/types';
import { ReactNode, useEffect, useState } from 'react';
import { Button } from 'renderer/components/Button/Button';
import Separator from 'renderer/components/Separator/Separator';
import { StatusLightVariant } from 'renderer/components/StatusLight/StatusLight';
import { secToMmSs } from 'renderer/rendererutils';
import CopyableError from './CopyableError';
import ExpandableStatusCard, { ExpandableProps } from './ExpandableStatusCard';
import MicrophoneStatus from './MicStatus';
import StatusCardHeader from './StatusCardHeader';

type StatusProps = ExpandableProps & {
  status: RecStatus;
  error: string;
  micStatus: MicStatus;
  errorReports: ErrorReport[];
  savingStatus: SaveStatus;
  config: ConfigurationSchema;
  appState: AppState;
  activityStatus: ActivityStatus | null;
  combatLoggingStatus: CombatLoggingStatus;
};

type StatusDetails = {
  title?: string;
  content: ReactNode;
};

// The short status shown on the card.
const statusTitles: Record<RecStatus, Phrase> = {
  [RecStatus.Recording]: Phrase.StatusTitleRecording,
  [RecStatus.WaitingForWoW]: Phrase.StatusTitleWaiting,
  [RecStatus.InvalidConfig]: Phrase.StatusTitleInvalid,
  [RecStatus.ReadyToRecord]: Phrase.StatusTitleReady,
  [RecStatus.FatalError]: Phrase.StatusTitleFatalError,
  [RecStatus.Overrunning]: Phrase.StatusTitleOverrunning,
  [RecStatus.Reconfiguring]: Phrase.StatusTitleReconfiguring,
};

const statusVariants: Record<RecStatus, StatusLightVariant> = {
  [RecStatus.Recording]: 'recording',
  [RecStatus.WaitingForWoW]: 'waiting',
  [RecStatus.InvalidConfig]: 'invalid',
  [RecStatus.ReadyToRecord]: 'ready',
  [RecStatus.FatalError]: 'error',
  [RecStatus.Overrunning]: 'overrunning',
  [RecStatus.Reconfiguring]: 'waiting',
};

const Status = ({
  status,
  error,
  micStatus,
  errorReports,
  savingStatus,
  config,
  appState,
  activityStatus,
  combatLoggingStatus,
  open,
  setOpen,
}: StatusProps) => {
  const { language } = appState;
  const [recTimerSec, setRecTimerSec] = useState(0);

  useEffect(() => {
    if (!activityStatus) return;

    const tick = () => {
      const elapsed = Math.floor((Date.now() - activityStatus.start) / 1000);
      setRecTimerSec(elapsed);
    };

    tick();
    const id = setInterval(tick, 1000);

    return () => {
      clearInterval(id);
      setRecTimerSec(0);
    };
  }, [activityStatus]);

  const flavours = [
    {
      enabled: config.recordRetail,
      name: Phrase.Retail,
      path: config.retailLogPath,
      advanced: combatLoggingStatus.retail.advanced,
    },
    {
      enabled: config.recordClassic,
      name: Phrase.Classic,
      path: config.classicLogPath,
      advanced: combatLoggingStatus.classic.advanced,
    },
    {
      enabled: config.recordEra,
      name: Phrase.Era,
      path: config.eraLogPath,
      advanced: combatLoggingStatus.era.advanced,
    },
    {
      enabled: config.recordRetailPtr,
      name: Phrase.RetailPtr,
      path: config.retailPtrLogPath,
      advanced: combatLoggingStatus.retailPtr.advanced,
    },
    {
      enabled: config.recordClassicPtr,
      name: Phrase.ClassicPtr,
      path: config.classicPtrLogPath,
      advanced: combatLoggingStatus.classicPtr.advanced,
    },
    {
      enabled: config.recordForever,
      name: Phrase.Forever,
      path: config.foreverLogPath,
      advanced: combatLoggingStatus.forever.advanced,
    },
  ].filter((flavour) => flavour.enabled);

  const hasErrorReports = errorReports.length > 0;

  // Errors which have been recovered from, so can be present in any status.
  const renderErrorReports = () => (
    <>
      <p className="flex gap-x-1.5 text-xs text-popover-foreground/60">
        <ShieldAlert size={14} className="shrink-0 text-error-text" />
        {getLocalePhrase(language, Phrase.CrashHappenedText)}
      </p>
      <CopyableError
        language={language}
        text={errorReports
          .map((report) => `${report.date.toLocaleString()}: ${report.reason}`)
          .join('\n')}
      />
    </>
  );

  const renderText = (text: string) => (
    <p className="text-xs text-popover-foreground/60">{text}</p>
  );

  const renderFlavourNames = () => (
    <ul className="flex flex-wrap gap-1.5">
      {flavours.map(({ name }) => (
        <li
          key={name}
          className="rounded-md bg-white/5 px-2 py-1 text-xs font-semibold"
        >
          {getLocalePhrase(language, name)}
        </li>
      ))}
    </ul>
  );

  // Includes the log paths and any problems with them, which are only of
  // interest once the game is running.
  const renderFlavours = () => (
    <ul className="flex flex-col gap-y-1.5">
      {flavours.map(({ name, path, advanced }) => (
        <li key={name} className="rounded-md bg-white/5 p-2 text-xs">
          <p className="flex items-center gap-x-1.5 font-semibold">
            {!advanced && (
              <TriangleAlert size={14} className="shrink-0 text-warning" />
            )}
            {getLocalePhrase(language, name)}
          </p>
          <code className="select-text break-all text-popover-foreground/60">
            {path}
          </code>
          {!advanced && (
            <p className="mt-1 text-warning">
              {getLocalePhrase(language, Phrase.AdvancedCombatLoggingOff)}
            </p>
          )}
        </li>
      ))}
    </ul>
  );

  // The details shown when the card is clicked, or null if there is nothing
  // more to say than what's on the card.
  const getDetails = (): StatusDetails | null => {
    switch (status) {
      case RecStatus.Recording:
        return {
          title: activityStatus
            ? getLocalePhrase(
                language,
                Phrase.StatusDescriptionInProgress,
              ).replace(
                '{category}',
                getLocaleCategoryLabel(language, activityStatus.category),
              )
            : undefined,
          content: (
            <div className="flex flex-col gap-y-1.5">
              <Button
                type="button"
                size="xs"
                variant="outline"
                className="w-full gap-x-1.5"
                onClick={() => window.electron.ipcRenderer.forceStopRecording()}
              >
                <Square
                  size={12}
                  fill="currentColor"
                  className="text-error-text"
                />
                {getLocalePhrase(language, Phrase.StatusButtonForceEndLabel)}
              </Button>
              {renderText(
                getLocalePhrase(language, Phrase.StatusDescriptionForceEnd),
              )}
            </div>
          ),
        };

      case RecStatus.WaitingForWoW: {
        const intro = getLocalePhrase(
          language,
          Phrase.StatusDescriptionConfiguredToRecord,
        );

        const nothing = getLocalePhrase(
          language,
          Phrase.StatusDescriptionNothing,
        );

        return {
          title: getLocalePhrase(language, Phrase.StatusDescriptionWaiting),
          content:
            flavours.length > 0 ? (
              <>
                {renderText(
                  getLocalePhrase(
                    language,
                    Phrase.StatusDescriptionConfiguredGameModes,
                  ),
                )}
                {renderFlavourNames()}
              </>
            ) : (
              renderText(`${intro} ${nothing}`)
            ),
        };
      }

      case RecStatus.ReadyToRecord:
        return {
          title: getLocalePhrase(
            language,
            Phrase.StatusDescriptionDetectedRunning,
          ),
          content: (
            <>
              {renderText(
                getLocalePhrase(language, Phrase.StatusDescriptionWatchingLogs),
              )}
              {renderFlavours()}
              {renderText(
                getLocalePhrase(
                  language,
                  Phrase.StatusDescriptionIfNoRecording,
                ),
              )}
            </>
          ),
        };

      case RecStatus.InvalidConfig:
        return {
          title: getLocalePhrase(
            language,
            Phrase.StatusDescriptionMisconfigured,
          ),
          content: (
            <>
              {renderText(
                getLocalePhrase(
                  language,
                  Phrase.StatusDescriptionPleaseResolve,
                ),
              )}
              <CopyableError text={error} language={language} />
            </>
          ),
        };

      case RecStatus.FatalError:
        return {
          title: getLocalePhrase(language, Phrase.StatusDescriptionFatalError),
          content: (
            <>
              {renderText(
                getLocalePhrase(
                  language,
                  Phrase.StatusDescriptionPleaseResolve,
                ),
              )}
              <CopyableError text={error} language={language} />
              {renderText(
                getLocalePhrase(language, Phrase.StatusDescriptionIfRecurring),
              )}
            </>
          ),
        };

      case RecStatus.Overrunning:
        return {
          content: renderText(
            getLocalePhrase(language, Phrase.StatusDescriptionOverrunning),
          ),
        };

      default:
        // Nothing to add to what's on the card, unless there are errors.
        return hasErrorReports ? { content: null } : null;
    }
  };

  const showError =
    status === RecStatus.InvalidConfig || status === RecStatus.FatalError;

  const details = getDetails();

  const renderHeader = (expanded: boolean, toggle: () => void) => (
    <StatusCardHeader
      expanded={expanded}
      toggle={toggle}
      label={getLocalePhrase(language, Phrase.StatusTitleRec)}
      disabled={!details}
      className={showError ? 'pr-10' : undefined}
      labelExtra={
        <>
          <MicrophoneStatus micStatus={micStatus} appState={appState} />
          {savingStatus === SaveStatus.Saving && (
            <HardDriveDownload size={14} className="animate-pulse" />
          )}
          {hasErrorReports && (
            <ShieldAlert size={14} className="text-error-text" />
          )}
        </>
      }
    >
      <span className={showError ? 'shrink-0' : 'truncate'}>
        {getLocalePhrase(language, statusTitles[status])}
      </span>
      {recTimerSec > 0 && (
        <span className="shrink-0 tabular-nums text-foreground">
          {secToMmSs(recTimerSec)}
        </span>
      )}
      {showError && !expanded && (
        <span className="truncate text-xs font-normal text-foreground-lighter">
          {error}
        </span>
      )}
    </StatusCardHeader>
  );

  return (
    <ExpandableStatusCard
      open={open}
      setOpen={setOpen}
      variant={statusVariants[status]}
      title={details?.title}
      renderHeader={renderHeader}
    >
      {details && (
        <>
          {details.content}
          {details.content && hasErrorReports && <Separator />}
          {hasErrorReports && renderErrorReports()}
        </>
      )}
    </ExpandableStatusCard>
  );
};

export default Status;
