# Changelog

This file records notable changes to Touro.

Touro follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [2.0.0]

### Breaking changes

- `compare` and `optimize` are now subcommand names. Use `touro -- <directory>` to optimize directories with those names, as in `touro -- optimize` or `touro -- compare`. Invoking `touro optimize` without a directory uses the configured optimization directory or the working directory.
- `touro init` now includes a `compare` section. Remove that section from the configuration before using it with Touro 1.0.0.

### Added

- `compare` generates JPEG or WebP quality variants of one image while preserving the source. It reports each variant's size and reduction and supports project defaults for quality levels and the destination.
- `optimize` and `compare` support measured dry runs, exclusive backups, controlled replacement, skipping valid outputs, and verification before publication.
- Added metadata controls, maximum output size, and aspect-ratio-preserving resize to both processing commands.
- Added an npm Trusted Publishing workflow triggered by version tags, with OIDC and provenance.

### Changed

- `touro init` writes the active public defaults and documents CLI overrides.
- The CLI documentation uses typed placeholders and lists accepted values separately.

## [1.0.0]

First stable release.

### Added

- CLI for Linux and Windows with Node.js 24 and 26 support, built-in help, and an `info` command with JSON output.
- Recursive `scan` with an optional format filter, per-file sizes, and totals.
- In-place optimization and batch conversion for JPEG, PNG, and WebP, with per-file results and aggregate savings. Same-format optimization replaces a file only when the result is smaller. Conversion protects occupied destinations.
- Optional `touro.config.js` for discovery and encoding settings, a `touro init` command to create it, and a `--no-config` flag to skip loading it.
- Image processing limits and per-file diagnostics so a failed image can be reported while the batch continues.
- Standalone Linux and Windows builds using Node.js 26.
