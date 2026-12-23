# HANDOFF

Where the fork stands, for the next person or coding agent. Read [AGENTS.md](AGENTS.md) first, especially "In this fork": work stays in this fork and never goes to the original project.

## Status 23 Dec 2026

- **Version:** `app/package.json` says 0.9.69, published as the latest release on 22 Dec 2026. Everything merged since is under `## [Unreleased]` in [CHANGELOG.md](CHANGELOG.md) and is not released yet.
- **Merged since the release:** #73 (nine fixes from a second look at the last rounds), #74 (what a stop leaves on the pedals, and the simulated show), #75 (More MIDI outputs, spec 229 phase 2).
- **The simulated show:** `song/performance/session-show-sim.test.ts` runs random, repeatable shows (pauses, seeks, sleep, pulled cables, stage mode, Panic, two outputs) against the real session, scheduler and client. It found the bugs fixed in #74. Run more of them after a change to the transport or MIDI: `SHOW_SEEDS=2000 npx vitest run src/renderer/src/song/performance/session-show-sim.test.ts`. A failure names its seed and prints the steps.
- **Named outputs:** `session-destinations.ts` gives each `>name` output its own scheduler, port, remembered state and cleanup. The main output stays in `session-output.ts`. Before song commands, song tempo, timecode and the RC-10R's drums belong to the main output.
- **Tests:** typecheck clean, 6,436 Vitest tests passed and 5 skipped, toolkit 181 passed (23 Dec 2026). GitHub Actions does not run on this private fork now, so run every check yourself before a merge.
- **Hardware proof:** none of the work since the release has been tried on a real unit, and the owner's earlier hardware and listening checks are still open (see below).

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

- Hardware checks for the 23 Dec work: rows 2312-H1 and 229-H1 in the resources repo's hardware test plan.
- Hardware and listening checks on the real rig for the 13 and 16 Dec rounds (sleep and wake, late releases, mid-song reconnect, the guitar-only plan, the Onyx8 desk checks).
- Whether GP-200LT and GP-200JR stay read-only.
- When to cut the next release.
- Signing certificates, and whether to buy them.
- The four open questions in the [Community plan](docs/community-plan.md).
