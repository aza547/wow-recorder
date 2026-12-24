import { cva, type VariantProps } from 'class-variance-authority';
import { PropsWithChildren, ReactNode } from 'react';
import { cn } from '../utils';

const dialogNoticeVariants = cva(
  'flex items-start gap-2 rounded-sm border px-3 py-2 text-sm',
  {
    variants: {
      variant: {
        warning: 'border-warning-border bg-[hsla(45,93%,47%,0.1)] text-warning',
        error: 'border-error-border bg-[hsla(0,70%,35%,0.15)] text-error-text',
      },
    },
    defaultVariants: {
      variant: 'warning',
    },
  },
);

type DialogNoticeProps = PropsWithChildren<
  VariantProps<typeof dialogNoticeVariants> & {
    icon: ReactNode;
    className?: string;
  }
>;

/**
 * A boxed message inside a dialog: a warning about the selection, or an error
 * reporting that an action failed.
 */
const DialogNotice = ({
  variant,
  icon,
  className,
  children,
}: DialogNoticeProps) => (
  <div
    role={variant === 'error' ? 'alert' : undefined}
    className={cn(dialogNoticeVariants({ variant }), className)}
  >
    <span className="shrink-0 mt-[2px]">{icon}</span>
    <p>{children}</p>
  </div>
);

export default DialogNotice;
