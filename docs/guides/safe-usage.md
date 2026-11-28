# Safe Usage

Touro optimizes images in place. By default, same-format optimization replaces an original only when the encoded result is smaller. An explicit resize or metadata operation can publish a larger result. A successful format conversion writes a file with the new extension and removes the original, even when the converted image is larger.

**Security.** Touro runs `touro.config.js` with your user permissions, including during `scan`. Only load configurations from projects you trust. The commands below skip the configuration file.

## Before Processing a Batch

1. Keep a separate copy of the originals outside the target directory. Start with a small set of representative copies.
2. Review the target and any project settings you plan to use. Work on a local copy if someone else or a sync service could modify the source files during processing.
3. Replace `<directory>` with the path to your sample copy. Confirm the paths, formats, and exclusions before running optimization.

```text
touro scan <directory> --no-config
touro optimize <directory> --no-config --dry-run --verify
touro optimize <directory> --no-config --backup --verify
```

Scan identifies candidates by extension. It leaves decoding, output sizing, and destination checks to the optimization run. If you load project settings, review both `scan` and `optimize` before using the scan listing to check the scope. See the [configuration guide](configuration.md).

## After Processing

Review successful files for visual changes, especially transparency when converting to JPEG. Check the report and any diagnostics before repeating the operation on the full set. A batch can modify some files and still exit with an error if other files fail. See the [troubleshooting guide](troubleshooting.md).

Touro checks for changes before publishing the result and removing the original. Another process can still change a file between the last check and the filesystem operation.
