# Specs index (public summary)

What is planned for this fork and how each item is accepted. The owner keeps the detailed specs, numbered work items and hardware test plans privately; this page only summarises them. The plans that live in this repository are in [docs/](../docs/README.md#plans). Status as of 16 Dec 2026.

## Plans in this repository

| Plan | Status |
|---|---|
| [Full GP-50 and GP-200 support](../docs/device-expansion-plan.md) | Phases 1 to 6 built; phase 7 (hardware verification) open |
| [Wire the GP-200 family into the app](../docs/gp200-wiring-plan.md) | Steps 1 and 2 merged; the follow-up list is open |
| [Community tab](../docs/community-plan.md) | Draft, waiting for the owner's approval and four answers |
| [Roadmap](../docs/ROADMAP.md) | Proposed 21 Nov 2026; Now, Next and Later lists |

## Done in December 2026 (in `[Unreleased]` unless noted)

Lost Main output pauses the song, Daylight theme, show-day failure drill, cue sheet export (v0.9.68); restore and backup fixes, preset setlists in the library, setlist remote control, setlist import, Arrange in slots (experimental), rehearsal ranges, saved output layouts and control setups, set sheet, MIDI device check, app icon, build commit in About, GP-180 blank slots, Onyx8 click strip, hold to pause on stage, sleep and wake, late releases, reconnect without recall, the plan for finishing a song when playback stops. See [CHANGELOG.md](../CHANGELOG.md).

## In progress

| Item | Built so far | Acceptance (all must hold) |
|---|---|---|
| Keep the click out of the PA, and prove it | Mixer steps follow the Onyx8 manual; the line check asks whether the PA stayed silent; Check playlist warns until it did | A unit test rejects "I hear the click in my ears" as proof on its own; a simulated switch of the click output to stereo during a count-in is caught; on the real desk, Main L, Main R and the monitor are each observed silent or not |
| One rule for stopping during a song | Stage mode's Pause needs a 0.6 s hold or a second press while a song plays | Ten stray taps each on touch, keyboard and a footswitch stop nothing; an intentional pause works every time; Panic stays one visible target |

## Planned (priority P0, not started)

| Item | Acceptance (all must hold) |
|---|---|
| Say per model which writes are allowed | A test table covers all seven pedal keys, real and simulated, with experimental commands on and off; a recording transport shows zero blocked sends from every entry point, remote actions included |
| No overwrite without a backup you can restore | Stale backups, name-only reads and an unwritable destination are refused in tests; unplugging at each step in the simulator loses nothing; on a real unit, a spare slot and its neighbours read back unchanged except for the one permitted edit |
| Hold the Main output until the chosen device is proven | A device that is rejected, vanishes or appears twice during a join never routes audio elsewhere in tests; recordings of the interface outputs and laptop speakers through removal, wake and reconnect show no unexpected signal |
| Who owns the drums when a song recovers | Loss before and after the first rhythm cue is handled in tests; six recorded starts and endings with drums and backing captured apart show no double hits |
| A six-song run before each release | A run sheet with missing evidence cannot pass; a simulated run with one lost cue fails; the real set is run three times before a release |

The P1 and P2 items from the same review (freezing a show, memory checks before a join, named MIDI outputs, private spoken cues, a pocket backup mix, band and lyrics work, hardware evidence cards and others) are listed in the owner's private specs and are not summarised here. Hardware checks are the owner's; never mark one as passed without his result.
