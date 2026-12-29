import { ConfigurationSchema } from 'config/configSchema';

type Dimensions = { width: number; height: number };

/**
 * Bounds on custom resolutions. The lower bound is just to prevent uselessly
 * small recordings. The upper bound is 8K, which is about as much as any
 * encoder supports.
 */
const minResolution: Dimensions = { width: 640, height: 480 };
const maxResolution: Dimensions = { width: 7680, height: 4320 };

/**
 * Fill in the {min} and {max} placeholders of a localised phrase with the
 * bounds above.
 */
const formatResolutionRange = (phrase: string) =>
  phrase
    .replace('{min}', `${minResolution.width}×${minResolution.height}`)
    .replace('{max}', `${maxResolution.width}×${maxResolution.height}`);

/**
 * Parse a resolution string like "1920x1080". Returns null if it's malformed
 * or outside of the supported range.
 */
const parseResolution = (resolution: string): Dimensions | null => {
  const match = /^(\d+)x(\d+)$/.exec(resolution);

  if (!match) {
    return null;
  }

  const width = parseInt(match[1], 10);
  const height = parseInt(match[2], 10);

  const valid =
    width >= minResolution.width &&
    width <= maxResolution.width &&
    height >= minResolution.height &&
    height <= maxResolution.height;

  return valid ? { width, height } : null;
};

/**
 * Libobs rounds the output width down to a multiple of 4, and the height down
 * to a multiple of 2. Do the same up front so that the canvas always matches
 * the output, and the user sees the resolution they will really get.
 */
const alignResolution = ({ width, height }: Dimensions): Dimensions => ({
  width: width - (width % 4),
  height: height - (height % 2),
});

/**
 * Get the resolution to record at. That's the custom resolution if it's enabled
 * and has been set, otherwise the selected preset.
 */
const getOutputResolution = (
  config: Pick<
    ConfigurationSchema,
    'customResolution' | 'customOutputResolution' | 'obsOutputResolution'
  >,
): string => {
  const { customResolution, customOutputResolution, obsOutputResolution } =
    config;

  const useCustom = customResolution && parseResolution(customOutputResolution);
  return useCustom ? customOutputResolution : obsOutputResolution;
};

export {
  formatResolutionRange,
  parseResolution,
  alignResolution,
  getOutputResolution,
};
