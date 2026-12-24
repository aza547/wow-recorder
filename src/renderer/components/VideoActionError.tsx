import { Language, Phrase } from 'localisation/phrases';
import { getLocalePhrase } from 'localisation/translations';
import { CircleAlert } from 'lucide-react';
import { VideoAction } from 'main/types';
import { getVideoActionFailedPhrase } from '../useVideoActions';
import DialogNotice from './DialogNotice/DialogNotice';

type VideoActionErrorProps = {
  language: Language;
  action: VideoAction['type'];
};

/**
 * Reports a failed recording action inside a dialog, where a toast would sit
 * outside the dialog the user is working in.
 */
const VideoActionError = ({ language, action }: VideoActionErrorProps) => {
  // Chinese doesn't put a space between sentences.
  const separator = language === Language.CHINESE_SIMPLIFIED ? '' : ' ';

  return (
    <DialogNotice variant="error" icon={<CircleAlert size={16} />}>
      {getLocalePhrase(language, getVideoActionFailedPhrase(action))}
      {separator}
      {getLocalePhrase(language, Phrase.SeeLogsForDetails)}
    </DialogNotice>
  );
};

export default VideoActionError;
