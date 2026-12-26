import { FC, FormEvent, KeyboardEvent, useState } from 'react';
import { Check, X } from 'lucide-react';
import { Language, Phrase } from 'localisation/phrases';
import { getLocalePhrase } from 'localisation/translations';
import { obsResolutions } from 'main/constants';
import {
  alignResolution,
  parseResolution,
  formatResolutionRange,
} from 'utils/resolution';
import { Button } from './components/Button/Button';
import { Tooltip } from './components/Tooltip/Tooltip';

interface IProps {
  language: Language;
  resolution: string;
  onApply: (resolution: string) => void;
}

/**
 * Width and height inputs for a custom canvas resolution. Changing resolution
 * restarts the recorder, so what's typed is only a draft until the user
 * explicitly applies it, and it can't be applied unless it's valid.
 */
const CustomResolutionInput: FC<IProps> = (props: IProps) => {
  const { language, resolution, onApply } = props;
  const [currentWidth, currentHeight] = resolution.split('x');
  const [width, setWidth] = useState(currentWidth);
  const [height, setHeight] = useState(currentHeight);

  const draft = `${width.trim()}x${height.trim()}`;
  const parsed = parseResolution(draft);

  const apply = (event: FormEvent) => {
    event.preventDefault();

    if (!parsed) {
      return;
    }

    // Leave the presets alone, so typing one is the same as selecting it.
    const isPreset = draft in obsResolutions;
    const aligned = isPreset ? parsed : alignResolution(parsed);

    setWidth(String(aligned.width));
    setHeight(String(aligned.height));
    onApply(`${aligned.width}x${aligned.height}`);
  };

  const cancel = () => {
    setWidth(currentWidth);
    setHeight(currentHeight);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      cancel();
    }
  };

  const applyText = getLocalePhrase(language, Phrase.Apply);
  const cancelText = getLocalePhrase(language, Phrase.Cancel);

  const inputClass =
    'h-full w-14 bg-transparent text-center text-sm text-foreground-lighter outline-none selection:bg-primary selection:text-primary-foreground';

  return (
    // The form's children are laid out by the parent grid, so that the error
    // can span underneath both the switch and the input.
    <form className="contents" onSubmit={apply} onKeyDown={onKeyDown}>
      <div className="flex items-center gap-x-3">
        <div className="flex h-10 items-center rounded-md border border-background bg-card px-1 focus-within:ring-2 focus-within:ring-primary">
          <input
            className={inputClass}
            value={width}
            onChange={(e) => setWidth(e.target.value)}
            inputMode="numeric"
            maxLength={4}
            aria-label={getLocalePhrase(language, Phrase.ResolutionWidth)}
            aria-invalid={!parsed}
          />
          <span className="text-sm text-foreground-lighter opacity-50">×</span>
          <input
            className={inputClass}
            value={height}
            onChange={(e) => setHeight(e.target.value)}
            inputMode="numeric"
            maxLength={4}
            aria-label={getLocalePhrase(language, Phrase.ResolutionHeight)}
            aria-invalid={!parsed}
          />
        </div>
        {draft !== resolution && (
          <div className="flex items-center gap-x-1">
            {/* Without interactiveTrigger, the tooltip blocks the form submit. */}
            <Tooltip content={applyText} side="bottom" interactiveTrigger>
              <Button
                type="submit"
                size="icon"
                disabled={!parsed}
                aria-label={applyText}
              >
                <Check size={18} />
              </Button>
            </Tooltip>
            <Tooltip content={cancelText} side="bottom">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={cancel}
                aria-label={cancelText}
              >
                <X size={18} />
              </Button>
            </Tooltip>
          </div>
        )}
      </div>
      {!parsed && (
        <span role="alert" className="col-span-2 mt-2 text-sm text-error">
          {formatResolutionRange(
            getLocalePhrase(language, Phrase.CustomResolutionRange),
          )}
        </span>
      )}
    </form>
  );
};

export default CustomResolutionInput;
