import { getLocalePhrase } from 'localisation/translations';
import { Language, Phrase } from 'localisation/phrases';
import {
  CalendarDays,
  Eye,
  Joystick,
  Gamepad2,
  Hash,
  Hourglass,
  MapPinned,
  Swords,
  Trophy,
  Zap,
} from 'lucide-react';
import { ReactNode } from 'react';

type HeaderLabelProps = {
  icon: ReactNode;
  children: ReactNode;
};

/**
 * An icon and label which truncates if the column is too narrow for it.
 */
const HeaderLabel = ({ icon, children }: HeaderLabelProps) => (
  <span className="flex min-w-0 gap-x-1">
    <span className="shrink-0">{icon}</span>
    <span className="truncate">{children}</span>
  </span>
);

export const EncounterHeader = (language: Language) => (
  <HeaderLabel icon={<Gamepad2 />}>
    {getLocalePhrase(language, Phrase.TableHeaderEncounter)}
  </HeaderLabel>
);

export const ResultHeader = (language: Language) => (
  <HeaderLabel icon={<Trophy />}>
    {getLocalePhrase(language, Phrase.TableHeaderResult)}
  </HeaderLabel>
);

export const PullHeader = (language: Language) => (
  <HeaderLabel icon={<Hash />}>
    {getLocalePhrase(language, Phrase.TableHeaderPull)}
  </HeaderLabel>
);

export const DifficultyHeader = (language: Language) => (
  <HeaderLabel icon={<Swords />}>
    {getLocalePhrase(language, Phrase.TableHeaderDifficulty)}
  </HeaderLabel>
);

export const DurationHeader = (language: Language) => (
  <HeaderLabel icon={<Hourglass />}>
    {getLocalePhrase(language, Phrase.TableHeaderDuration)}
  </HeaderLabel>
);

export const DateHeader = (language: Language) => (
  <HeaderLabel icon={<CalendarDays />}>
    {getLocalePhrase(language, Phrase.TableHeaderDate)}
  </HeaderLabel>
);

export const ClippedAtHeader = (language: Language) => (
  <HeaderLabel icon={<CalendarDays />}>
    {getLocalePhrase(language, Phrase.ClippedAtLabel)}
  </HeaderLabel>
);

export const ViewpointsHeader = (language: Language) => (
  <HeaderLabel icon={<Eye />}>
    {getLocalePhrase(language, Phrase.TableHeaderViewpoints)}
  </HeaderLabel>
);

export const MapHeader = (language: Language) => (
  <HeaderLabel icon={<MapPinned />}>
    {getLocalePhrase(language, Phrase.TableHeaderMap)}
  </HeaderLabel>
);

export const LevelHeader = (language: Language) => (
  <HeaderLabel icon={<Swords />}>
    {getLocalePhrase(language, Phrase.TableHeaderDifficulty)}
  </HeaderLabel>
);

export const AffixesHeader = () => (
  <HeaderLabel icon={<Zap />}>Affixes</HeaderLabel>
);

export const TypeHeader = (language: Language) => (
  <HeaderLabel icon={<Joystick />}>
    {getLocalePhrase(language, Phrase.TableHeaderType)}
  </HeaderLabel>
);

export const ActivityHeader = (language: Language) => (
  <HeaderLabel icon={<Gamepad2 />}>
    {getLocalePhrase(language, Phrase.Activity)}
  </HeaderLabel>
);

export const DetailsHeader = () => (
  <span className="inline-flex gap-x-1"></span>
);
