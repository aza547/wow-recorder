import { Language, Phrase } from 'localisation/phrases';
import { getLocalePhrase } from 'localisation/translations';
import { RendererVideo, DialogType } from 'main/types';
import { stopPropagation } from 'renderer/rendererutils';
import { useIsVideoActionPending } from 'renderer/useVideoActions';
import { Button } from '../Button/Button';
import { Tooltip } from '../Tooltip/Tooltip';
import IconCount from './IconCount';
import { Dispatch, SetStateAction } from 'react';
import { MessageSquare, MessageSquareMore } from 'lucide-react';

type MultiTagButtonProps = {
  language: Language;
  parent: RendererVideo;
  setDialog: Dispatch<SetStateAction<DialogType>>;
  setTagDialogVideoTargetId: Dispatch<SetStateAction<string | null>>;
};

const MultiTagButton = (props: MultiTagButtonProps) => {
  const { parent, language, setTagDialogVideoTargetId, setDialog } = props;
  const isPending = useIsVideoActionPending();
  const group = [parent, ...parent.multiPov];

  const tagged = group.filter((rv) => rv.tag).length;
  const total = group.length;

  const tooltip = getLocalePhrase(language, Phrase.OpenTagDialog);

  const icon =
    tagged > 0 ? <MessageSquareMore size={18} /> : <MessageSquare size={18} />;

  return (
    <Tooltip content={tooltip}>
      <div>
        <Button
          variant="ghost"
          size="xs"
          className="w-9 p-0"
          onClick={(event) => {
            stopPropagation(event);
            setTagDialogVideoTargetId(parent.uniqueId);
            setDialog(DialogType.TAG);
          }}
        >
          <IconCount
            icon={icon}
            count={tagged}
            total={total}
            pending={isPending(group, 'tag')}
          />
        </Button>
      </div>
    </Tooltip>
  );
};

export default MultiTagButton;
