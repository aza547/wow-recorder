import { Language, Phrase } from 'localisation/phrases';
import { getLocalePhrase } from 'localisation/translations';
import { DialogType, RendererVideo } from 'main/types';
import { stopPropagation } from 'renderer/rendererutils';
import { useIsVideoActionPending } from 'renderer/useVideoActions';
import { Button } from '../Button/Button';
import { Tooltip } from '../Tooltip/Tooltip';
import IconCount from './IconCount';
import { LockKeyhole, LockOpen } from 'lucide-react';

type MultiLockButtonProps = {
  language: Language;
  parent: RendererVideo;
  setDialog: (dialog: DialogType) => void;
  setLockDialogVideoTargetId: (id: string | null) => void;
};

const MultiLockButton = (props: MultiLockButtonProps) => {
  const { language, parent, setDialog, setLockDialogVideoTargetId } = props;

  const isPending = useIsVideoActionPending();
  const group = [parent, ...parent.multiPov];

  const locked = group.filter((rv) => rv.isProtected).length;
  const total = group.length;

  const tooltip = getLocalePhrase(language, Phrase.OpenLockDialog);

  const icon = locked > 0 ? <LockKeyhole size={18} /> : <LockOpen size={18} />;

  return (
    <Tooltip content={tooltip}>
      <div>
        <Button
          variant="ghost"
          size="xs"
          className="w-9 p-0"
          onClick={(event) => {
            stopPropagation(event);
            setLockDialogVideoTargetId(parent.uniqueId);
            setDialog(DialogType.LOCK);
          }}
        >
          <IconCount
            icon={icon}
            count={locked}
            total={total}
            pending={isPending(group, 'protect')}
          />
        </Button>
      </div>
    </Tooltip>
  );
};

export default MultiLockButton;
