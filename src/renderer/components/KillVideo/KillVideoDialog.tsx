import { RendererVideo } from 'main/types';
import { getLocalePhrase } from 'localisation/translations';
import { Language, Phrase } from 'localisation/phrases';
import React, { useMemo } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '../Dialog/Dialog';
import { getKillVideoSources, getVideoGroup } from '../../rendererutils';
import KillVideoEditor from './KillVideoEditor';
import { Tooltip } from '../Tooltip/Tooltip';
import { Info } from 'lucide-react';

interface IProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  targetVideoId: string | null;
  parentLookupMap: Map<string, RendererVideo>;
  language: Language;
  isLinux: boolean;
  hevcTranscodeEnabled: boolean; // Linux only.
  onOpenSettings: () => void;
}

/**
 * Stop files dropped anywhere on the dialog from making Electron navigate
 * to them. The editor handles drops that land on it.
 */
const preventFileDrop = (e: React.DragEvent) => {
  if (e.dataTransfer.types.includes('Files')) e.preventDefault();
};

const KillVideoDialog = (props: IProps) => {
  const {
    open,
    onOpenChange,
    targetVideoId,
    parentLookupMap,
    language,
    isLinux,
    hevcTranscodeEnabled,
    onOpenSettings,
  } = props;

  const sources = useMemo(() => {
    const group = getVideoGroup(targetVideoId, parentLookupMap);
    return getKillVideoSources(group);
  }, [targetVideoId, parentLookupMap]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        // A fixed height, so the editor fits it and never needs to scroll.
        className="flex flex-col max-w-[min(74vw,1280px)] w-[74vw] h-[92vh] overflow-hidden"
        onDragOver={preventFileDrop}
        onDrop={preventFileDrop}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {getLocalePhrase(language, Phrase.KillVideoCreatorTitle)}
            {/* What it does, kept out of the way rather than taking room. */}
            <Tooltip
              content={getLocalePhrase(language, Phrase.KillVideoDescription)}
              side="bottom"
              align="start"
              maxWidth={380}
            >
              <Info size={16} className="text-foreground-lighter" />
            </Tooltip>
          </DialogTitle>
        </DialogHeader>
        {sources.length > 1 && (
          <KillVideoEditor
            sources={sources}
            language={language}
            isLinux={isLinux}
            hevcTranscodeEnabled={hevcTranscodeEnabled}
            onOpenSettings={() => {
              onOpenChange(false);
              onOpenSettings();
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
};

export default KillVideoDialog;
