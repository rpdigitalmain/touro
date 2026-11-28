export const CONFIGURATION_FILENAME = 'touro.config.js';

export const pngCompressionRange = Object.freeze({ min: 0, max: 9 });

export const defaults = Object.freeze({
  scan: Object.freeze({ directory: '.', format: undefined }),
  optimize: Object.freeze({ directory: '.', format: undefined, quality: 80 }),
  compare: Object.freeze({
    qualities: Object.freeze([40, 50, 60, 70, 80, 90]),
    outputDirectory: '.touro-compare',
  }),
  output: Object.freeze({ verbose: false, json: false }),
  discovery: Object.freeze({
    recursive: true,
    excludedDirectories: Object.freeze(['node_modules', 'bower_components', 'vendor', 'build', 'dist', 'dist-exe']),
  }),
  encoding: Object.freeze({
    jpeg: Object.freeze({ background: '#ffffff' }),
    png: Object.freeze({ compressionLevel: pngCompressionRange.max }),
  }),
});

export const qualityRange = Object.freeze({ min: 1, max: 100 });

export function isQuality(value) {
  return Number.isInteger(value) && value >= qualityRange.min && value <= qualityRange.max;
}

export function isQualityList(value) {
  return Array.isArray(value) && value.length > 0 && [...value].every(isQuality) && new Set(value).size === value.length;
}

export const internal = Object.freeze({
  optimize: Object.freeze({
    keepIccProfile: true,
    maxFileBytes: 256 * 1024 ** 2,
    maxPngHeaderChunks: 4096,
    timeoutSeconds: 120,
    threads: 2,
  }),
  encoding: Object.freeze({
    input: Object.freeze({ failOn: 'warning', limitInputPixels: 64 * 1024 ** 2 }),
    jpeg: Object.freeze({ mozjpeg: true }),
    png: Object.freeze({ adaptiveFiltering: true }),
  }),
});
