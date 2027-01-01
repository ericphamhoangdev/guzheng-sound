# Changelog

All notable changes to this project are documented here. The format is based on
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project
adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- README: a "By Eric Pham Hoang" line that links to the maker's website.

## [0.1.1]

### Changed

- README: dropped the pre-release "install from GitHub" notice now that
  `guzheng-sound` is published on npm; restored the plain `npm install` and
  pinned-CDN instructions, and added npm version/CI/license badges.

## [0.1.0]

Initial guzheng Web Audio engine: plucked notes, press-bends, tremolo (摇指),
vibrato, and glissando (花指).

### Added

- Public numeric-input validation across the API: `standardTuning` rejects
  non-integer/non-finite/oversized string counts, the constructor validates
  supplied tunings, and `glissando` rejects non-finite bounds.
- Instance-level tracking of tremolo timers so `dispose()` stops every rolling
  tremolo. Disposal is now permanent (`isDisposed` getter); reusing a disposed
  instance throws instead of silently creating a leaked `AudioContext`.
- Test suite (`node:test`) with a dependency-free Web Audio mock, run in CI on
  Node 18/20/22, plus a packaged-tarball consumer smoke test.
- Community & security files: `SECURITY.md`, `CONTRIBUTING.md`,
  `CODE_OF_CONDUCT.md`, `SUPPORT.md`, issue/PR templates, and `PROVENANCE.md`.
- Tooling: Prettier config, `.editorconfig`, `.gitattributes`, and a
  `prepack`/`prepare` build hook so `npm pack` and Git installs ship `dist/`.

### Fixed

- Non-finite/unbounded inputs (e.g. `standardTuning(Infinity)`,
  `glissando(0, Infinity)`) could hang the event loop; they now throw or clamp.
- Hostile numeric options (`NaN`/`Infinity`) can no longer reach the Web Audio
  layer; every value is normalized and clamped at the boundary.

### Demo

- Controls are keyboard-activatable and each carries an accessible name
  ("String N, pitch"); improved control-boundary contrast.

[Unreleased]: https://github.com/ericphamhoangdev/guzheng-sound/compare/v0.1.1...HEAD
[0.1.1]: https://github.com/ericphamhoangdev/guzheng-sound/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/ericphamhoangdev/guzheng-sound/releases/tag/v0.1.0
