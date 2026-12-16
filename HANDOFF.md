# HANDOFF

Where the fork stands, for the next person or coding agent. Read [AGENTS.md](AGENTS.md) first, especially "In this fork": work stays in this fork and never goes to the original project.

## Status 16 Dec 2026

- **Version:** `app/package.json` says 0.9.68. The latest release is [v0.9.68](CHANGELOG.md), published 11 Dec 2026. Everything merged since (fork PRs #7 to #29) is under `## [Unreleased]` in [CHANGELOG.md](CHANGELOG.md) and is not released yet.
- **Last merged PR:** #29 "feat(sets): add a plan for finishing a song if the playback stops" (16 Dec 2026). `main` is at `4409558`, last commit 16 Dec 2026.
- **Recent rounds:** 13 Dec: the Onyx8 click strip kept out of the PA with a line-check question, hold or press twice to pause on stage, honest Panic and reconnect wording (#23 to #25). 16 Dec: pause before sleep and stay silent on wake (#26), late note and switch releases never lost (#27), a reconnecting pedal recalls nothing mid-song (#28), a per-song plan for finishing on guitar if playback stops (#29).
- **Tests:** not run in this pass. Last recorded result on `4409558` (16 Dec 2026): typecheck clean, 512 Vitest files with 5,907 passed and 5 skipped, toolkit 181 passed (unconfirmed here; from the owner's notes). Builds on all three operating systems and CodeQL passed on PR #29.
- **Hardware proof:** most of the new show-day behaviour has run only in simulators and tests. The owner's hardware and listening checks are still open (see below).

## What's next, in priority order

From [specs/README.md](specs/README.md) and [docs/ROADMAP.md](docs/ROADMAP.md); nothing here is newly decided.

1. Finish the two partly built stage-safety items: the same hold or double press rule for remote bindings, keys and footswitches, with a Resume or Restart choice after a pause; and saving the click-isolation answers with the route, holding the count-in until isolation is confirmed.
2. The other open P0 items: say per model which pedal writes are allowed (needs the owner's answer on GP-200LT and GP-200JR first), no overwrite without a restorable backup, hold the Main output until the chosen device is proven, a clear owner for the drums when a song recovers, and a six-song run sheet before each release.
3. A release of the unreleased work when the owner asks (steps in [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md#releases) and "Releases" in AGENTS.md).
4. Roadmap items: hardware verification of the GP-50 and GP-200 family, the GP-200 follow-ups, signed packages.

## Known issues

- Real GP-200LT and GP-200JR units are not read-only in code, although the roadmap and the GP-200 wiring plan say they are.
- The "Back up before writing" setting can switch off the backup that bulk write and restore make first.
- Only the GP-5 is fully verified on hardware; the GP-50 and GP-200 family follow decoded protocols and simulators ([docs/DEVICES.md](docs/DEVICES.md)).
- Packages are unsigned, so first launches show a Gatekeeper or SmartScreen warning.
- The Slop check is red on pull requests whose text or commits carry a tool footer or an assistant author.

## Waits on the owner

- Hardware and listening checks on the real rig for the 13 and 16 Dec rounds (sleep and wake, late releases, mid-song reconnect, the guitar-only plan, the Onyx8 desk checks).
- Whether GP-200LT and GP-200JR stay read-only.
- When to cut the next release.
- Signing certificates, and whether to buy them.
- The four open questions in the [Community plan](docs/community-plan.md).
