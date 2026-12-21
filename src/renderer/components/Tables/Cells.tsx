import { CellContext, stockFeatures } from '@tanstack/react-table';
import {
  CloudStatus,
  DialogType,
  Flavour,
  RendererClip,
  RendererVideo,
} from 'main/types';
import {
  getVideoResultText,
  getResultColor,
  getFormattedDuration,
  dateToHumanReadable,
  stopPropagation,
  countUniqueViewpoints,
  getPlayerClass,
  getPlayerName,
  getPlayerSpecID,
  getWoWClassColor,
  povDiskFirstNameSort,
  getActivityName,
  isManualUtil,
  getKillVideoSources,
} from 'renderer/rendererutils';
import { Box } from '@mui/material';
import { affixImages, classImages, specImages } from 'renderer/images';
import { Language, Phrase } from 'localisation/phrases';
import { Button } from '../Button/Button';
import { Tooltip } from '../Tooltip/Tooltip';
import { getLocalePhrase } from 'localisation/translations';
import {
  Clapperboard,
  ExternalLink,
  LockKeyhole,
  LockOpen,
  MessageSquare,
  MessageSquareMore,
} from 'lucide-react';
import { Dispatch, ReactNode, SetStateAction } from 'react';
import {
  calibrationChamberEncounters,
  dungeonAffixesById,
} from 'main/constants';
import wcrIcon from '../../../../assets/icon/small-icon.png';
import LockButton from './LockButton';
import TagButton from './TagButton';
import MultiLockButton from './MultiLockButton';
import SaveIcon from '@mui/icons-material/Save';
import CloudIcon from '@mui/icons-material/Cloud';
import MultiTagButton from './MultiTagButton';

export const populateResultCell = (
  info: CellContext<typeof stockFeatures, RendererVideo, unknown>,
  language: Language,
) => {
  const video = info.getValue() as RendererVideo;
  const resultText = getVideoResultText(video, language);
  const resultColor = getResultColor(video);

  return (
    <span
      className="text-white font-sans font-semibold text-sm text-shadow-instance text-center"
      style={{ color: resultColor }}
    >
      {resultText}
    </span>
  );
};

export const populateDurationCell = (
  info: CellContext<typeof stockFeatures, RendererVideo, unknown>,
) => {
  const rawValue = info.getValue() as RendererVideo;
  return getFormattedDuration(rawValue);
};

export const populateEncounterNameCell = (
  info: CellContext<typeof stockFeatures, RendererVideo, unknown>,
) => {
  const { encounterID } = info.row.original;

  // The calibration chamber encounter names describe the dummy setup, e.g.
  // "5 Enemies, 5 Minutes, Stacked", which is super ugly.
  const isCalibrationChamber =
    encounterID !== undefined &&
    calibrationChamberEncounters.includes(encounterID);

  const encounter = isCalibrationChamber
    ? 'Calibration Chamber'
    : (info.getValue() as string);

  return <div className="truncate">{encounter}</div>;
};

export const populateMapCell = (
  info: CellContext<typeof stockFeatures, RendererVideo, unknown>,
) => {
  const map = info.getValue() as string;
  return <div className="truncate">{map}</div>;
};

export const populateDateCell = (
  info: CellContext<typeof stockFeatures, RendererVideo, unknown>,
) => {
  const date = info.getValue() as Date;
  return <div className="truncate">{dateToHumanReadable(date)}</div>;
};

export const populateActivityCell = (
  info: CellContext<typeof stockFeatures, RendererVideo, unknown>,
  language: Language,
) => {
  const video = info.getValue() as RendererVideo;
  const activity = getActivityName(video, language);
  return <div className="truncate">{activity}</div>;
};

