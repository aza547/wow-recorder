import { Phrase } from 'localisation/phrases';
import { getLocalePhrase, Language } from 'localisation/translations';
import { Check, Copy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from 'renderer/components/Button/Button';

const ipc = window.electron.ipcRenderer;

type CopyableErrorProps = {
  text: string;
  language: Language;
};

/**
 * A block of error text with a button to copy it, so that it's easy to share
 * when asking for help.
 */
const CopyableError = ({ text, language }: CopyableErrorProps) => {
  const [copied, setCopied] = useState(false);
  const label = getLocalePhrase(language, Phrase.CopyToClipboard);

  useEffect(() => {
    if (!copied) return;
    const id = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(id);
  }, [copied]);

  const copy = () => {
    ipc.sendMessage('writeClipboard', [text]);
    setCopied(true);
  };

  return (
    <div className="flex items-start gap-x-2 rounded-md bg-white/5 p-2">
      <p className="max-h-40 min-w-0 flex-1 select-text overflow-y-auto whitespace-pre-wrap break-words py-1 text-xs text-error-text">
        {text}
      </p>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="h-6 w-6 shrink-0"
        onClick={copy}
        aria-label={label}
        title={label}
      >
        {copied ? <Check size={14} /> : <Copy size={14} />}
      </Button>
    </div>
  );
};

export default CopyableError;
