import { useEffect, useState } from 'react';
import { Info } from 'lucide-react';
import { AppState, RecorderPerformance } from 'main/types';
import { Phrase } from 'localisation/phrases';
import { getLocalePhrase } from 'localisation/translations';
import Label from './components/Label/Label';
import TextBanner from './components/TextBanner/TextBanner';
import { Tooltip } from './components/Tooltip/Tooltip';
import { cn } from './components/utils';
import PerformanceGraph, { PerformanceGraphPoint } from './PerformanceGraph';

const ipc = window.electron.ipcRenderer;
const pollIntervalMs = 1000;

// Shortens large numbers, e.g. 31000 to 31K.
const compactFormat = new Intl.NumberFormat('en', { notation: 'compact' });

// Losing this percentage of frames fills the history graph.
const maxLostFramesPercentage = 10;

interface IProps {
  appState: AppState;
}

type Severity = 'ok' | 'warning' | 'error';

type Stat = {
  label: Phrase;
  description: Phrase;
  value: string;
  detail: string;
  severity: Severity;
  history: PerformanceGraphPoint[]; // Oldest first.
  axisMax: string; // The value at the top of the graph.
  historySeverity?: Severity; // If different to that of the current value.
};

// The thresholds here all match those used in the OBS stats window.
const getFpsSeverity = (active: number, target: number): Severity => {
  if (active < target * 0.8) return 'error';
  if (active < target * 0.95) return 'warning';
  return 'ok';
};

const getRenderTimeSeverity = (
  renderTime: number,
  available: number,
): Severity => {
  if (renderTime > available) return 'error';
  if (renderTime > available * 0.75) return 'warning';
  return 'ok';
};

const getLostFramesSeverity = (percentage: number): Severity => {
  if (percentage > 5) return 'error';
  if (percentage > 1) return 'warning';
  return 'ok';
};

const getPercentage = (value: number, total: number) =>
  total > 0 ? (100 * value) / total : 0;

/**
 * Shows how well the recorder is keeping up. The main process does the
 * sampling, so the history isn't lost when this is unmounted.
 */
const PerformancePanel = (props: IProps) => {
  const { appState } = props;
  const { language } = appState;

  // Undefined until the first poll, and null if the recorder isn't running.
  const [latest, setLatest] = useState<RecorderPerformance | null>();

  useEffect(() => {
    let mounted = true;

    const poll = async () => {
      const performance = await ipc.getPerformance();
      if (mounted) setLatest(performance);
    };

    poll();
    const timer = setInterval(poll, pollIntervalMs);

    return () => {
      mounted = false;
      clearInterval(timer);
    };
  }, []);

  if (latest === undefined) {
    return <></>;
  }

  if (latest === null) {
    return (
      <TextBanner>
        {getLocalePhrase(language, Phrase.PerformanceInactive)}
      </TextBanner>
    );
  }

  const samples = latest.history;

  const getFpsStat = (): Stat => ({
    label: Phrase.PerformanceFpsLabel,
    description: Phrase.PerformanceFpsDescription,
    value: latest.activeFps.toFixed(0),
    detail: `/ ${latest.targetFps} fps`,
    severity: getFpsSeverity(latest.activeFps, latest.targetFps),
    history: samples.map((s) => ({
      secondsAgo: s.secondsAgo,
      value: s.activeFps / s.targetFps,
      text: `${s.activeFps.toFixed(0)} fps`,
    })),
    axisMax: `${latest.targetFps} fps`,
  });

  const getRenderTimeStat = (): Stat => {
    const available = 1000 / latest.targetFps;

    return {
      label: Phrase.PerformanceRenderTimeLabel,
      description: Phrase.PerformanceRenderTimeDescription,
      value: latest.renderTimeMs.toFixed(1),
      detail: `/ ${available.toFixed(1)} ms`,
      severity: getRenderTimeSeverity(latest.renderTimeMs, available),
      history: samples.map((s) => ({
        secondsAgo: s.secondsAgo,
        value: (s.renderTimeMs * s.targetFps) / 1000,
        text: `${s.renderTimeMs.toFixed(1)} ms`,
      })),
      axisMax: `${available.toFixed(1)} ms`,
    };
  };

  const getLostFramesStat = (
    base: Pick<Stat, 'label' | 'description'>,
    lostKey: 'missed' | 'skipped',
    totalKey: 'rendered' | 'encoded',
    percentageKey: 'missedPercentage' | 'skippedPercentage',
    averageKey: 'averageMissedPercentage' | 'averageSkippedPercentage',
  ): Stat => {
    const lost = latest.frames[lostKey];
    const total = latest.frames[totalKey];

    return {
      ...base,
      value: `${lost}`,
      detail: `/ ${compactFormat.format(total)}`,
      severity: getLostFramesSeverity(getPercentage(lost, total)),
      history: samples.map((s) => ({
        secondsAgo: s.secondsAgo,
        value: s[percentageKey] / maxLostFramesPercentage,
        text: `${s[percentageKey].toFixed(1)}%`,
      })),
      axisMax: `${maxLostFramesPercentage}%`,
      // The value can cover far longer than the graph, which can hide a recent
      // problem. So judge the graph on what it displays.
      historySeverity: getLostFramesSeverity(latest[averageKey]),
    };
  };

  const renderStat = (stat: Stat) => {
    const { label, description, value, detail, severity, history } = stat;
    const { historySeverity = severity, axisMax } = stat;

    return (
      <div key={label} className="flex flex-col min-w-0">
        <Label className="flex items-center">
          {getLocalePhrase(language, label)}
          <Tooltip
            content={getLocalePhrase(language, description)}
            side="bottom"
            maxWidth={400}
          >
            <Info size={20} className="inline-flex ml-2" />
          </Tooltip>
        </Label>
        <div className="flex items-center h-20 pl-4 pr-2 gap-x-2 rounded-md border border-background bg-card/50">
          <div
            className={cn(
              'flex items-baseline min-w-36 shrink-0 gap-x-1.5 tabular-nums whitespace-nowrap text-foreground-lighter',
              {
                'text-warning': severity === 'warning',
                'text-error-text': severity === 'error',
              },
            )}
          >
            <span className="text-3xl font-semibold">{value}</span>
            <span className="text-xs text-card-foreground/70">{detail}</span>
          </div>
          <div
            className={cn('flex-1 min-w-0 tabular-nums', {
              'text-success': historySeverity === 'ok',
              'text-warning': historySeverity === 'warning',
              'text-error-text': historySeverity === 'error',
            })}
          >
            <PerformanceGraph
              points={history}
              seconds={latest.historySeconds}
              max={axisMax}
            />
          </div>
        </div>
      </div>
    );
  };

  const stats = [
    getFpsStat(),
    getRenderTimeStat(),
    getLostFramesStat(
      {
        label: Phrase.PerformanceMissedFramesLabel,
        description: Phrase.PerformanceMissedFramesDescription,
      },
      'missed',
      'rendered',
      'missedPercentage',
      'averageMissedPercentage',
    ),
    getLostFramesStat(
      {
        label: Phrase.PerformanceSkippedFramesLabel,
        description: Phrase.PerformanceSkippedFramesDescription,
      },
      'skipped',
      'encoded',
      'skippedPercentage',
      'averageSkippedPercentage',
    ),
  ];

  return (
    <div className="grid w-full max-w-4xl grid-cols-2 gap-x-8 gap-y-4">
      {stats.map(renderStat)}
    </div>
  );
};

export default PerformancePanel;