export const populateDetailsCell = (
  ctx: CellContext<typeof stockFeatures, RendererVideo, unknown>,
  language: Language,
  cloudStatus: CloudStatus,
  setVideoState: Dispatch<SetStateAction<RendererVideo[]>>,
  setDialog: Dispatch<SetStateAction<DialogType>>,
  setLockDialogVideoTargetId: Dispatch<SetStateAction<string | null>>,
  setTagDialogVideoTargetId: Dispatch<SetStateAction<string | null>>,
) => {
  const video = ctx.row.original;
  const group = [video, ...video.multiPov];

  return (
    <Box className="inline-flex">
      {group.length > 1 ? (
        <MultiLockButton
          language={language}
          parent={video}
          setDialog={setDialog}
          setLockDialogVideoTargetId={setLockDialogVideoTargetId}
        />
      ) : (
        <LockButton
          language={language}
          cloudStatus={cloudStatus}
          video={video}
          setVideoState={setVideoState}
        />
      )}

      {group.length > 1 ? (
        <MultiTagButton
          language={language}
          parent={video}
          setDialog={setDialog}
          setTagDialogVideoTargetId={setTagDialogVideoTargetId}
        />
      ) : (
        <TagButton
          language={language}
          cloudStatus={cloudStatus}
          video={video}
          setDialog={setDialog}
          setTagDialogVideoTargetId={setTagDialogVideoTargetId}
        />
      )}
    </Box>
  );
};

export const populateSourceCell = (
  ctx: CellContext<typeof stockFeatures, RendererVideo, unknown>,
  language: Language,
  getClipParent: (clip: RendererClip) => RendererVideo | undefined,
  goToClipParent: (clip: RendererClip) => void,
) => {
  const clip = ctx.getValue() as RendererClip;
  const parent = getClipParent(clip);
  const disabled = parent === undefined;

  const tooltip = disabled
    ? getLocalePhrase(language, Phrase.ClipSourceUnavailableTooltip)
    : getLocalePhrase(language, Phrase.ClipSourceTooltip);

  const goToSource = (e: React.MouseEvent<HTMLButtonElement>) => {
    stopPropagation(e);
    goToClipParent(clip);
  };

  return (
    <Box className="inline-flex">
      <Tooltip content={tooltip}>
        <div>
          <Button
            variant="ghost"
            size="xs"
            onClick={goToSource}
            disabled={disabled}
          >
            <ExternalLink size={18} />
          </Button>
        </div>
      </Tooltip>
    </Box>
  );
};

export const populateKillVideoCell = (
  ctx: CellContext<typeof stockFeatures, RendererVideo, unknown>,
  language: Language,
  setDialog: Dispatch<SetStateAction<DialogType>>,
  setKillVideoDialogVideoTargetId: Dispatch<SetStateAction<string | null>>,
) => {
  const video = ctx.getValue() as RendererVideo;
  const sources = getKillVideoSources([video, ...video.multiPov]);
  const disabled = sources.length < 2;

  let tooltip = getLocalePhrase(language, Phrase.KillVideoCreatorTooltip);

  if (disabled) {
    tooltip = getLocalePhrase(
      language,
      Phrase.KillVideoCreatorTooltipNotEnoughPov,
    );
  }

  return (
    <Box className="inline-flex">
      <Tooltip content={tooltip}>
        <span className={disabled ? 'cursor-not-allowed' : undefined}>
          <Button
            variant="ghost"
            size="xs"
            disabled={disabled}
            onClick={(event) => {
              stopPropagation(event);
              setKillVideoDialogVideoTargetId(video.uniqueId);
              setDialog(DialogType.KILL);
            }}
          >
            <Clapperboard size={18} />
          </Button>
        </span>
      </Tooltip>
    </Box>
  );
};

export const populateLevelCell = (
  info: CellContext<typeof stockFeatures, RendererVideo, unknown>,
) => {
  const video = info.getValue() as RendererVideo;
  return `+${video.keystoneLevel || video.level || 0}`;
};

