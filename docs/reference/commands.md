# Commands

| Command | Behavior |
|---|---|
| `touro [directory]` | Optimize images in place. Set `--format` to convert images. |
| `touro scan [directory]` | List images by file extension, including their relative paths, formats, and sizes. |
| `touro compare <image>` | Generate quality variants of one image and preserve the original. |
| `touro init` | Create `touro.config.js` in the working directory. An existing file is preserved and the command reports an error. |
| `touro info` | Show the Touro and Node.js versions, system information, and application paths. |

When you omit a target, Touro uses `scan.directory` or `optimize.directory` from the project configuration if set, and otherwise uses the working directory. Both commands accept relative and absolute paths. Quote paths that contain spaces. Use `--` before a directory name that starts with a dash or matches a command, as in `touro -- scan`. See [configuration precedence](../guides/configuration.md#precedence).

## Options

| Option | Applies to | Behavior |
|---|---|---|
| `--format <format>` | Optimization, scan | Convert images during optimization or filter by extension during a scan. Accepted values are `jpeg`, `png`, and `webp`. |
| `--format <format>` | `compare` | Write `jpeg` or `webp` variants. Defaults to WebP for PNG input and to the input format otherwise. |
| `-q, --quality <number>` | Optimization | Set JPEG and WebP quality from `1` to `100`. The built-in default is `80`. |
| `--qualities <list>` | `compare` | Use comma-separated, distinct integers from `1` to `100`. Defaults to `40,50,60,70,80,90`. |
| `--output-dir <directory>` | `compare` | Write variants to this directory, creating it if needed. Defaults to `.touro-compare` beside the source image. Relative paths start at the working directory. |
| `--force` | `compare` | Replace existing regular files that match this run's output names after successfully encoding each replacement. |
| `--json` | `info` | Print system information as JSON. |
| `--verbose` | All commands | Include technical diagnostics, such as error causes and stack traces. |
| `--no-config` | Optimization, `scan`, `compare`, `info` | Skip `touro.config.js` and use built-in defaults with explicit CLI inputs. |
| `-h, --help` | CLI and subcommands | Show help. For example, run `touro scan --help`. |
| `-v, --version` | CLI | Show the installed Touro version. |

## Comparing quality variants

```sh
touro compare ./photo.png
touro compare ./photo.png --format webp
touro compare ./photo.png --format webp --qualities 40,50,60,70,80,90
touro compare ./photo.png --format webp --qualities 40,50,60,70,80,90 --output-dir ./optimized
touro compare ./photo.png --format webp --output-dir ./optimized --force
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
