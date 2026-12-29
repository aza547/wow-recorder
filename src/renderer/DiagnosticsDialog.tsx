import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from './components/Dialog/Dialog';
import { Button } from './components/Button/Button';
import { Dispatch, ReactNode, SetStateAction, useState } from 'react';
import { AppState } from 'main/types';
import { ExternalLink, FileText, Package } from 'lucide-react';
import Spinner from './components/Spinner/Spinner';
import { Phrase } from 'localisation/phrases';
import { getLocalePhrase } from 'localisation/translations';

type IProps = {
  children: ReactNode;
  appState: AppState;
  setPreviewEnabled: Dispatch<SetStateAction<boolean>>;
};

const ipc = window.electron.ipcRenderer;

const DiagnosticsDialog = (props: IProps) => {
  const { children, appState, setPreviewEnabled } = props;
  const { language } = appState;
  const [open, setOpen] = useState(false);
  const [zipping, setZipping] = useState(false);
  const [bundlePath, setBundlePath] = useState('');

  // The scene preview draws over the dialog, so is disabled while it's open.
  // Radix only calls this when the user dismisses the dialog, so we must also
  // call it when closing the dialog ourselves, or the preview stays disabled.
  const onOpenChange = (open: boolean) => {
    setOpen(open);
    setPreviewEnabled(!open);

    if (open) {
      setZipping(false);
      setBundlePath('');
    }
  };

  const openLogPath = () => {
    ipc.sendMessage('logPath', ['open']);
    onOpenChange(false);
  };

  const renderOpenLogFolder = () => {
    return (
      <Button
        id="log-button"
        type="button"
        onClick={openLogPath}
        variant="outline"
      >
        <FileText size={20} className="mr-2" />
        {getLocalePhrase(language, Phrase.DiagnosticsOpenLogButton)}
      </Button>
    );
  };

  const createDiagsBundle = async () => {
    setZipping(true);

    try {
      const bundlePath = await ipc.createDiagsBundle();
      setBundlePath(bundlePath);
    } catch (error) {
      console.error('Failed to create diagnostics bundle:', error);
      throw error;
    } finally {
      setZipping(false);
    }
  };

  const openBundleLocation = () => {
    ipc.openSystemExplorer(bundlePath);
    onOpenChange(false);
  };

  const renderCreateDiagsBundle = () => {
    return (
      <Button
        id="create-diags-button"
        type="button"
        onClick={createDiagsBundle}
        variant={zipping ? 'outline' : 'default'}
        disabled={zipping}
      >
        {zipping ? (
          <>
            <Spinner size={'20px'} className="pr-2" />
            {getLocalePhrase(language, Phrase.DiagnosticsZippingInProgress)}
          </>
        ) : (
          <>
            <Package size={20} className="mr-2" />
            {getLocalePhrase(language, Phrase.DiagnosticsCreateBundleButton)}
          </>
        )}
      </Button>
    );
  };

  const renderOpenBundleLocation = () => {
    return (
      <Button
        id="open-bundle-location-button"
        type="button"
        onClick={openBundleLocation}
      >
        <ExternalLink size={20} className="mr-2" />
        {getLocalePhrase(language, Phrase.DiagnosticsOpenBundleCreated)}
      </Button>
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {getLocalePhrase(language, Phrase.Diagnostics)}
          </DialogTitle>
        </DialogHeader>

        <p className="text-sm text-foreground">
          {getLocalePhrase(language, Phrase.DiagnosticsDialogDescription)}
        </p>

        <div className="flex flex-row items-start gap-4 w-full items-center justify-center">
          {renderOpenLogFolder()}
          {bundlePath ? renderOpenBundleLocation() : renderCreateDiagsBundle()}
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default DiagnosticsDialog;
