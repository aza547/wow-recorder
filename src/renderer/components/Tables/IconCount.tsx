import CircularProgress from '@mui/material/CircularProgress';
import { ReactNode } from 'react';

type IconCountProps = {
  icon: ReactNode;
  count: number;
  total: number;
  pending: boolean;
};

/**
 * An icon with a counter underneath, e.g. 1/2. Sized to fit in a table row.
 * The icon is swapped for a spinner while pending, which is smaller as it has
 * no built in padding like the icons do.
 */
const IconCount = ({ icon, count, total, pending }: IconCountProps) => (
  <div className="flex flex-col items-center">
    {pending ? (
      <div className="flex items-center justify-center w-[18px] h-[18px]">
        <CircularProgress color="inherit" size={14} />
      </div>
    ) : (
      icon
    )}
    <span className="text-[8px] leading-none tabular-nums">
      {count}/{total}
    </span>
  </div>
);

export default IconCount;
