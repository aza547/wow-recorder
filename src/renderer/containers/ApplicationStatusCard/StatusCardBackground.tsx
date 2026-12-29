type StatusCardBackgroundProps = {
  logoClass: string;
};

/**
 * The background of a status card, with a logo in the header which fades out
 * to the left.
 */
const StatusCardBackground = ({ logoClass }: StatusCardBackgroundProps) => (
  <>
    <div className="absolute inset-0 rounded-md bg-background-dark-gradient-to opacity-65" />
    <div
      // Fixed to the height of the header, so the logo doesn't grow with the
      // card when it's expanded.
      className={`absolute inset-x-0 top-0 h-[54px] rounded-md bg-contain bg-no-repeat bg-[calc(100%+20px)] opacity-65 ${logoClass}`}
    />
    <div className="absolute inset-0 rounded-md bg-gradient-to-r from-background-dark-gradient-from to-transparent" />
  </>
);

export default StatusCardBackground;
