import { TouroError } from '../errors/errors.js';

export const IMAGE_ERROR = Object.freeze({
  INVALID_SOURCE: 'touro.image.invalidSource',
  NOT_REGULAR: 'touro.image.notRegular',
  UNSUPPORTED_EXTENSION: 'touro.image.unsupportedExtension',
  DESTINATION_CHANGED: 'touro.image.destinationChanged',
  INVALID_DESTINATION: 'touro.image.invalidDestination',
  FORMAT_MISMATCH: 'touro.image.formatMismatch',
  ANIMATED: 'touro.image.animated',
  INPUT_LIMIT: 'touro.image.inputLimit',
  SOURCE_CHANGED: 'touro.image.sourceChanged',
  TARGET_CONFLICT: 'touro.image.targetConflict',
  TARGET_EXISTS: 'touro.image.targetExists',
  COMPARISON_TARGETS_EXIST: 'touro.image.comparisonTargetsExist',
  UNSAFE_COMPARISON_TARGET: 'touro.image.unsafeComparisonTarget',
  VERIFICATION_FAILED: 'touro.image.verificationFailed',
  SIZE_LIMIT: 'touro.image.sizeLimit',
  RESTORE_FAILED: 'touro.image.restoreFailed',
  INVALID_EXISTING_OUTPUT: 'touro.image.invalidExistingOutput',
});

export function targetExistsError(target, cause) {
  return new TouroError(IMAGE_ERROR.TARGET_EXISTS, { cause, context: { target } });
}
