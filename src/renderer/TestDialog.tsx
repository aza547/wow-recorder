import {
  Dispatch,
  MouseEvent,
  ReactNode,
  SetStateAction,
  useState,
} from 'react';
import { ConfigurationSchema } from 'config/configSchema';
import { Phrase } from 'localisation/phrases';
import {
  getLocaleCategoryLabel,
  getLocalePhrase,
} from 'localisation/translations';
import { AppState, Flavour, RecStatus } from 'main/types';
import { VideoCategory } from 'types/VideoCategory';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faDragon, faDungeon } from '@fortawesome/free-solid-svg-icons';
import { Dice2, Dice3, Goal, Swords, TriangleAlert } from 'lucide-react';
import { Button } from './components/Button/Button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from './components/Dialog/Dialog';
import DialogNotice from './components/DialogNotice/DialogNotice';
import { cn } from './components/utils';

const ipc = window.electron.ipcRenderer;

type Test = { category: VideoCategory; icon: ReactNode };

const raidTest: Test = {
  category: VideoCategory.Raids,
  icon: <FontAwesomeIcon icon={faDragon} />,
};

const twoVTwoTest: Test = {
  category: VideoCategory.TwoVTwo,
  icon: <Dice2 size={16} />,
};

const retailTests: Test[] = [
  twoVTwoTest,
  { category: VideoCategory.ThreeVThree, icon: <Dice3 size={16} /> },
  { category: VideoCategory.SoloShuffle, icon: <Swords size={16} /> },
  {
    category: VideoCategory.MythicPlus,
    icon: <FontAwesomeIcon icon={faDungeon} />,
  },
  raidTest,
  { category: VideoCategory.Battlegrounds, icon: <Goal size={16} /> },
];

type TestDialogProps = {
  children: ReactNode;
  recorderStatus: RecStatus;
  config: ConfigurationSchema;
  appState: AppState;
  setPreviewEnabled: Dispatch<SetStateAction<boolean>>;
};

/**
 * Lets the user run a test, which makes a short recording from some sample
 * combat log lines.
 */
const TestDialog = ({
  children,
  recorderStatus,
  config,
  appState,
  setPreviewEnabled,
}: TestDialogProps) => {
  const { language } = appState;
  const [open, setOpen] = useState(false);

  const retailEnabled = config.recordRetail || config.recordRetailPtr;
  const classicEnabled = config.recordClassic || config.recordClassicPtr;
  const foreverEnabled = config.recordForever;

  // The scene preview draws over the dialog, so is disabled while it's open.
  // Radix only calls this when the user dismisses the dialog, so we must also
  // call it when closing the dialog ourselves, or the preview stays disabled.
  const onOpenChange = (open: boolean) => {
    setOpen(open);
    setPreviewEnabled(!open);
  };

  const runTest = (
    event: MouseEvent<HTMLButtonElement>,
    flavour: Flavour,
    category: VideoCategory,
  ) => {
    // 'Click' will perform a normal test
    // 'Ctrl-Alt-Click' will initiate a test but won't finish it
    // and requires a force stop of the recording.
    const endTest = !(event.ctrlKey && event.altKey);
    ipc.sendMessage('test', [flavour, category, endTest]);
    onOpenChange(false);
  };

  // Why a test can't be run at the moment, or null if it can.
  const getWarning = () => {
    const anyEnabled = retailEnabled || classicEnabled || foreverEnabled;

    if (!anyEnabled || recorderStatus === RecStatus.WaitingForWoW) {
      return Phrase.TestDialogWowNotRunning;
    }

    if (recorderStatus !== RecStatus.ReadyToRecord) {
      // Either the settings are invalid, or we're already recording.
      return Phrase.TestDialogNotReady;
    }

    return null;
  };

  const warning = getWarning();

  const renderTests = (
    flavour: Flavour,
    label: Phrase,
    tests: Test[],
    enabled: boolean,
  ) => (
    <div className="flex flex-col gap-y-3 rounded-md bg-white/5 p-3">
      <div className="flex items-baseline justify-between gap-x-2">
        <h3 className="text-sm font-semibold text-popover-foreground">
          {getLocalePhrase(language, label)}
        </h3>
        {!enabled && (
          <span className="text-xs text-popover-foreground/60">
            {getLocalePhrase(language, Phrase.TestDialogFlavourDisabled)}
          </span>
        )}
      </div>
      <div className={cn('grid gap-2', { 'grid-cols-3': tests.length > 1 })}>
        {tests.map(({ category, icon }) => (
          <Button
            key={category}
            type="button"
            variant="secondary"
            size="sm"
            className="gap-x-2 px-2 [&_svg]:shrink-0"
            disabled={!enabled}
            onClick={(event) => runTest(event, flavour, category)}
          >
            {icon}
            {getLocaleCategoryLabel(language, category)}
          </Button>
        ))}
      </div>
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {getLocalePhrase(language, Phrase.TestDialogTitle)}
          </DialogTitle>
          <DialogDescription>
            {getLocalePhrase(language, Phrase.TestDialogDescription)}
          </DialogDescription>
        </DialogHeader>
        {warning !== null ? (
          <DialogNotice variant="warning" icon={<TriangleAlert size={16} />}>
            {getLocalePhrase(language, warning)}
          </DialogNotice>
        ) : (
          <div className="flex flex-col gap-y-2">
            {renderTests(
              Flavour.Retail,
              Phrase.Retail,
              retailTests,
              retailEnabled,
            )}
            <div className="grid grid-cols-2 gap-x-2">
              {renderTests(
                Flavour.Classic,
                Phrase.Classic,
                [twoVTwoTest],
                classicEnabled,
              )}
              {renderTests(
                Flavour.Forever,
                Phrase.Forever,
                [raidTest],
                foreverEnabled,
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default TestDialog;
