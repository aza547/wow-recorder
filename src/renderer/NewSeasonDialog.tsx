import { ArrowBigUpDash } from 'lucide-react';
import { Language, Phrase } from 'localisation/phrases';
import { getLocalePhrase } from 'localisation/translations';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './components/Dialog/Dialog';
import { Button } from './components/Button/Button';
import DialogNotice from './components/DialogNotice/DialogNotice';
import logo from '../../assets/icon/large-icon.png';

const ipc = window.electron.ipcRenderer;

type NewSeasonDialogProps = {
  open: boolean;
  seasonName: string;
  onDismiss: () => void;
  onGoToSettings: () => void;
  updateAvailable: boolean;
  language: Language;
};

/**
 * Celebrates a new season starting, reminds the user to review their settings
 * and warns them if they have an update to install.
 */
const NewSeasonDialog = ({
  open,
  seasonName,
  onDismiss,
  onGoToSettings,
  updateAvailable,
  language,
}: NewSeasonDialogProps) => {
  const installUpdate = () => {
    onDismiss();
    ipc.sendMessage('doAppUpdate', []);
  };

  return (
    <Dialog open={open} onOpenChange={(value) => !value && onDismiss()}>
      <DialogContent className="max-w-[480px] overflow-hidden p-0 sm:rounded-xl">
        {/* Styled after the website: an ember glow over a faint grid. */}
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_90%_70%_at_50%_0%,hsl(var(--primary)/0.35),transparent)]" />
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.035)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.035)_1px,transparent_1px)] bg-[size:32px_32px] [mask-image:linear-gradient(black,transparent_70%)]" />
        <img
          src={logo}
          alt=""
          className="pointer-events-none absolute -right-8 -top-6 w-44 opacity-15"
        />
        <div className="relative grid gap-6 p-7">
          <DialogHeader className="items-start space-y-4 text-left">
            <span className="rounded-full border border-primary/40 bg-primary/15 px-3 py-1 text-xs font-medium text-[#ff6b3d]">
              {getLocalePhrase(language, Phrase.NewSeasonTitle)}
            </span>
            <DialogTitle className="mb-0 max-w-[310px] text-balance text-4xl leading-[1.1] text-white">
              {seasonName}
            </DialogTitle>
            <DialogDescription className="text-foreground-lighter">
              {getLocalePhrase(language, Phrase.NewSeasonText)}
            </DialogDescription>
          </DialogHeader>
          {updateAvailable && (
            <DialogNotice variant="warning" icon={<ArrowBigUpDash size={16} />}>
              {getLocalePhrase(language, Phrase.NewSeasonUpdateWarning)}
            </DialogNotice>
          )}
          <DialogFooter>
            <Button
              variant={updateAvailable ? 'outline' : 'default'}
              onClick={onGoToSettings}
            >
              {getLocalePhrase(language, Phrase.SettingsHeading)}
            </Button>
            {updateAvailable && (
              <Button onClick={installUpdate}>
                {getLocalePhrase(
                  language,
                  Phrase.UpdateAvailableInstallButtonText,
                )}
              </Button>
            )}
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default NewSeasonDialog;
