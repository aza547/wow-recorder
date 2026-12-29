import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { secToMmSs } from './rendererutils';

const height = 64;
const xAxisHeight = 18;
const margin = { top: 8, right: 16, bottom: 0, left: 0 };
const plotHeight = height - xAxisHeight - margin.top;

const axisStyle = { stroke: 'hsl(var(--foreground))', strokeOpacity: 0.3 };
const tick = { fill: 'hsl(var(--card-foreground) / 0.6)', fontSize: 10 };

export type PerformanceGraphPoint = {
  secondsAgo: number;
  value: number; // As a proportion of the top of the graph.
  text: string; // Shown when hovering over the point.
};

interface IProps {
  points: PerformanceGraphPoint[];
  seconds: number; // The period of time to show.
  max: string; // Label for the top of the graph.
}

/**
 * Limit the value to what fits on the graph, and snap it to a whole pixel so
 * that flat lines are drawn crisply.
 */
const getPlottedValue = ({ value }: Partial<PerformanceGraphPoint>) => {
  if (value === undefined) return null;
  const clamped = Math.min(Math.max(value, 0), 1);
  return Math.round(clamped * plotHeight) / plotHeight;
};

// Recharts doesn't draw the axes if there isn't any data.
const emptyData = [{ secondsAgo: 0 }];

/**
 * There is only one point when the recorder has just started. That would be
 * drawn as a dot at the end of the graph, so stretch it to a flat line.
 */
const getData = (points: PerformanceGraphPoint[], seconds: number) => {
  if (points.length < 1) return emptyData;
  if (points.length > 1) return points;
  return [{ ...points[0], secondsAgo: seconds }, points[0]];
};

const formatTime = (secondsAgo: number) =>
  `${secondsAgo > 0 ? '-' : ''}${secToMmSs(secondsAgo)}`;

/**
 * A small line graph, drawn in the current text color.
 */
const PerformanceGraph = ({ points, seconds, max }: IProps) => (
  <ResponsiveContainer width="100%" height={height}>
    <AreaChart
      data={getData(points, seconds)}
      margin={margin}
      accessibilityLayer={false}
    >
      <CartesianGrid vertical={false} {...axisStyle} />
      <XAxis
        dataKey="secondsAgo"
        type="number"
        domain={[0, seconds]}
        ticks={[0, seconds]}
        reversed
        interval={0}
        height={xAxisHeight}
        tickFormatter={formatTime}
        tick={tick}
        tickLine={false}
        axisLine={axisStyle}
      />
      <YAxis
        type="number"
        domain={[0, 1]}
        ticks={[0, 1]}
        interval={0}
        width={48}
        // Needed for the axis to be drawn without data. Otherwise leave it off, as
        // it clips the line at the edges of the graph.
        allowDataOverflow={points.length === 0}
        // Non-breaking spaces, as otherwise long labels can wrap.
        tickFormatter={(value: number) =>
          value === 0 ? '' : max.replaceAll(' ', '\u00a0')
        }
        tick={tick}
        tickLine={false}
        axisLine={axisStyle}
      />
      <Tooltip
        isAnimationActive={false}
        cursor={points.length > 0 && axisStyle}
        // Above the graph so that it doesn't cover the line, and centered on the
        // point (with the translate below). Allowing it to escape prevents it
        // flipping between the left and right of the point.
        position={{ y: -24 }}
        offset={0}
        allowEscapeViewBox={{ x: true, y: true }}
        content={({ active, payload }) => {
          const point: PerformanceGraphPoint | undefined = payload[0]?.payload;
          if (!active || !point?.text) return null;

          return (
            <div className="flex gap-x-2 -translate-x-1/2 rounded-md border-popover-border ring-1 ring-inset ring-popover-inset bg-popover px-2 py-1.5 font-sans text-[11px] tabular-nums whitespace-nowrap text-popover-foreground shadow-md">
              <span className="font-semibold">{point.text}</span>
              <span className="opacity-60">{formatTime(point.secondsAgo)}</span>
            </div>
          );
        }}
      />
      <Area
        dataKey={getPlottedValue}
        type="linear"
        stroke="currentColor"
        strokeOpacity={0.6}
        strokeWidth={2}
        fill="currentColor"
        fillOpacity={0.08}
        dot={false}
        activeDot={{ r: 3, fill: 'currentColor', stroke: 'none' }}
        isAnimationActive={false}
      />
    </AreaChart>
  </ResponsiveContainer>
);

export default PerformanceGraph;
