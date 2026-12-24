import * as React from 'react';
import * as SliderPrimitive from '@radix-ui/react-slider';

import { cn } from '../utils';
import { Tooltip } from '../Tooltip/Tooltip';

const Slider = React.forwardRef<
  React.ElementRef<typeof SliderPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof SliderPrimitive.Root> & {
    withTooltip?: boolean;
    // For a track that would otherwise vanish into its background, such as
    // one on a card.
    trackClassName?: string;
  }
>(({ className, value, withTooltip = true, trackClassName, ...props }, ref) => (
  <SliderPrimitive.Root
    ref={ref}
    className={cn(
      'relative flex w-full touch-none select-none items-center',
      className,
    )}
    value={value}
    {...props}
  >
    <SliderPrimitive.Track
      className={cn(
        'relative h-1 w-full grow overflow-hidden rounded-full bg-card',
        trackClassName,
      )}
    >
      <SliderPrimitive.Range className="absolute h-full bg-primary" />
    </SliderPrimitive.Track>
    {withTooltip ? (
      <Tooltip
        content={value}
        side="top"
        interactiveTrigger
        onPointerDownOutside={(e) => e.preventDefault()}
      >
        <SliderPrimitive.Thumb
          className={cn(
            'block h-4 w-4 rounded-full bg-white transition-colors',
            'focus-visible:outline-none hover:bg-primary hover:cursor-pointer',
            'disabled:pointer-events-none disabled:opacity-50',
          )}
        />
      </Tooltip>
    ) : (
      <SliderPrimitive.Thumb
        className={cn(
          'block h-4 w-4 rounded-full bg-white transition-colors',
          'focus-visible:outline-none hover:bg-primary hover:cursor-pointer',
          'disabled:pointer-events-none disabled:opacity-50',
        )}
      />
    )}
  </SliderPrimitive.Root>
));
Slider.displayName = SliderPrimitive.Root.displayName;

export default Slider;
