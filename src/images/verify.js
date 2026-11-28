import { internal } from '../config/configuration.js';
import { TouroError } from '../errors/errors.js';
import { IMAGE_ERROR } from './errors.js';

export async function verifyOutput(sharp, input, format, { expected, resize } = {}) {
  try {
    const pipeline = sharp(input, internal.encoding.input).timeout({ seconds: internal.optimize.timeoutSeconds });
    const metadata = await pipeline.metadata();
    const { width, height, channels, pages = 1 } = metadata;
    // WebP can omit an entirely opaque alpha channel during encoding.
    if (metadata.format !== format || !(width > 0 && height > 0 && channels >= 1 && channels <= 4) || pages !== 1 ||
        (expected && (width !== expected.width || height !== expected.height)) ||
        (resize && (width > resize.width || height > resize.height))) {
      throw new Error('Unexpected format, dimensions, channels, or frame count.');
    }
    await pipeline.stats();
  } catch (cause) {
    throw new TouroError(IMAGE_ERROR.VERIFICATION_FAILED, { cause, context: { format } });
  }
}
