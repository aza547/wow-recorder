import { useEffect, useState } from 'react';
import { Info } from 'lucide-react';
import { AppState, RecorderPerformance } from 'main/types';
import { Phrase } from 'localisation/phrases';
import { getLocalePhrase } from 'localisation/translations';
import Label from './components/Label/Label';
import { Tooltip } from './components/Tooltip/Tooltip';
import { cn } from './components/utils';
import PerformanceGraph, { PerformanceGraphPoint } from './PerformanceGraph';

const ipc = window.electron.ipcRenderer;
const pollIntervalMs = 1000;
const historySeconds = 60;

// Shortens large numbers, e.g. 31000 to 31K.
const compactFormat = new Intl.NumberFormat('en', { notation: 'compact' });

// Losing this percentage of frames in a second fills the history graph.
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
 * Get the time of a sample relative to the latest one, given that they're
 * taken every second.
 */
const getSampleTime = (samples: RecorderPerformance[], index: number) =>
  index - (samples.length - 1);

/**
 * Get the percentage of frames lost between each sample.
 */
const getLostFramesHistory = (
  samples: RecorderPerformance[],
  lostKey: 'missed' | 'skipped',
  totalKey: 'rendered' | 'encoded',
) =>
  samples.flatMap((sample, index) => {
    const current = sample.frames;
    const previous = samples[index - 1]?.frames;

    // The counts go backwards if the recorder restarted between samples.
    if (!current || !previous || current[totalKey] < previous[totalKey]) {
      return [];
    }

    const lost = current[lostKey] - previous[lostKey];
    const total = current[totalKey] - previous[totalKey];
    const percentage = getPercentage(lost, total);
    return [{ time: getSampleTime(samples, index), lost, total, percentage }];
  });

/**
 * Shows how well the recorder is keeping up. The main process does the
 * sampling, so the history isn't lost when this is unmounted.
 */
const PerformancePanel = (props: IProps) => {
  const { appState } = props;
  const { language } = appState;
  const [samples, setSamples] = useState<RecorderPerformance[]>([]);

  useEffect(() => {
    let mounted = true;

    const poll = async () => {
      const history = await ipc.getPerformanceHistory();
      if (mounted) setSamples(history);
    };

    poll();
    const timer = setInterval(poll, pollIntervalMs);

    return () => {
      mounted = false;
      clearInterval(timer);
    };
  }, []);

  const latest = samples.at(-1);

  const getFpsStat = (): Stat => {
    const stat: Stat = {
      label: Phrase.PerformanceFpsLabel,
      description: Phrase.PerformanceFpsDescription,
      value: '-',
      detail: '',
      severity: 'ok',
      history: samples.map((s, index) => ({
        time: getSampleTime(samples, index),
        value: s.activeFps / s.targetFps,
        text: s.activeFps.toFixed(0),
      })),
      axisMax: '',
    };

    if (latest) {
      stat.value = latest.activeFps.toFixed(0);
      stat.detail = `/ ${latest.targetFps}`;
      stat.axisMax = `${latest.targetFps}`;
      stat.severity = getFpsSeverity(latest.activeFps, latest.targetFps);
    }

    return stat;
  };

  const getRenderTimeStat = (): Stat => {
    const stat: Stat = {
      label: Phrase.PerformanceRenderTimeLabel,
      description: Phrase.PerformanceRenderTimeDescription,
      value: '-',
      detail: '',
      severity: 'ok',
      history: samples.map((s, index) => ({
        time: getSampleTime(samples, index),
        value: (s.renderTimeMs * s.targetFps) / 1000,
        text: `${s.renderTimeMs.toFixed(1)} ms`,
      })),
      axisMax: '',
    };

    if (latest) {
      const available = 1000 / latest.targetFps;
      stat.value = latest.renderTimeMs.toFixed(1);
      stat.detail = `/ ${available.toFixed(1)} ms`;
      stat.axisMax = available.toFixed(1);
      stat.severity = getRenderTimeSeverity(latest.renderTimeMs, available);
    }

    return stat;
  };

  const getLostFramesStat = (
    base: Pick<Stat, 'label' | 'description'>,
    lostKey: 'missed' | 'skipped',
    totalKey: 'rendered' | 'encoded',
  ): Stat => {
    const stat: Stat = {
      ...base,
      value: '-',
      detail: '',
      severity: 'ok',
      history: [],
      axisMax: `${maxLostFramesPercentage}%`,
    };

    if (latest?.frames) {
      const lost = latest.frames[lostKey];
      const total = latest.frames[totalKey];
      const percentage = getPercentage(lost, total);
      stat.value = `${lost}`;
      stat.detail = `/ ${compactFormat.format(total)}`;
      stat.severity = getLostFramesSeverity(percentage);

      const history = getLostFramesHistory(samples, lostKey, totalKey);

      stat.history = history.map((h) => ({
        time: h.time,
        value: h.percentage / maxLostFramesPercentage,
        text: `${h.percentage.toFixed(1)}% (${h.lost} / ${h.total})`,
      }));

      // The value covers the whole time the recorder has been running, which
      // can hide a recent problem. So judge the graph on what it displays.
      const recentLost = history.reduce((sum, h) => sum + h.lost, 0);
      const recentTotal = history.reduce((sum, h) => sum + h.total, 0);
      stat.historySeverity = getLostFramesSeverity(
        getPercentage(recentLost, recentTotal),
      );
    }

    return stat;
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
              seconds={historySeconds}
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
    ),
    getLostFramesStat(
      {
        label: Phrase.PerformanceSkippedFramesLabel,
        description: Phrase.PerformanceSkippedFramesDescription,
      },
      'skipped',
      'encoded',
    ),
  ];

  return (
    <div className="grid w-full max-w-4xl grid-cols-2 gap-x-8 gap-y-4">
      {stats.map(renderStat)}
    </div>
  );
};

export default PerformancePanel;