export const populateAffixesCell = (
  info: CellContext<typeof stockFeatures, RendererVideo, unknown>,
) => {
  const video = info.getValue() as RendererVideo;

  const renderAffix = (id: number) => {
    const affixName = dungeonAffixesById[id];
    const affixImage = affixImages[id as keyof typeof affixImages];

    return (
      <Tooltip content={affixName} key={affixName}>
        <Box
          key={affixName}
          component="img"
          src={affixImage}
          sx={{
            height: '25px',
            width: '25px',
            border: '1px solid black',
            borderRadius: '15%',
            boxSizing: 'border-box',
            objectFit: 'cover',
          }}
        />
      </Tooltip>
    );
  };

  if (!video.affixes) {
    return <></>;
  }

  return (
    <div className="flex flex-row">{video.affixes.sort().map(renderAffix)}</div>
  );
};

export const populateViewpointCell = (
  info: CellContext<typeof stockFeatures, RendererVideo, unknown>,
  language: Language,
) => {
  const video = info.getValue() as RendererVideo;
  const count = countUniqueViewpoints(video);

  // Prioritize the any videos with a disk copy as that's likely to be the
  // local users viewpoint so most relevant to them.
  const povs = [video, ...video.multiPov].sort(povDiskFirstNameSort);
  const first = povs[0];

  const { player } = first;

  if (!player || !player._specID) {
    // We don't have enough to render a spec icon and name, e.g. a manual
    // recording or advanced combat logging is disabled.
    if (count > 1) {
      // Still useful to know there are multiple viewpoints.
      return <div>{count}</div>;
    }

    // Manual recordings never have log data, so only suggest checking
    // advanced combat logging for activities that should have had it.
    let tooltip = getLocalePhrase(language, Phrase.ViewpointNoLogDataTooltip);

    if (!isManualUtil(video)) {
      tooltip += ` ${getLocalePhrase(language, Phrase.ViewpointNoLogDataCheckAdvancedLogging)}`;
    }

    return (
      <Tooltip content={tooltip}>
        <div className="truncate text-foreground">
          {getLocalePhrase(language, Phrase.ViewpointNoLogData)}
        </div>
      </Tooltip>
    );
  }

  const playerClass = getPlayerClass(first);
  let playerName = getPlayerName(first);
  let playerClassColor = getWoWClassColor(playerClass);

  let specIcon;

  if (video.flavour === Flavour.Forever) {
    specIcon = classImages[playerClass];
  } else {
    const playerSpecID = getPlayerSpecID(first);
    specIcon = specImages[playerSpecID as keyof typeof specImages];
  }

  if (playerName === 'WCR Multipov Name') {
    playerName = 'Multi-viewpoint';
    playerClassColor = '#bb4420';
    specIcon = wcrIcon;
  }

  const renderSpecAndName = () => {
    return (
      <>
        <Box
          key={player._GUID}
          component="img"
          src={specIcon}
          className="bg-background-higher"
          sx={{
            display: 'flex',
            height: '25px',
            width: '25px',
            border: '1px solid black',
            borderRadius: '15%',
            boxSizing: 'border-box',
            objectFit: 'cover',
          }}
        />
        <div
          className="font-sans font-semibold text-md text-shadow-instance mx-1 truncate"
          style={{ color: playerClassColor }}
        >
          {playerName}
        </div>
      </>
    );
  };

  const renderRemainingCount = () => {
    if (count > 1) return <div>{`+${count - 1}`}</div>;
    return <></>;
  };

  return (
    <div className="flex truncate">
      {renderSpecAndName()}
      {renderRemainingCount()}
    </div>
  );
};

export const populateTagCell = (
  ctx: CellContext<typeof stockFeatures, RendererVideo, unknown>,
) => {
  const { row } = ctx;
  const { tag } = row.original;

  const icon = tag ? (
    <MessageSquareMore size={18} />
  ) : (
    <MessageSquare size={18} />
  );

  return <div className="flex justify-center items-center">{icon}</div>;
};

export const populateStorageCell = (
  ctx: CellContext<typeof stockFeatures, RendererVideo, unknown>,
) => {
  const { row } = ctx;
  const { cloud } = row.original;

  const icon = cloud ? (
    <CloudIcon
      sx={{
        height: '18px',
        width: '18px',
        color: 'white',
        opacity: 0.3,
        marginBottom: '3px',
      }}
    />
  ) : (
    <SaveIcon
      sx={{
        height: '18px',
        width: '18px',
        color: 'white',
        opacity: 0.3,
        marginBottom: '3px',
      }}
    />
  );

  return <div className="flex justify-center items-center">{icon}</div>;
};

