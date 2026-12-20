import { RendererVideo } from 'main/types';
import { getLocalePhrase } from 'localisation/translations';
import { Language, Phrase } from 'localisation/phrases';
import React, { useMemo } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from './components/Dialog/Dialog';
import { getKillVideoSources, getVideoGroup } from './rendererutils';
import KillVideoEditor from './components/KillVideo/KillVideoEditor';

interface IProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  targetVideoId: string | null;
  parentLookupMap: Map<string, RendererVideo>;
  language: Language;
}

/**
 * Stop files dropped anywhere on the dialog from making Electron navigate
 * to them. The editor handles drops that land on it.
 */
const preventFileDrop = (e: React.DragEvent) => {
  if (e.dataTransfer.types.includes('Files')) e.preventDefault();
};

const KillVideoDialog = (props: IProps) => {
  const { open, onOpenChange, targetVideoId, parentLookupMap, language } =
    props;

  const sources = useMemo(() => {
    const group = getVideoGroup(targetVideoId, parentLookupMap);
    return getKillVideoSources(group);
  }, [targetVideoId, parentLookupMap]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-w-[min(92vw,1600px)] w-[92vw] max-h-[94vh] overflow-y-auto"
        onDragOver={preventFileDrop}
        onDrop={preventFileDrop}
      >
        <DialogHeader>
          <DialogTitle>
            {getLocalePhrase(language, Phrase.KillVideoCreatorTitle)}
          </DialogTitle>
          <div className="text-sm text-foreground-lighter text-left">
            {getLocalePhrase(language, Phrase.KillVideoDescription)}
          </div>
        </DialogHeader>
        {sources.length > 1 && (
          <KillVideoEditor sources={sources} language={language} />
        )}
      </DialogContent>
    </Dialog>
  );
};

export default KillVideoDialog;
