import { lstat, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { configureEncoder } from './formats.js';
import { validateImageHeader } from './header.js';
import { BACKUP_DIRECTORY, backupImage, checkVariantTarget, replaceImage } from './replace.js';
import { loadSharp } from '../runtime/load-sharp.js';
import { IMAGE_FORMAT, IMAGE_STATUS } from '../constants/images.js';
import { INFRASTRUCTURE_ERROR, TouroError } from '../errors/errors.js';
import { IMAGE_ERROR } from './errors.js';
import { defaults, internal, pngCompressionRange, qualityRange } from '../config/configuration.js';
import { verifyOutput } from './verify.js';
import { checkSource } from './file-state.js';

export class ImageProcessor {
  #sharp;
  #encoding;

  constructor(sharp, encoding = defaults.encoding) {
    this.#sharp = sharp;
    this.#encoding = encoding;
  }

  static async create(encoding, { dryRun = false } = {}) {
    let sharp;
    try {
      sharp = await loadSharp({ readOnly: dryRun });
      sharp.concurrency(Math.min(sharp.concurrency(), internal.optimize.threads));
      // Cached libvips operations can retain open input files and block replacement on Windows.
      sharp.cache(false);
    } catch (cause) {
      throw new TouroError(INFRASTRUCTURE_ERROR.RUNTIME_LOAD_FAILED, { cause });
    }
    return new ImageProcessor(sharp, encoding);
  }

  async canSkip(target, format, { maxSize, resize } = {}) {
    const stats = await lstat(target, { bigint: true });
    if (!stats.isFile() || (maxSize !== undefined && stats.size > BigInt(maxSize))) return false;
    try {
      await validateImageHeader(target, stats, format);
      await verifyOutput(this.#sharp, target, format, { resize });
      checkSource(target, stats, await lstat(target, { bigint: true }));
      return true;
    } catch {
      return false;
    }
  }

  async optimize(root, { image, format, targetPath }, quality, controls = {}) {
    const source = join(root, image.path);
    const { stats, encode } = await this.prepare(source, image.format);
    const converted = format !== image.format;
    const target = join(root, targetPath);
    const { dryRun, backup, force, maxSize, resize, keepMetadata, stripMetadata } = controls;
    const requireChange = Boolean(resize || keepMetadata || stripMetadata);
    const existing = force && converted && await checkVariantTarget(target, stats);
    let encoded;
    const encodeOutput = async (temporary) => {
      encoded = await encode(temporary, format, quality, controls);
    };
    let finalSize;
    if (dryRun) {
      await encodeOutput();
      checkSource(source, stats, await lstat(source, { bigint: true }));
      finalSize = !converted && !requireChange && encoded.size >= Number(stats.size) ? null : encoded.size;
      if (backup && finalSize !== null) await backupImage(root, image.path, stats, { dryRun });
    } else {
      finalSize = await replaceImage(source, target, stats, encodeOutput, {
        force,
        requireChange,
        beforePublish: backup ? () => backupImage(root, image.path, stats) : undefined,
      });
    }
    const originalSize = Number(stats.size);

    return {
      path: image.path,
      targetPath,
      inputFormat: image.format,
      outputFormat: format,
      originalSize,
      finalSize: finalSize ?? originalSize,
      ...(dryRun ? {
        encodedSize: encoded.size,
        action: finalSize === null ? 'keep' : !converted || existing ? 'replace' : 'create',
        ...(backup && finalSize !== null ? { backupPath: join(BACKUP_DIRECTORY, image.path) } : {}),
      } : {}),
      ...(maxSize && finalSize !== null ? { quality: encoded.quality } : {}),
      verified: encoded.verified,
      status: converted ? IMAGE_STATUS.CONVERTED : finalSize === null ? IMAGE_STATUS.UNCHANGED : IMAGE_STATUS.OPTIMIZED,
    };
  }

  async prepare(source, inputFormat) {
    const stats = await lstat(source, { bigint: true });
    if (!stats.isFile()) throw new TouroError(IMAGE_ERROR.NOT_REGULAR, { context: { source } });
    if (!inputFormat) throw new TouroError(IMAGE_ERROR.UNSUPPORTED_EXTENSION, { context: { source } });
    if (await realpath(source) !== source) throw new TouroError(IMAGE_ERROR.SOURCE_CHANGED, { context: { source } });
    if (stats.size > BigInt(internal.optimize.maxFileBytes)) {
      throw new TouroError(IMAGE_ERROR.INPUT_LIMIT, { context: { source, limit: 'file size (256 MiB)' } });
    }

    await validateImageHeader(source, stats, inputFormat);
    const pipeline = this.#sharp(source, internal.encoding.input);
    let metadata;
    try {
      metadata = await pipeline.metadata();
    } catch (cause) {
      if (cause?.message === 'Input image exceeds pixel limit') {
        throw new TouroError(IMAGE_ERROR.INPUT_LIMIT, {
          cause, context: { source, limit: 'image dimensions (67,108,864 pixels)' },
        });
      }
      throw new TouroError(INFRASTRUCTURE_ERROR.DECODE_FAILED, { cause, context: { source } });
    }
    if (metadata.format !== inputFormat) {
      throw new TouroError(IMAGE_ERROR.FORMAT_MISMATCH, {
        context: { source, expected: inputFormat, actual: metadata.format },
      });
    }
    if (metadata.pages > 1) {
      throw new TouroError(IMAGE_ERROR.ANIMATED, { context: { source } });
    }

    return {
      stats,
      encode: async (temporary, format, quality, controls = {}) => {
        const { keepMetadata, stripMetadata, resize, maxSize, verify } = controls;
        const pngLimit = maxSize !== undefined && format === IMAGE_FORMAT.PNG;
        const encoding = pngLimit
          ? { ...this.#encoding, png: { compressionLevel: pngCompressionRange.max } } : this.#encoding;
        const { min } = qualityRange;
        try {
          for (let level = quality; ; level = Math.max(min, level - 5)) {
            const encoder = pipeline.clone();
            encoder.autoOrient().timeout({ seconds: internal.optimize.timeoutSeconds });
            if (resize) encoder.resize({ ...resize, fit: 'inside', withoutEnlargement: true });
            if (keepMetadata) encoder.keepMetadata();
            else if (!stripMetadata && internal.optimize.keepIccProfile) encoder.keepIccProfile();
            configureEncoder(format, encoder, metadata, level, encoding);

            const output = temporary ? { info: await encoder.toFile(temporary) }
              : await encoder.toBuffer({ resolveWithObject: true });
            const { info, data } = output;
            if (maxSize === undefined || info.size <= maxSize) {
              if (verify) await verifyOutput(this.#sharp, temporary ?? data, format, { expected: info, resize });
              return { size: info.size, quality: format === IMAGE_FORMAT.PNG ? undefined : level, verified: Boolean(verify) };
            }
            if (pngLimit || level === min) {
              throw new TouroError(IMAGE_ERROR.SIZE_LIMIT, { context: { maxSize, size: info.size } });
            }
          }
        } catch (cause) {
          if (cause instanceof TouroError) throw cause;
          throw new TouroError(INFRASTRUCTURE_ERROR.ENCODE_FAILED, { cause, context: { source, format } });
        }
      },
    };
  }
}
