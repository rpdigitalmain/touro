import { createRequire } from 'node:module';
import { join } from 'node:path';
import * as sea from 'node:sea';
import { appPaths } from './paths.js';
import { prepareRuntimeCache } from './runtime-cache.js';

export async function loadSharp({ readOnly = false } = {}) {
  // libvips can spill random-access decoding to disk above its default threshold.
  // 1 GiB covers the decoded raster for supported formats under Touro's pixel cap.
  if (readOnly) process.env.VIPS_DISC_THRESHOLD = '1g';
  if (!sea.isSea()) return (await import('sharp')).default;

  const directory = await prepareRuntimeCache(join(appPaths('touro').cache, 'standalone'), __NATIVE_RUNTIME_ID__, {
    keys: sea.getAssetKeys(),
    read: (key) => new Uint8Array(sea.getRawAsset(key)),
  }, { readOnly });
  // SEA's ESM loader cannot import packages from the extracted cache.
  return createRequire(join(directory, 'runtime.js'))(join(directory, 'node_modules', 'sharp'));
}
