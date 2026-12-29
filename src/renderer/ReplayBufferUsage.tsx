import { configSchema, ConfigurationSchema } from 'config/configSchema';
import { History } from 'lucide-react';
import Progress from './components/Progress/Progress';
import { cn } from './components/utils';

type ReplayBufferUsageProps = {
  config: ConfigurationSchema;
  seconds: number;
  sizeMb: number;
  compact?: boolean;
};

/**
 * A bar showing how full the replay buffer is.
 */
const ReplayBufferUsage = ({
  config,
  seconds,
  sizeMb,
  compact = false,
}: ReplayBufferUsageProps) => {
  const max = config.customReplayBuffer
    ? config.customReplayBufferLength
    : configSchema.customReplayBufferLength.default;

  const usage = Math.min(seconds, max);
  const perc = max > 0 ? (100 * usage) / max : 0;

  return (
    <div className="flex flex-row items-center justify-start gap-x-2">
      <History
        size={compact ? 14 : 24}
        className={cn('text-foreground-lighter', compact && 'shrink-0')}
      />
      <Progress value={perc} className={compact ? 'h-1.5' : 'h-3'} />
      <span className="text-[11px] text-foreground font-semibold whitespace-nowrap tabular-nums">
        {`${usage}s / ${max}s (${Math.round(sizeMb)} MB)`}
      </span>
    </div>
  );
};

export default ReplayBufferUsage;