export const populatePlayerCell = (
  info: CellContext<typeof stockFeatures, RendererVideo, unknown>,
  language: Language,
) => {
  const video = info.getValue() as RendererVideo;
  const { player } = video;

  if (!player || !player._specID) {
    return <div>{getLocalePhrase(language, Phrase.Unknown)}</div>;
  }

  const playerClass = getPlayerClass(video);
  const playerName = getPlayerName(video);
  const playerClassColor = getWoWClassColor(playerClass);

  let specIcon;

  if (video.flavour === Flavour.Forever) {
    specIcon = classImages[playerClass];
  } else {
    const playerSpecID = getPlayerSpecID(video);
    specIcon = specImages[playerSpecID as keyof typeof specImages];
  }

  const renderSpecAndName = () => {
    return (
      <div className="flex items-center pl-2 min-w-0">
        <Box
          component="img"
          src={specIcon}
          className="bg-background-higher shrink-0"
          sx={{
            height: '25px',
            width: '25px',
            border: '1px solid black',
            borderRadius: '15%',
            boxSizing: 'border-box',
            objectFit: 'cover',
          }}
        />

        <div
          className="font-sans font-semibold text-sm text-shadow-instance mx-1 truncate min-w-0"
          style={{ color: playerClassColor }}
        >
          {playerName}
        </div>
      </div>
    );
  };

  return <div className="flex truncate">{renderSpecAndName()}</div>;
};

export const populateTagStatusCell = (
  info: CellContext<typeof stockFeatures, RendererVideo, unknown>,
  language: Language,
) => {
  const { row } = info;
  const { tag } = row.original;
  const text = tag ? tag : getLocalePhrase(language, Phrase.NoCustomTag);
  return <div className="truncate text-sm mx-2">{text}</div>;
};

export const populateLockCell = (
  ctx: CellContext<typeof stockFeatures, RendererVideo, unknown>,
) => {
  const video = ctx.getValue() as RendererVideo;
  const { isProtected } = video;

  const icon = isProtected ? <LockKeyhole size={18} /> : <LockOpen size={18} />;

  return <div className="flex justify-center items-center">{icon}</div>;
};

/**
 * An icon followed by a muted text label, as used in the dialog tables.
 */
export const populateLabelledIconCell = (icon: ReactNode, label: string) => (
  <div className="flex items-center gap-2 text-sm">
    {icon}
    <span className="text-white/40">{label}</span>
  </div>
);

export const populateLockLabelCell = (
  ctx: CellContext<typeof stockFeatures, RendererVideo, unknown>,
  language: Language,
) =>
  populateLabelledIconCell(
    populateLockCell(ctx),
    getLocalePhrase(
      language,
      ctx.row.original.isProtected ? Phrase.Locked : Phrase.Unlocked,
    ),
  );

export const populateStorageLabelCell = (
  ctx: CellContext<typeof stockFeatures, RendererVideo, unknown>,
  language: Language,
) =>
  populateLabelledIconCell(
    populateStorageCell(ctx),
    getLocalePhrase(
      language,
      ctx.row.original.cloud ? Phrase.Cloud : Phrase.Disk,
    ),
  );

export const populateLockedStatusCell = (
  info: CellContext<typeof stockFeatures, RendererVideo, unknown>,
  language: Language,
) => {
  const { row } = info;
  const { isProtected } = row.original;

  if (isProtected) {
    return (
      <div className="flex truncate text-sm">
        {getLocalePhrase(language, Phrase.SafeFromAutomaticDeletion)}
      </div>
    );
  }
  return (
    <div className="flex truncate text-sm">
      {getLocalePhrase(language, Phrase.EligibleForAutomaticDeletion)}
    </div>
  );
};
