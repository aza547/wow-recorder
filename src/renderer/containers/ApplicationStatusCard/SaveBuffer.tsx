import { ConfigurationSchema } from 'config/configSchema';
import { Phrase } from 'localisation/phrases';
import { getLocalePhrase, Language } from 'localisation/translations';
import { ClockArrowDown } from 'lucide-react';
import { useRef } from 'react';
import { Button } from 'renderer/components/Button/Button';
import ReplayBufferUsage from 'renderer/ReplayBufferUsage';

const ipc = window.electron.ipcRenderer;

type SaveBufferProps = {
  language: Language;
  config: ConfigurationSchema;
  seconds: number;
  sizeMb: number;
  onSave: () => void;
};

/**
 * Shows how full the replay buffer is, with a button to save it to disk. Only
 * makes sense while the buffer is running, i.e. when ready to record.
 */
const SaveBuffer = ({
  language,
  config,
  seconds,
  sizeMb,
  onSave,
}: SaveBufferProps) => {
  const lastClickRef = useRef(0);

  const save = () => {
    // Drops spam clicks, only let one click per second.
    const now = Date.now();
    if (now - lastClickRef.current < 1000) return;
    lastClickRef.current = now;
    ipc.saveReplayBuffer();
    onSave();
  };

  return (
    <div className="flex flex-col gap-y-1.5">
      <p className="text-xs font-semibold">
        {getLocalePhrase(language, Phrase.ActiveReplayBufferLabel)}
      </p>
      <p className="text-xs text-popover-foreground/60">
        {getLocalePhrase(language, Phrase.SaveBufferDescription)}
      </p>
      <ReplayBufferUsage
        config={config}
        seconds={seconds}
        sizeMb={sizeMb}
        compact
      />
      <Button
        type="button"
        size="xs"
        variant="outline"
        className="mt-0.5 w-full gap-x-1.5"
        onClick={save}
      >
        <ClockArrowDown size={14} />
        {getLocalePhrase(language, Phrase.SaveBufferLabel)}
      </Button>
    </div>
  );
};

export default SaveBuffer;
