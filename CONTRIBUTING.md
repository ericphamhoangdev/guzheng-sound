# Contributing to guzheng-sound

Thanks for your interest in improving guzheng-sound! This is a small,
dependency-free library, so contributions are easy to review when they stay
focused.

## Getting started

```sh
git clone https://github.com/ericphamhoangdev/guzheng-sound.git
cd guzheng-sound
npm install          # installs devDependencies and builds via the prepare hook
```

Useful scripts:

| Command | What it does |
| --- | --- |
| `npm run build` | Emit ESM + CJS + type declarations into `dist/` |
| `npm test` | Build, then run the `node:test` suite in `test/` |
| `npm run typecheck` | Type-only check (no emit) |
| `npm run lint` | `typecheck` + `prettier --check` |
| `npm run format` | Apply Prettier formatting |

## Making a change

1. Open an issue first for anything non-trivial so we can agree on direction.
2. Create a branch off `main`.
3. Keep the library **dependency-free at runtime** — no new `dependencies`.
4. Add or update tests in `test/` for any behavior change. Web Audio is mocked
   in `test/helpers/mock-audio.mjs`; extend the mock rather than reaching for a
   heavy browser harness.
5. Run `npm run lint && npm test` before pushing.
6. Update `CHANGELOG.md` under the `Unreleased` heading.

## Coding conventions

- TypeScript in `src/`, `strict` mode. Formatting is enforced by Prettier
  (config in `.prettierrc.json`).
- Validate and normalize every public numeric input at the boundary — invalid
  input must never reach the Web Audio layer as `NaN`/`Infinity`.

## Licensing of contributions (inbound = outbound)

By submitting a contribution you agree that your work is licensed under the
project's [MIT License](LICENSE) — the same terms as the project itself
("inbound = outbound"). You confirm that:

- you are the author of the contribution (or have the right to submit it), and
- to the best of your knowledge it does not include third-party code or other
  material whose license is incompatible with MIT. If it does, call it out in
  the pull request so the appropriate notice can be preserved.

We use the [Developer Certificate of Origin](https://developercertificate.org/).
Sign off your commits with `git commit -s`, which appends a
`Signed-off-by: Your Name <you@example.com>` trailer.

## AI-assisted contributions

AI tools are welcome, but **you remain responsible** for everything you submit.
If a contribution was materially generated with an AI assistant, please note it
in the pull request description (which tool, roughly what it produced) and
confirm you reviewed and tested the output. See [PROVENANCE.md](PROVENANCE.md)
for how this project records AI assistance.
