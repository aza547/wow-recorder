import { ReactElement, ReactNode, useEffect } from 'react';
import Separator from 'renderer/components/Separator/Separator';
import StatusLight, {
  StatusLightVariant,
} from 'renderer/components/StatusLight/StatusLight';
import { cn } from 'renderer/components/utils';

export type ExpandableProps = {
  open: boolean;
  setOpen: (open: boolean) => void;
};

type ExpandableStatusCardProps = ExpandableProps & {
  renderHeader: (expanded: boolean, toggle: () => void) => ReactElement;
  variant: StatusLightVariant;
  title?: string;
  // The details to show when expanded, or null if there are none.
  children: ReactNode;
};

/**
 * The contents of a status card, which grows downwards to show more details
 * when the header is clicked, pushing down whatever is below it.
 */
const ExpandableStatusCard = ({
  open,
  setOpen,
  renderHeader,
  variant,
  title,
  children,
}: ExpandableStatusCardProps) => {
  const hasDetails = Boolean(children);
  const expanded = open && hasDetails;

  // Collapse if the details go away, so that we don't jump back open later.
  useEffect(() => {
    if (open && !hasDetails) setOpen(false);
  }, [open, hasDetails, setOpen]);

  return (
    <div className="relative">
      <StatusLight
        // The light is solid beside the header, then fades out towards the
        // bottom of the details. The padding stops the mask clipping the glow.
        wrapperClasses="pointer-events-none absolute -inset-y-2 -left-2 h-auto w-[22px] p-2 [mask-image:linear-gradient(to_bottom,black_62px,transparent)]"
        foregroundClasses="h-full w-1.5 rounded-l-md rounded-r-none border-none"
        variant={variant}
      />
      {renderHeader(expanded, () => setOpen(!expanded))}
      <div
        // Animating the grid row is a way to transition to an auto height.
        className={cn(
          'grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none',
          expanded ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]',
        )}
        // Stops the hidden details from being focusable.
        inert={!expanded}
      >
        {/* No drag, as this can overlap with the title bar. */}
        <div className="min-h-0 overflow-hidden [-webkit-app-region:no-drag]">
          <div className="flex flex-col gap-y-2 pb-3 pl-[22px] pr-3 font-sans text-popover-foreground">
            <Separator />
            {title && <h2 className="text-xs font-semibold">{title}</h2>}
            {children}
          </div>
        </div>
      </div>
    </div>
  );
};

export default ExpandableStatusCard;
