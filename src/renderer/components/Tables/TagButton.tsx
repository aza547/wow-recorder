import { Language, Phrase } from 'localisation/phrases';
import { getLocalePhrase } from 'localisation/translations';
import { RendererVideo, CloudStatus, DialogType } from 'main/types';
import { stopPropagation } from 'renderer/rendererutils';
import { useIsVideoActionPending } from 'renderer/useVideoActions';
import { Button } from '../Button/Button';
import { Tooltip } from '../Tooltip/Tooltip';
import IconCount from './IconCount';
import { Dispatch, SetStateAction } from 'react';
import { MessageSquare, MessageSquareMore } from 'lucide-react';

type TagButtonProps = {
  language: Language;
  cloudStatus: CloudStatus;
  video: RendererVideo;
  setDialog: Dispatch<SetStateAction<DialogType>>;
  setTagDialogVideoTargetId: Dispatch<SetStateAction<string | null>>;
};

const TagButton = (props: TagButtonProps) => {
  const { video, language, cloudStatus, setTagDialogVideoTargetId, setDialog } =
    props;

  const isPending = useIsVideoActionPending();
  const noPermission = !cloudStatus.write && video.cloud;
  let tag = '';
  let icon = <MessageSquare size={18} />;

  let tooltip = noPermission
    ? getLocalePhrase(language, Phrase.GuildNoPermission)
    : getLocalePhrase(language, Phrase.TagButtonTooltip);

  if (video.tag) {
    tag = video.tag;
    icon = <MessageSquareMore size={18} />;

    if (tag.length > 50) {
      tooltip = `${tag.slice(0, 50)}...`;
    } else {
      tooltip = tag;
    }
  }

  return (
    <Tooltip content={tooltip}>
      <div>
        <Button
          variant="ghost"
          size="xs"
          className="w-9 p-0"
          disabled={noPermission}
          onClick={(event) => {
            stopPropagation(event);
            setTagDialogVideoTargetId(video.uniqueId);
            setDialog(DialogType.TAG);
          }}
        >
          <IconCount
            icon={icon}
            count={video.tag ? 1 : 0}
            total={1}
            pending={isPending([video], 'tag')}
          />
        </Button>
      </div>
    </Tooltip>
  );
};

export default TagButton;
