# Security Policy

## Supported versions

`guzheng-sound` is pre-1.0. Only the latest published release receives security
fixes.

| Version | Supported |
| ------- | --------- |
| latest  | ✅        |
| older   | ❌        |

## Reporting a vulnerability

**Please do not open a public issue for security problems.**

Report privately using either channel:

- GitHub's [private vulnerability reporting](https://github.com/ericphamhoangdev/guzheng-sound/security/advisories/new)
  (**Security → Report a vulnerability**), or
- email **ericphamhoang@gmail.com** with the subject `guzheng-sound security`.

Please include a description, affected version, and reproduction steps or a
proof of concept.

## What to expect

- **Acknowledgement:** within 7 days.
- **Assessment & triage:** within 14 days.
- **Fix & disclosure:** coordinated with you; we aim to release a patch and a
  public advisory promptly once a fix is available.

This library ships no runtime dependencies and performs no network I/O, so its
attack surface is small — but reports of unsafe input handling, resource
exhaustion, or supply-chain concerns are all welcome.
