import { ChevronDown } from 'lucide-react';
import { ReactNode } from 'react';
import { cn } from 'renderer/components/utils';

type StatusCardHeaderProps = {
  label: string;
  labelExtra?: ReactNode;
  // Shown to the right of the text, using the full height of the header.
  aside?: ReactNode;
  className?: string;
  children: ReactNode;
  expanded: boolean;
  toggle: () => void;
  disabled?: boolean;
};

/**
 * The always visible part of a status card. This is a button which toggles
 * the details, or is inert if disabled because there are no details to show.
 */
const StatusCardHeader = ({
  label,
  labelExtra,
  aside,
  className,
  children,
  expanded,
  toggle,
  disabled,
}: StatusCardHeaderProps) => (
  <button
    type="button"
    onClick={toggle}
    disabled={disabled}
    aria-expanded={expanded}
    className={cn(
      'group relative flex h-[54px] w-full rounded-md border-t border-[rgba(255,255,255,10%)] text-left font-sans transition-colors',
      'enabled:cursor-pointer',
      // The title bar's drag region overlaps the top of the card, and would
      // otherwise swallow the clicks.
      'enabled:[-webkit-app-region:no-drag]',
      'focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-foreground',
      // No highlight when expanded, so the header blends into the details.
      expanded ? 'rounded-b-none' : 'enabled:hover:bg-white/5',
      className,
    )}
  >
    <span className="ml-[22px] mr-3 flex h-full min-w-0 flex-col justify-around py-2">
      <span className="flex items-center gap-x-1 text-xs font-bold text-foreground-lighter drop-shadow-sm">
        <span className="opacity-60">{label}</span>
        <ChevronDown
          size={12}
          className={cn(
            'opacity-60 transition group-hover:opacity-100 group-disabled:hidden',
            { 'rotate-180': expanded },
          )}
        />
        {/* Not draggable, or the title bar would block the icon tooltips. */}
        <span className="flex items-center gap-x-1 [-webkit-app-region:no-drag]">
          {labelExtra}
        </span>
      </span>
      <span className="flex min-w-0 items-center gap-x-2 text-sm font-semibold text-popover-foreground">
        {children}
      </span>
    </span>
    {aside}
  </button>
);

export default StatusCardHeader;
