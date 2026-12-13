import { Language, Phrase } from 'localisation/phrases';
import { getLocalePhrase } from 'localisation/translations';
import { CircleAlert } from 'lucide-react';
import { VideoAction } from 'main/types';
import { getVideoActionFailedPhrase } from '../useVideoActions';

type VideoActionErrorProps = {
  language: Language;
  action: VideoAction['type'];
};

/**
 * Reports a failed recording action inside a dialog, where a toast would sit
 * outside the dialog the user is working in. Plain text rather than a boxed
 * alert, so it reads as the result of the action next to the buttons rather
 * than as another warning about the selection.
 */
const VideoActionError = ({ language, action }: VideoActionErrorProps) => (
  <div role="alert" className="flex items-start gap-2 text-sm">
    <CircleAlert size={16} className="shrink-0 mt-[2px] text-error-text" />
    <p>
      <span className="font-medium text-error-text">
        {getLocalePhrase(language, getVideoActionFailedPhrase(action))}
      </span>
      <span className="text-foreground">
        {' · '}
        {getLocalePhrase(language, Phrase.ShareableLinkFailedText)}
      </span>
    </p>
  </div>
);

export default VideoActionError;
