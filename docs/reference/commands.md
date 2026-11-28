# Commands

| Command | Behavior |
|---|---|
| `touro [options] [directory]`, `touro optimize [options] [directory]` | Optimize images in place. Set `--format <format>` to convert images. |
| `touro scan [options] [directory]` | List images by file extension, including their relative paths, formats, and sizes. |
| `touro compare [options] <image>` | Generate quality variants of one image and preserve the original. |
| `touro init` | Create `touro.config.js` in the working directory. An existing file is preserved and the command reports an error. |
| `touro info [options]` | Show the Touro and Node.js versions, system information, and application paths. |

Angle brackets denote required arguments or option values. Square brackets mark optional arguments. Replace placeholders with your own values before running a command. Boolean flags such as `--dry-run` take no value.

When you omit a directory, Touro uses `scan.directory` or `optimize.directory` from the project configuration if set, and otherwise uses the working directory. Touro accepts relative and absolute paths. Quote paths that contain spaces. Use `touro -- <directory>` if the directory name starts with a dash or matches a command. See [configuration precedence](../guides/configuration.md#precedence).

```text
touro <directory>
touro --format <format> --quality <number> <directory>
touro scan <directory> --format <format>
```

## Options

| Option | Applies to | Behavior |
|---|---|---|
| `--format <format>` | Optimization, scan | Convert images during optimization or filter by extension during a scan. Accepted values are `jpeg`, `png`, and `webp`. |
| `--format <format>` | `compare` | Write `jpeg` or `webp` variants. Defaults to WebP for PNG input and to the input format otherwise. |
| `-q, --quality <number>` | Optimization | Set JPEG and WebP quality from `1` to `100`. The built-in default is `80`. |
| `--qualities <list>` | `compare` | Use comma-separated, distinct integers from `1` to `100`. Defaults to `40,50,60,70,80,90`. |
| `--output-dir <directory>` | `compare` | Write variants to this directory, creating it if needed. Defaults to `.touro-compare` beside the source image. Relative paths start at the working directory. |
| `--dry-run` | Optimization, `compare` | Encode in memory and report measured sizes and planned changes. |
| `--backup` | Optimization, `compare` | Save an exclusive copy of the source before publishing. |
| `--skip-existing` | Optimization, `compare` | Skip existing results that pass decoding and match the requested format and applicable size and dimension limits. |
| `--force` | Optimization, `compare` | Replace matching regular output files after encoding. Conflicts with `--skip-existing`. |
| `--verify` | Optimization, `compare` | Decode each output and check its format, dimensions, channels, and frame count before publication. |
| `--keep-metadata` | Optimization, `compare` | Retain EXIF, ICC, XMP, and IPTC where supported. Orientation is applied to pixels. |
| `--strip-metadata` | Optimization, `compare` | Remove EXIF, ICC, XMP, and IPTC. Orientation is applied to pixels. Conflicts with `--keep-metadata`. |
| `--max-size <size>` | Optimization, `compare` | Require a maximum size in bytes, decimal KB, or decimal MB. |
| `--resize <dimensions>` | Optimization, `compare` | Fit inside `WIDTHxHEIGHT` without enlargement, keeping aspect ratio. |
| `--json` | `info` | Print system information as JSON. |
| `--verbose` | All commands | Include technical diagnostics, such as error causes and stack traces. |
| `--no-config` | Optimization, `scan`, `compare`, `info` | Skip `touro.config.js` and use built-in defaults with explicit CLI inputs. |
| `-h, --help` | CLI and subcommands | Show help. For example, run `touro scan --help`. |
| `-v, --version` | CLI | Show the installed Touro version. |

## Accepted values

| Placeholder | Accepted value | Example value |
|---|---|---|
| `<directory>` | Directory path suitable for the command or option | |
| `<image>` | Path to one JPEG, PNG, or WebP image | |
| `<format>` for optimization or `scan` | One of `jpeg`, `png`, `webp` | `png` |
| `<format>` for `compare` | One of `jpeg`, `webp` | `webp` |
| `<number>` | Integer from `1` to `100` | `80` |
| `<list>` | Comma-separated distinct integers from `1` to `100` | `40,60,80,100` |
| `<size>` | Positive size in bytes or with `B`, `KB`, or `MB` suffixes. Units are decimal. | `500KB` |
| `<dimensions>` | Positive integer width and height separated by `x`, in pixels | `1200x800` |

## Advanced processing

```text
touro <directory> --dry-run --verify --backup
touro <directory> --max-size <size> --resize <dimensions>
touro optimize <directory> --format <format> --quality <number> --resize <dimensions> --strip-metadata --backup --verify
touro compare <image> --qualities <list> --max-size <size> --dry-run
```

JPEG, PNG, and WebP support encoding in memory. The dry-run report uses measured bytes for each result. Standalone executables require a previously initialized runtime cache for dry runs. The npm installation can run a simulation directly.

With `--backup`, optimization mirrors each source path under `.touro-backup` inside the target directory. Comparison backs up its source once beside the image in `.touro-backup`. An existing backup blocks that publication. If a forced conversion cannot remove its source after publication, Touro attempts to restore the previous destination.

`--skip-existing` applies to separate outputs. Same-format in-place optimization uses the source itself as its destination. Invalid separate outputs are reported as conflicts and preserved. Use `--force` to replace them. Destination names shared by multiple conversion sources are ambiguous and fail.

With neither metadata flag, Touro retains the ICC profile when supported. A resize or explicit metadata operation can replace an in-place result even when it is larger. Size limits still apply when specified.

For JPEG and WebP, a size limit starts at the requested quality and tries progressively lower values down to 1. PNG uses maximum lossless compression. If the attempts exceed the limit, the output fails. Resizing requires `--resize`. Compare filenames retain their requested quality and the report shows the actual quality when it changed.

## Comparing quality variants

```text
touro compare <image>
touro compare <image> --format <format>
touro compare <image> --qualities <list>
touro compare <image> --output-dir <directory>
touro compare <image> --format <format> --output-dir <directory> --force
```

`compare` accepts one JPEG, PNG, or WebP image. The JPEG and WebP encoders apply the requested quality to each variant. The PNG encoder uses lossless compression and has no quality setting, so PNG is available as an input. The project file supplies encoding and logging settings.

Each output name includes its quality, such as `photo-q40.webp`. The report lists each variant's quality, size, and percentage reduction from the original. A negative reduction means the variant is larger. Open the files to compare them and choose one manually.

Set `compare.qualities` and `compare.outputDirectory` in the project file to reuse your choices. Explicit `--qualities` and `--output-dir` override their corresponding settings independently. The built-in destination is skipped by recursive discovery.

By default, the command lists all existing targets and stops before writing variants. Use `--output-dir` to choose another destination or `--force` to replace matching files. Forced runs preserve the source and unrelated files. Directories, symbolic links, and aliases of the source are rejected as replacement targets.

Each replacement is published after encoding completes. If generation fails, the command reports the failure and exits with code `1`. It keeps the previous file for any failed replacement and retains each variant it already published.

## Output and Exit Codes

Command results go to stdout. Diagnostics go to stderr.

| Exit code | Meaning |
|---|---|
| `0` | Success |
| `1` | Operation failed, configuration could not be loaded, or one or more outputs failed during optimization or comparison |
| `2` | Invalid arguments or options |

For examples of safe in-place processing, see the [safe usage guide](../guides/safe-usage.md).
