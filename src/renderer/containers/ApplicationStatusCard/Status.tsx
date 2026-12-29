import {
  getLocaleCategoryLabel,
  getLocalePhrase,
} from 'localisation/translations';
import { Language, Phrase } from 'localisation/phrases';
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
import { Fragment, ReactNode, useEffect, useState } from 'react';
import { Button } from 'renderer/components/Button/Button';
import Separator from 'renderer/components/Separator/Separator';
import { StatusLightVariant } from 'renderer/components/StatusLight/StatusLight';
import { Tooltip } from 'renderer/components/Tooltip/Tooltip';
import { secToMmSs } from 'renderer/rendererutils';
import CopyableError from './CopyableError';
import ExpandableStatusCard, { ExpandableProps } from './ExpandableStatusCard';
import MicrophoneStatus from './MicStatus';
import SaveBuffer from './SaveBuffer';
import StatusCardHeader from './StatusCardHeader';

const ipc = window.electron.ipcRenderer;

type StatusProps = ExpandableProps & {
  status: RecStatus;
  error: string;
  micStatus: MicStatus;
  savingStatus: SaveStatus;
  config: ConfigurationSchema;
  appState: AppState;
  activityStatus: ActivityStatus | null;
  combatLoggingStatus: CombatLoggingStatus;
  replayBufferSeconds: number;
  replayBufferSizeMb: number;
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

// How long to show an error report to the user for.
const errorReportRetentionHours = 24;

// So that the month name matches the language of the text around it.
const dateLocales: Record<Language, string> = {
  [Language.ENGLISH]: 'en-GB',
  [Language.KOREAN]: 'ko-KR',
  [Language.GERMAN]: 'de-DE',
  [Language.CHINESE_SIMPLIFIED]: 'zh-CN',
  [Language.FRENCH]: 'fr-FR',
  [Language.SPANISH]: 'es-ES',
  [Language.RUSSIAN]: 'ru-RU',
  [Language.PORTUGUESE_BRAZIL]: 'pt-BR',
  [Language.ITALIAN]: 'it-IT',
};

// Drop the "Error: " that comes from converting an Error to a string.
const stripErrorPrefix = (text: string) => text.replace(/^Error:\s*/, '');

const Status = ({
  status,
  error,
  micStatus,
  savingStatus,
  config,
  appState,
  activityStatus,
  combatLoggingStatus,
  replayBufferSeconds,
  replayBufferSizeMb,
  open,
  setOpen,
}: StatusProps) => {
  const { language } = appState;
  const [recTimerSec, setRecTimerSec] = useState(0);
  const [errorReports, setErrorReports] = useState<ErrorReport[]>([]);

  useEffect(() => {
    ipc.on('updateErrorReport', (report) => {
      setErrorReports((prev) => [...prev, report as ErrorReport]);
    });

    return () => ipc.removeAllListeners('updateErrorReport');
  }, []);

  useEffect(() => {
    // Forget about old errors. Checked regularly rather than with a timeout per
    // error, so that it behaves if the PC sleeps.
    const interval = setInterval(() => {
      const retentionMs = errorReportRetentionHours * 60 * 60 * 1000;
      const cutoff = Date.now() - retentionMs;

      setErrorReports((prev) => {
        const recent = prev.filter(({ date }) => date.getTime() > cutoff);
        return recent.length === prev.length ? prev : recent;
      });
    }, 60 * 1000);

    return () => clearInterval(interval);
  }, []);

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

  const latestErrorReport = errorReports.at(-1);

  // Fills in the {placeholders} of a phrase, emphasising the values.
  const renderEmphasised = (phrase: Phrase, values: Record<string, string>) =>
    getLocalePhrase(language, phrase)
      .split(/\{(\w+)\}/)
      .map((part, index) =>
        // Odd entries are the captured placeholder names.
        index % 2 === 0 ? (
          part
        ) : (
          <span key={part} className="text-popover-foreground">
            {values[part]}
          </span>
        ),
      );

  // Errors which have been recovered from, so can be present in any status.
  const renderErrorReports = (latest: ErrorReport) => (
    <>
      <h2 className="text-xs font-semibold">
        {getLocalePhrase(language, Phrase.ErrorReportsTitle)}
      </h2>
      <p className="text-xs text-popover-foreground/60">
        {renderEmphasised(Phrase.ErrorReportsCount, {
          count: String(errorReports.length),
          hours: String(errorReportRetentionHours),
        })}{' '}
        {renderEmphasised(Phrase.ErrorReportsLatest, {
          time: latest.date.toLocaleTimeString(),
          date: latest.date.toLocaleDateString(dateLocales[language], {
            day: 'numeric',
            month: 'long',
          }),
        })}
      </p>
      {renderText(getLocalePhrase(language, Phrase.ErrorReportsText))}
    </>
  );

  const renderText = (text: string) => (
    <p className="text-xs text-popover-foreground/60">{text}</p>
  );

  // Prefer to wrap after a slash, rather than in the middle of a folder name.
  const renderPath = (path: string) =>
    path.split(/(?<=[\\/])/).map((part, index) => (
      <Fragment key={`${index}-${part}`}>
        {part}
        <wbr />
      </Fragment>
    ));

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
          <p className="font-semibold">{getLocalePhrase(language, name)}</p>
          <code className="select-text break-words text-popover-foreground/60">
            {renderPath(path)}
          </code>
          {!advanced && (
            <p className="mt-1 text-warning">
              <TriangleAlert
                size={12}
                className="mr-1 inline-block align-[-2px]"
              />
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

      case RecStatus.WaitingForWoW:
        // Starting the game won't record anything, so don't say we're waiting.
        if (flavours.length === 0) {
          return {
            title: getLocalePhrase(
              language,
              Phrase.StatusDescriptionNoGameModes,
            ),
            content: renderText(
              getLocalePhrase(
                language,
                Phrase.StatusDescriptionEnableGameModes,
              ),
            ),
          };
        }

        return {
          title: getLocalePhrase(language, Phrase.StatusDescriptionWaiting),
          content: (
            <>
              {renderText(
                getLocalePhrase(
                  language,
                  Phrase.StatusDescriptionConfiguredGameModes,
                ),
              )}
              {renderFlavourNames()}
            </>
          ),
        };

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
              <Separator />
              <SaveBuffer
                language={language}
                config={config}
                seconds={replayBufferSeconds}
                sizeMb={replayBufferSizeMb}
                // Saving briefly changes the status to recording and back, so
                // close the card to avoid the layout jumping around.
                onSave={() => setOpen(false)}
              />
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
              <CopyableError
                text={stripErrorPrefix(error)}
                language={language}
              />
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
              <CopyableError
                text={stripErrorPrefix(error)}
                language={language}
              />
              {renderText(
                getLocalePhrase(language, Phrase.StatusDescriptionIfRecurring),
              )}
            </>
          ),
        };

      case RecStatus.Overrunning:
        return {
          title: getLocalePhrase(language, Phrase.StatusDescriptionEnding),
          content: renderText(
            getLocalePhrase(language, Phrase.StatusDescriptionOverrunning),
          ),
        };

      default:
        // Nothing to add to what's on the card, unless there are errors.
        return latestErrorReport ? { content: null } : null;
    }
  };

  const details = getDetails();

  const renderHeader = (expanded: boolean, toggle: () => void) => (
    <StatusCardHeader
      expanded={expanded}
      toggle={toggle}
      label={getLocalePhrase(language, Phrase.StatusTitleRec)}
      disabled={!details}
      labelExtra={
        <>
          <MicrophoneStatus micStatus={micStatus} appState={appState} />
          {savingStatus === SaveStatus.Saving && (
            <HardDriveDownload size={14} className="animate-pulse" />
          )}
          {latestErrorReport && (
            <Tooltip
              content={getLocalePhrase(language, Phrase.ErrorReportsTitle)}
              side="bottom"
            >
              <ShieldAlert size={14} className="text-error-text" />
            </Tooltip>
          )}
        </>
      }
    >
      <span className="truncate">
        {getLocalePhrase(language, statusTitles[status])}
      </span>
      {recTimerSec > 0 && (
        <span className="shrink-0 tabular-nums text-foreground">
          {secToMmSs(recTimerSec)}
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
          {details.content && latestErrorReport && <Separator />}
          {latestErrorReport && renderErrorReports(latestErrorReport)}
        </>
      )}
    </ExpandableStatusCard>
  );
};

export default Status;
