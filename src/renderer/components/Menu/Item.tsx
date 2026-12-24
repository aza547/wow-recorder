import { PropsWithChildren, ReactNode, useEffect, useState } from 'react';
import { useMenuContext } from './Menu';
import { cn } from '../utils';
import { Badge } from '../Badge/Badge';

type MenuItemProps = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  value: any;
  className?: string;
  disabled?: boolean;
};

const Root = ({
  value,
  className,
  children,
  disabled = false,
}: PropsWithChildren<MenuItemProps>) => {
  const { currentValue, onValueChange } = useMenuContext();
  return (
    <div
      className={cn(
        'w-full flex flex-row bg-transparent rounded-md px-4 py-3 items-center transition-all',
        'text-foreground font-semibold text-sm font-sans border-t border-t-transparent',
        '[text-shadow:_0px_1px_1px_rgba(0,0,0,66)]',
        {
          'hover:bg-card/60': currentValue !== value && !disabled,
          'bg-card text-card-foreground border-t border-t-[rgba(255,255,255,0.2)] shadow-[0_1px_2px_rgba(0,0,0,0.5)]':
            currentValue === value && !disabled,
          'opacity-50 cursor-not-allowed': disabled,
        },
        className,
      )}
      onClick={disabled ? undefined : () => onValueChange(value)}
      role="button"
    >
      {children}
    </div>
  );
};

const Icon = ({ children }: { children: ReactNode }) => {
  return <div className="mr-4 w-6 h-6">{children}</div>;
};

// How long the pop and the floating "+1" run for.
const PULSE_MS = 1100;

type MenuBadgeProps = {
  value?: number;
  pulse?: number; // Goes up by one each time a video is saved here.
};

const MenuBadge = ({ value, pulse = 0 }: MenuBadgeProps) => {
  // The last pulse that has played, starting from whatever it was on mount
  // so a badge that remounts doesn't replay an old one.
  const [played, setPlayed] = useState(pulse);
  const active = pulse !== played;

  useEffect(() => {
    if (!active) {
      return undefined;
    }

    // A new pulse mid animation clears this and starts a fresh timer.
    const timer = setTimeout(() => setPlayed(pulse), PULSE_MS);
    return () => clearTimeout(timer);
  }, [active, pulse]);

  if (!value) {
    return null;
  }

  return (
    <span className="relative ml-auto inline-flex">
      {/* Keyed on the pulse so back to back videos restart the animation. */}
      <Badge
        key={`badge-${pulse}`}
        variant="default"
        className={cn(active && 'motion-safe:animate-badge-pop')}
      >
        {value <= 99999 ? value : '99999+'}
      </Badge>
      {active && (
        <span
          key={`plus-${pulse}`}
          aria-hidden="true"
          className="pointer-events-none absolute -top-3 right-1 text-xs font-bold text-[#f08a5d] motion-safe:animate-badge-float motion-reduce:hidden"
        >
          +1
        </span>
      )}
    </span>
  );
};

const Item = Object.assign(Root, { Icon, Badge: MenuBadge });

export default Item;
