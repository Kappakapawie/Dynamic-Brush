# Issue tracker

Specs and tickets are local markdown.

- Spec: `docs/specs/NNN-<slug>.md` (numbered from `001`).
- Tickets: `docs/specs/NNN-<slug>/NN-<slug>.md` (numbered from `01`, blockers first, one per file).
- Each spec and ticket names its milestone and affected goals.
- Top lines: `Status:` (`ready-for-agent` | `in-progress` | `done` | `wontfix`) and `Blocked by:` (`NN, NN` or `None`).
- Discussion goes under `## Comments` at the bottom.

Verbs:
- "Publish" = write the file with `Status: ready-for-agent`.
- "Fetch" = read the file.
- "Close" = set `Status: done` and tick the criteria; closed by commit, not PR.
