# Performance

Play a song or a whole set from one screen. You get stems, a metronome, lyrics and chords, and timed MIDI commands for your GP-150 or GP-180 and the pedals behind it.

## Overview

Open **Songs & sets**, import audio, and choose **Open player**. For a saved song, open it and choose **Performance**. Splitting into stems is optional.

The transport stays at the bottom: **Play song** (or **Play playlist**), **Rewind**, the song position and the time. Above it, the controls are grouped as **Tempo**, **Click**, **MIDI clock** and **Drums**. Pick a view from the Performance tabs.

- **Play**: sections, the mixer and the lyrics reader. Use this on stage.
- **This song**: speed and pitch, trim and fades, key, imported tracks, generated drums and bass, sections and cues. Saved with the song.
- **Lyrics & chords**: lyrics, the chart editor and chords.
- **MIDI**: **This song on your rig** (one line each for the audio outputs, the MIDI output, Send cues and the RC-10R, with the one thing to do next), the MIDI check, controller setup and the song's cues. The RC-10R cards show only when the RC-10R is in My rig or the song uses it.
- **Setup**: audio outputs, audience display, band sync, remote control. These apply to every song.

The desktop app has everything here. The browser build can play a song and send USB MIDI, but has no song library and no sleep prevention.

Related guides: [song library](SONG-LIBRARY.md) (saving, playlists, backups), [MIDI pedals](MIDI-PEDALS.md) (pedal profiles, triggers, macros) and [song maps](SONG-MAP.md).

## Prepare a song

1. Import the backing audio in **Songs & sets**. Choose **Open player** to confirm it plays.
2. Choose **Save song to library** or **Save and add to set**. Use **Save song changes** after later audio edits.
3. Open the saved song and choose **Check timing and audition band**. Confirm the tempo, first downbeat and sections.
4. Add lyrics, chords and any MIDI cues. Check the output routes before rehearsal.

### Tempo and beat

- The analysis detects the tempo. **Detect** finds it again and offers the half or double if the beat was counted wrong.
- If you set the tempo by hand, **Find the beat at N BPM** finds the beat from your number. Tick **Keep exactly N** to keep your number.
- **Tap tempo** (or the **T** key) sets the BPM while stopped. **Undo** puts back the previous tempo and grid. **Confirm N BPM** keeps the detected tempo.

### Key and sections

- The analysis estimates the major or minor key. **Key override** saves a correction. The key only changes how chords are shown.
- Tick **No clear third** when you hear only the root and fifth, as in a song on power chords. The key is then named by its tonic alone, such as **F#, no clear third**, and the solo scale stops taking a major or minor side. When the analysis could not tell a major third from a minor one, the key panel says so. The generated bass and keys follow the mark the next time you **Generate**: a detected major or minor chord plays as a power chord, and a bass figure plays the fifth where it would have guessed a third from the key. A chord you wrote in the chart keeps its third.
- Sections are suggested on the bar lines: intro, verse, chorus, bridge, solo and outro. Name and edit them in the section editor.
- Each section has an end mode: **Continue**, **Repeat once**, **Loop until released**, **Skip** or **Pause at end**.
- Older songs have no suggested sections. Press **Analyse again** to get them.

### Metronome and count-in

- **Metronome** is **Off**, **While stopped**, **While playing** or **Both**. Each song keeps its choice.
- Pause on the first downbeat and choose **Set first beat here** to line up the click.
- A count-in of one or two bars, a pre-roll and a start delay (up to 10 s) are set in **Metronome settings**. With a Band grid, the click follows its pulse times and bar accents. A 6/8 count-in uses two dotted-quarter pulses per bar.
- **Sound** picks the click, sticks, hi-hat, kick and hat, or ride. **My samples** loads your own WAV, FLAC or MP3 (2 seconds at most).
- **Section calls** in Metronome settings plays your own recorded word, such as "Chorus", one bar before each section with that name. Load one recording per kind (Intro, Verse, Pre-chorus, Chorus, Bridge, Solo, Outro; 4 seconds at most) and turn on **Spoken section calls for this song**. The calls play on the **Click** output at the metronome's level, so they stay as private as the click, and they play even with the metronome off. A section with no recording, a Post-chorus, or the song's first section gets no call. A seek or a jump past the call's beat skips it.
- **Send the click as MIDI** sends each beat as a drum note on channel 10, or the channel you choose. The MIDI click does not need **Send cues**.

### Audio outputs

Open **Audio outputs** to route four buses: **Main**, **Click**, **Aux 1** and **Aux 2**. Each has an output pair, a gain and a **Test** button. Each track's **Bus** in the mixer decides its route. Changes apply without stopping the song.

A private click is only private if the desk keeps its return out of the main mix, and the app can't see the desk. The **line check** in My rig therefore asks twice: **Click** (three beeps heard in your ears) and **Click on the PA** (the same beeps again, marked **PA silent** only when neither Main output plays them). Until **Click on the PA** is marked silent, **Verify for show** warns; when the PA played it, Verify for show reports an error. The line check keeps the outputs it ran on (the Main device and pair, and where the click goes). Move the click to another pair or device, or Main to another interface, and the line check says it doesn't cover the new outputs and **Verify for show** asks for a new one. A check saved before this change doesn't name its outputs, so it no longer confirms a private click. On a **Mackie Onyx8**, keep the click strip's level knob fully down and unmuted and raise its Mon send: the Onyx8 has no L-R assign switch, and its Mon send is pre-fader. **Mixer steps** in Audio outputs lists the whole setup.

The **Rig audio check** in Audio outputs and MIDI health lists the active routes. A missing Main device falls back to the system default when available. A private click mutes if its dedicated device or pair drops out and resumes when the route returns. The panel warns when the metronome or count-in shares Main. Use **Test backing level** with playback stopped and the monitor turned down. It sends two seconds of pink noise at −18 dBFS RMS before applying Main gain.

If the saved Main device disconnects while a song plays, playback pauses instead of carrying on through the computer's speakers. The same happens when the device stays listed but the computer can no longer open it, or when it loses the outputs Main plays on (a four-channel feed that drops to two would otherwise move the backing onto 1/2). While the app changes the Main output, the outputs on it stay silent until the new route is set up. A banner names the device, and **Continue on …** resumes on the fallback output. Plug the device back in and press Play to carry on through it. Band previews, rhythm previews and style auditions also play through the saved Main device.

**Saved output layouts** keep the whole routing under a name, up to 30 of them. Press **Save current outputs**, then pick a layout and **Apply output layout** at the next venue. A device is found by its ID, or by its name when exactly one device has that name. When the main or click device can't be found, choose a replacement before applying. Layouts can't be applied while a song or set plays or starts. Test each bus after applying one. **Export layout** saves one as a file and **Import layout…** adds it on another computer, replacing a layout of the same name. Setlist MIDI reads the same files.

**A spare computer kit** keeps a second computer ready for the same show. Under **Spare computer kit** in the Setup view, name the kit and press **Save kit**: the file holds this computer's output layout, the MIDI output and input by name, the pedal choice and the control setup. **Save worksheet** writes a page with each device to map on the spare, what the kit leaves behind and the cutover steps. The songs and the set are not in the kit, so export the set from Playlists and copy it with the kit. On the spare, press **Check a kit on this computer…**: each device reads **Found**, not connected, or shared by more than one device, and a Bluetooth port asks you to pair it first. **Add layout and controls to this computer** saves the layout as "*name* (show computer)" and the control setup under the kit's name, replacing saved ones of the same name. Nothing is applied: apply them in Saved output layouts and Saved MIDI control setups, choosing a replacement for any device that is missing. Send cues, permissions and pairings never travel, so the spare starts silent. Stop the show computer sending before you turn on Send cues on the spare. Setlist MIDI reads the same kits.

### Speed and pitch

- **Speed** runs from 50% to 150%. **Pitch** shifts up to ±6 semitones, with ±50 cents of fine tune.
- **Follows pitch** is set per track. Drums start off.
- **Apply pitch to chords** and **Capo** change the chord names shown, not the audio.
- Changes while playing render in the background and start on the next beat.
- The metronome is never stretched.

### Multitrack import

- **Add tracks…** or **Add folder…** adds up to 32 extra audio tracks to a song.
- Put options in the file name, such as `01 Keys L [bus=Aux1] (color=blue) (group=1,2).wav`. Use `bus=`, `gain=`, `pan=`, `pitch=`, `group=` and `color=`.
- Tracks within 5 s of the set's median length are padded or cut. Longer differences are refused.
- **Normalise song volume to −14 LUFS** applies one gain to the whole song.

### Solo scales

- **Solo scale** shows where to solo on the neck for the song's key. It starts on the minor pentatonic. For a song with no clear third it starts on the **Suspended pentatonic** (root, 2, 4, 5, b7) on the tonic, which has no third.
- Pick another scale, a root, and **Whole neck** or a box position. The diagram follows transpose, pitch and capo.

<a id="generated-drums-and-bass"></a>

### Prepare a Band arrangement

1. From **Songs & sets**, open a saved song and choose **Check timing and audition band**. You can also open **Generate drums & bass…** from **Performance → This song**.
2. In **Timing**, choose **Find the beat**, then check the downbeat. For compound time, select **6/8 (two dotted-quarter pulses)** and check the pulse against the recording. To correct a short or long bar, set **Bar to move** to the number of the following bar and choose **Bar line earlier** or **Bar line later**. Each press moves that line by one pulse. That changes the bar after it too. When the recording has one short or long bar, such as a bar of 2 in a song in 4, set **Bar to move** to that bar and pick its beats under **Length of bar**. The line under it says how many later bar lines move, how far, and when the next bar then starts. **Set bar length** moves every later bar line with it, so the later bars keep their length and no beat time moves. **Undo bar length** puts the bars back. The click's accent and the bar numbers follow the new bars, and the band plays them when you generate it again.
3. In the chord chart, write the intended changes, including passing chords and inversions such as `[C/E]`. A written chord holds until the next written instruction. Use `[N.C.]` to leave space with no chord or `[auto]` to resume detected harmony.
4. Choose a style and the parts to generate. Select the section before a change, open **Preview options**, and turn on **Across next section transition**. Choose **Original recording**, **Saved arrangement** (when available), or **Proposed arrangement**, then press **Preview**. The versions use the same passage and comparable levels, subject to peak headroom. With an unsplit recording, the new parts play over the backing.
5. Choose **Generate** when the transition sounds right. Use **What plays** to choose Original, Generated or Both. Fix a bass note by selecting its beat in the Band **Notes** strip. Save the song to keep the rendered tracks.
6. After **Generate**, the part view says for the section shown where each part came from, with the bars: **played like the take**, **simple beat on the take's kick**, **pattern from the take**, **style (the take was unclear)**, **style**, **kept by you** (a locked section) or **rest**. A part you did not generate again keeps what it said before. When the kick and snare repeat in the take but the hi-hat does not, the drums say **Learned the kick and snare from the take**: the hi-hat keeps only the steps the take plays in most bars, or plays once on each beat when no step repeats. A take with no hi-hat gets none.

Inside a section the drums and the bass take turns at the end of each four-bar phrase: the drums turn around on the first phrase of each pair and the bass varies the second, so they don't both fill at once. When a sung line starts in the last two beats of a phrase, neither part fills there, so the singer's way in stays clear. The singing is read from your chart's timed lyric lines, so a song without them fills as usual. The last bar of a section still leads into the next one with both parts. Mark a bar **Fill** when you want the band to hit it together. A song saved before this change keeps its parts until you choose **Update…** beside **This song uses the earlier band patterns**.

To drop a part out under a lyric for only part of a bar, click the bar, choose **First beats** or **Last beats** under **Rest for** and a **Length** of 1 to 4 beats, then **Drums out** or **Bass out**. With **First beats** the part rests from the downbeat and comes back after those beats; with **Last beats** it rests to the end of the bar, and a bass note before the rest stops where it starts. A rest wins over a generated fill or lead-in on the same beats; a bass note you set by hand still plays. **Whole bar** rests the bar as before. RC-10R drum automation only sends a break for a whole-bar **Drums out**, because the pedal's break takes the whole bar, so the pedal plays through a shorter rest.

Each section can choose how its generated bass meets the kick, under **Bass and kick** in the section's **More band options**. **Land together** plays with every kick, as **Lock bass to kick** does. **Hold through** lands with a kick only on the bar's first beat or where the chord changes, and lets a held note ring over the rest. **Answer** lands on those same kicks and moves a bass note that sat on any other kick to the step after it, so the bass replies to the drummer. **Keep my timing** ignores the kick. **Auto** follows the song's **Lock bass to kick** switch. A note pulled onto the kick no longer moves across a chord change, so a pickup into a new chord stays a pickup. A song saved before this change keeps its parts until you choose **Update…** beside **This song uses the earlier band patterns**.

The **More** menu can export MIDI, export drum passages for the BOSS RC-10R, or remove generated parts. In the RC-10R export, **On the pedal** keeps what plays on this computer apart from what the pedal plays. It lists what the pedal file changes: a tempo rounded to a whole BPM, hits moved onto the file's grid of 96 steps a beat (with how many and how far), hits of one drum that land on the same step, and low and mid toms the pedal may play as one tom. The pedal result stays untested until you listen there; the same lines are in the import guide. For keys, bass or drums, you can use your own rendered audio. Tone chains for generated parts require the desktop app.

### Practice mute

On the Play tab, tick **Guitar**, **Vocals**, **Bass**, **Drums**, **Piano** or **Other** under **Practice mute**. Every song that loads is muted for that instrument. Songs keep their own mix, and the setting comes back after a restart.

## Lyrics and chords

- **Generate lyrics from vocals** writes lyrics with a local Whisper model. Nothing is uploaded. Set **Lyrics language** first if you know it.
- **Time pasted lyrics** keeps your own words and times them to the vocals. Lines that need a listen are marked: **check** (placed between its neighbours), **transcript** (timed from the transcript's words, not by their sound) and **not sung** (this recording seems to leave the line out; it stays in your lyrics). Mark each one checked after listening. When the recording sings words that are not in your lyrics, such as a line sung twice or an ad-lib, the status names where; those words are not added.
- **Skipped on this take.** A line the chart sings more than once, such as a chorus line, can be timed into the wrong repeat, and a take can leave one repeat out. Each such line, and each **not sung** line, has a **Skipped on this take** button for that one place. A skipped line is struck through here, stays in your lyrics and the chart editor, and is left off the stage reader and the audience screen. **Sung here** brings it back and marks the place as heard. The marks belong to the chart's lines, so a new or restored chart starts without them.
- After a split, the app drafts chords from the stems. Check drafts before you play. Your own chart always wins.
- The reader follows playback when **Follow playback** is on. Click a chord for a guitar shape. **A− / A+** changes the text size.
- **Edit chords, lyrics & MIDI** edits each row. Playback pauses while you edit.

Give lines a timestamp so they follow playback:

```text
[00:00.00] [C]**Verse**
[00:12.50] [Am]Words here {midi:pc 1 0}
[00:24.00] [F]Chorus {midi:cc 1 64 127}
```

- Untimed lines stay on screen but do not move.
- `**bold**`, `*italic*`, `# heading` and `{color:red}…{/color}` work. A `// ` line is for the editor only.
- **Autoscroll** moves **Line by line**, **Between timed lines** or at a **Constant speed**. A manual scroll pauses it for six seconds.
- **Import** reads ChordPro and chords-above-lyrics text (`.cho`, `.chordpro`, `.pro`, `.crd`, `.txt`). Import replaces the chart, so remove its MIDI commands first.

### PDF charts

- **Attach PDF chart** adds a lead sheet or score. **Show PDF chart** and **Show text chart** switch between them.
- Pen, highlighter and text notes are saved with the song. **Turn page at this time** records page turns while you rehearse.
- A PDF over 50 MB is refused.

## MIDI cues

A cue is a MIDI message at a time in the song. Write it as a chart token, or build it in **Song MIDI cues**.

| Token | Message | Notes |
| --- | --- | --- |
| `{midi:pc ch n}` | Program change | Channel 1–16, program 0–127. |
| `{midi:cc ch n v}` | Control change | Controller and value 0–127. |
| `{midi:note ch n v}` | Note on | Needs a matching `off` later. |
| `{midi:off ch n 0}` | Note off | |
| `{midi:sysex F0 … F7}` | System exclusive | Hex bytes. |

Empty or incomplete tokens are rejected. Triggers, cues on a section, macros and song MIDI files are in the [MIDI pedal guide](MIDI-PEDALS.md#triggers-macros-and-song-midi-files).

The cue preview in the MIDI view lists every message the song will send, with its time, bytes and target pedal. **Download cue list (CSV)** saves the list, and **Download cue sheet for the bench (JSON)** saves a `cue-sheet-v1` file that the RC-10R Workbench can load and step through without the song. The file always holds the song's RC-10R cues; while the song plays its own drums instead, as with Send cues off, the preview's list leaves them out and says so. The file also lists what it leaves out: messages sent On load, On play and at other moments rather than at a song time, section cues with no matching section, malformed messages, messages past the 5,000 limit, and messages on a shared channel that name no pedal. A song that follows its recorded beats is marked, because the bench replays at a steady tempo. The Workbench shows that list beside its replay, so a bench run that passes is not read as a test of the whole song.

After a replay, the Workbench's **Export result for the app** saves a small `rc10r-bench-result-v1` file: the replay settings, the transport and firmware as recorded, and each replayed cue's time, bytes and result (passed, failed as late, missed or wrong, or not observed). **Import bench result…** in the cue preview keeps it with the song, on this computer, up to 20 a song. Each result is checked against the song's cues as they are now: the same tempo and exactly the cues the bench would replay with the same settings. When the song has changed since the test, the result says **Test no longer matches** and what changed, so replay the song again. A file edited after export is refused. Results of the same cues, settings, transport and output are one test, and a newer run replaces the older. A USB test and a test through the rig stay separate. Once a newer test of the same part over the same transport and output matches the song, an outdated result says **Superseded** instead. The RC-10R card shows the newest RC-10R result that still matches (or the newest one when none does) as a note, ticked only when it still matches and every cue passed. **Check playlist** shows the same line for each song: a note when it passed, a warning when a cue failed or the song changed since the test, and nothing for a song with no bench result. A result is evidence for that bench setup only. Importing never sends MIDI, never turns on Send cues and never changes the song.

### Arming

- Pick an output and switch on **Send cues**. This is called arming. It is remembered for that output across songs and restarts. If the output drops and comes back mid-song, the app waits for you before sending again, so a reconnect never recalls a patch.
- **Disarm** or **Panic / stop MIDI** turns it off. Removing the port disarms.
- Pausing, seeking or leaving the Song screen clears queued cues.
- After a seek, the app first sends the latest bank, program change and controller values, so the pedals match the new position. Before the song's first patch cue, that is the patch its On load command set.
- A stop lets go of a switch that a cue had pressed (127, then 0 within two seconds). If the cable was out, the release, the notes and the clock's Stop follow when you turn cues on for that pedal again.
- Looper, tap tempo and trigger controllers are not replayed. Add `{chase}` or `{nochase}` to change that for one cue.
- **MIDI preflight & timing** warns about cues past the audio, conflicts and missing note-offs. Warnings never block a cue.

### More MIDI outputs

Lights, a looper or a second board can sit on a USB port of its own while the pedal stays on the main output, which may be Bluetooth.

1. Select **Enable USB / system MIDI**, then open **More MIDI outputs** in the MIDI view.
2. Type a name, such as Lights, and select **Add output**. You can have three.
3. Choose its port. Each output needs one of its own, and the main output's can't be shared.
4. Switch on **Send to Lights**. It is remembered across songs and restarts, apart from **Send cues**.
5. In **Song MIDI cues**, set **Goes to** to the output, or write its name before the command: `{midi:>lights pc 1 5}`. The [MIDI pedal guide](MIDI-PEDALS.md#cues-for-another-output) has the forms.

- An output that is missing, off or unplugged holds its own cues. They never go to another output, and the others play on. The **MIDI check** and **Check playlist** say which songs need it.
- One that comes back during a song says **Check the device, then send to it again**. Sending again brings it to the state the song has at that place.
- Pause, seek, sleep and the end of a song clean up each output like the main one. **Panic / stop MIDI** and **Disarm** turn them all off. After a sleep, **Send cues** turns on again the ones you had on.
- **MIDI clock** on a named output is sent only while the app clock and timecode are off for the main one, so two devices never follow two clocks from one song. Its tempo is the song's.
- **Before song preparation**, song tempo, timecode, the RC-10R's drums and the count-in belong to the main output. A named output gets its opening state as the song starts.

This has been tested with simulated outputs only. Try your own devices together before a show.

### Before song preparation

Some pedals need time to load a preset before the music starts.

- **Prepare pedals** runs the setup and stops at **Ready to play**. Press **Play** when you are ready.
- In **Song MIDI cues**, set **When → Before song**. In a chart, use `{midi@prepare:pc 1 5}`.
- Set the **Preset loading wait** and **Gap between setup commands** per song, or with **Use these as defaults**. Each line can add its own **Wait after (s)**.
- **Next preparation sequence** shows the exact order. The preview sends nothing.
- **Cancel start** stops the remaining commands. It cannot undo commands a pedal already received.
- **Ready** means the commands were sent. It does not confirm the pedal's settings.

#### Preparation command repeat rules

| Repeat | Behaviour |
| --- | --- |
| **Every start** | Runs on each new preparation, including resumes. This is the default. |
| **Only from beginning** | Runs only when preparing from the song's start. |
| **Once per song load** | Runs once after a load. Pausing or seeking does not re-enable it. |

**Reset once commands** clears this history without sending anything.

### Tempo and clock

- **GP-180 tempo:** send the tempo once and let the pedal make the clock. Use the **GP-150 / GP-180 + pedals** preset, or add **Valeton GP-180 → Set tempo (BPM)** at time zero.
- **Send MIDI Clock** was not stable on the tested rig. See [hardware results](#hardware-results).
- **MIDI timecode** sends 24, 25 or 30 fps (non-drop), with an offset per song. It replaces app clock. Use USB.

### Setup presets

- **GP-150 / GP-180 + pedals**: sends the song BPM once at start, with no clock. Tempo goes on channel 16 by default.
- **MIDI commands only**: plays cues with no tempo or clock.
- **Continuous clock**: turns on song MIDI clock.

## Pedal commands

**Song MIDI cues** has named commands for the Strymon TimeLine, BOSS RC-10R, IR-200 and SY-200, and the GP-150 and GP-180. Pick the pedal and channel, then **Add pedal command** or **Send pedal command now**. Pedal profiles and custom pedals are in the [MIDI pedal guide](MIDI-PEDALS.md).

The channel addresses the pedal. It does not change the pedal's own setting.

Before you replace a SnapTone or User IR on a GP-150 or GP-180, point at its slot under **On your GP-180** in **Tones**. Beside the presets that play it, the tip names the saved songs whose cues recall those presets, with the preset numbers. Songs whose chart can't be read, and songs with a preset change that has no pedal label, are named as not checked, so a short list is never taken for a complete one. Cues from a song's MIDI file are not read.

### Automatic RC-10R rhythm cues

- **Automatic RC-10R drums** in **MIDI** plans memory recalls, pattern changes and the ending for a song or playlist. **Preview automatic cues** first.
- Match the receive channel and the four CC assignments to the pedal's MIDI menu.
- **Save automatic cues** adds a marked block to each song.
- Test the whole song, including the last chorus, before a show.

### The RC-10R pedal card

- **Read the RC-10R…** (MIDI → **RC-10R pedal**, macOS desktop app) reads the pedal's MIDI settings and memories over USB. It writes nothing; the pedal leaves performance mode for a few seconds, so stop its rhythm and looper first. If macOS asks to allow access to a removable volume, choose **Allow**.
- After a read, the **RC-10R drums** card checks each song: control channel and the rhythm start, pattern-change, fill and stop CCs, plus break and level when the song's cues use them. A ✗ line names the setting to change in the pedal's MIDI menu.
- **Memories** lists each memory's rhythm, tempo, loops and the songs that use it. The cue preview warns when a memory holds loops or belongs to another song.
- **Loops** plays the recorded loops from the newest pedal backup. **Add to this song** adds one as a track.
- Each send backs up the pedal first. Loops that haven't changed since the last backup are linked, not copied, so a send backs up a few megabytes instead of the whole pedal. **Remove older backups…** keeps the five newest and any from an interrupted send.
- The RC-10R needs USB only for reading and sending. On stage the app reaches it through the GP-180's MIDI out.

### Remote control

Every live action can run from a MIDI message, a key or a Bluetooth page-turner. Choose **Edit remote control** to see the bindings.

- **Defaults:** **Start** and **Continue** play, **Stop** pauses, and **CC 80** (64–127) plays or pauses. **Page Down** and **Page Up** move between sections, or turn PDF pages. **T** taps tempo.
- **Learn MIDI** or **Learn key** binds the next message. Controllers can be **Momentary**, **Threshold** or **Toggle**.
- Tick **Double press** for risky actions such as Stop or Panic.
- Keys do nothing while you type in a field.
- **Preset setlists** has **Next preset in setlist**, **Previous preset in setlist** and **Go to setlist preset**. They switch the pedal through the open preset setlist and work on every screen, not only in Songs & sets, so a page-turner can step through presets from the setlist's stage view. Away from Songs & sets they answer keys and the saved USB MIDI input; a Bluetooth MIDI input is read only in Songs & sets. Learn the bindings here.
- **Show** has **Mark that moment**, which notes the moment in the show report. With a song loaded it also keeps where in the song the mark fell, for **Rehearsal ranges**. It works on every screen.

### Show report

**Show report**, under the MIDI check, is a log of each show kept on this computer: songs loading, play and stop, the actions you ran and whether they applied, your marks, MIDI commands that were late, dropped or failed, outputs lost and back, and sleep. Songs are shown by aliases that only this computer can match to titles, and the log holds no titles, lyrics, file paths, port names or SysEx. Open it to see the report with times from the start of the log, untick what to leave out, then **Save report**. Nothing is sent anywhere. The log keeps the last 2,000 events, writes a gap line when too many come at once, and carries on after a crash. **Clear log** asks once more before it starts a new one.

**Release run sheet**, at the end of the show report, is the one answer for whether a set ran on this build. It covers the songs loaded since the app last started, so open the app, play the set from the start, then choose what the run used (the simulator, real audio, or real audio and the pedal), set how many songs the set has and mark each song **Heard clean** or **Problem heard** after listening. The result is **Pass** only when every song played and stopped with no fault in the log and you heard each one clean. A song that never played, a song you did not mark, a missing choice or events the log could not keep make it **Incomplete**, and a fault or a problem you heard makes it **Fail**, with the song named. A pass without the real pedal says it does not stand for the pedal. **Save run sheet** saves it as a text file with the build and platform. What you choose on the sheet is kept for that run, so you can close the show report and come back to it. Starting the app again starts a new run with an empty sheet.

### Load songs from MIDI

A program change or Song Select on the selected input can load a saved song.

- Turn it on under **Load songs from MIDI**. In a song's **Song trigger** panel, choose **Learn trigger**.
- **While a song plays** is **Ignore** (default), **Arm as next** or **Stop and load now**.
- The song waits for Play unless **Start a song as soon as a trigger loads it** is on.

### Saved control setups and the device check

**Saved MIDI control setups** in the MIDI view keep your remote bindings, macros, song triggers, tempo-on-start choice and timecode under a name, up to 30. **Export setup** saves one as a file and **Import setup…** reads one back, so a setup can move to another computer. Physical ports and the remembered Send cues choice are not saved, so applying a setup never arms an output. Setup files from Setlist MIDI import here too.

**MIDI device check** lists the enabled inputs and outputs, and each pedal's channel and trigger controllers. With playback stopped and Send cues on, **Send test note** sends one note on the chosen channel and its release 150 ms later, so you can see that the right device answers.

## Playlists

Make playlists under **Songs & sets**. Sets, smart playlists, the queue and history are in the [song library guide](SONG-LIBRARY.md#playlist-sets-and-smart-playlists). To play a request next and then carry on with the set, use **Take a request** in the queue panel ([Queue](SONG-LIBRARY.md#queue)).

- After saving, run **Check playlist** for file sizes and cue preparation, then **Verify for show** for checksums and current routes. **Freeze for tonight** then lists any later change to the show's songs, order or rules.
- **Load set paused** prepares the set. **Play playlist** or **Play from here** starts it.
- Each next song loads in the background. If it is still loading at the join, playback starts when it is ready. Pausing or seeking can trigger a fresh preload.
- If the next song cannot be prepared while the current one plays (a damaged file, or not enough memory for both), the app says so at once and lets the current song finish. It then loads the next song once more and, when that works, waits with **Next song needs a start** until you press Play, instead of starting it after an unplanned gap. If it still cannot load, the set stops and names the reason.
- Switching between tabs within **Songs & sets** keeps the set playing. Leaving that screen pauses it.

### Set sheet

Open **Download set sheet** in a set or smart playlist to save the running order as text or CSV for the crew. It lists each song's duration, running music time, entry instructions such as **Wait for Play**, and stage notes. In a set, **Show handoff times** takes a crew call and a show start, each set can have a **Break before set** in minutes, and each entry can have a **Stage note** of up to 500 characters. With a show start, the sheet gives each song a planned start time that includes the breaks. Music times count one pass through each trimmed song at its saved speed, so holds, repeats and crossfades are left out.

Each set entry can also have a **Plan if the playback stops**: the last chord that is safe to hold, a phrase to repeat, the patch to select by hand, the count and the ending. **Download emergency strip** saves one line per entry with that plan, the song's key, its capo and any pitch shift the track plays at, and says "No plan saved." for an entry without one. Print it or copy it to a spare device, so it can be read with the computer off. At line check, make sure your guitar still reaches the PA without the computer's audio interface.

**Check playlist** also names the heaviest moment of the set for memory: the song and the one loaded after it that need the most decoded audio together, with how much is tracks, speed or pitch renders and live band changes, and whether it is over the 1.5 GiB budget. A song saved at another speed or pitch counts its render as well as its tracks, and a song that comes twice in a row counts twice, because the playlist loads it again. Under the estimate, kept apart from it, is what the app measured just now. The estimate comes from file sizes, not from what the computer holds, so check a long set on the smallest computer you will play it on.

**Joins between songs**, in the full report of **Check playlist**, shows how each song starts after the one before, worked out from the saved songs the way the playlist decides it at the join. A song with no setup starts the moment the last one ends, or crossfades into it with the crossfade setting; a count-in turns the crossfade off and starts at the last song's end. The join stops between songs when the next song has Before song commands, when either song uses the pedal's drums, or when the crossfade is longer than the song: the last song then plays to its own end, and is never cut short to make the join fit. A strip shows the last two bars of one song and the first two of the next on one clock, each in its own meter and tempo, with the pedal setup and count-in between them. Under it, the report says whose cues and clock run at each moment, which drums each song plays and which preset each pedal channel is on. When the next song recalls another preset once the last song has ended, it says that a delay or reverb tail still ringing can be cut. **Listen** plays the end of one song and the start of the next on the Main output, mixed as the audience hears them, with the cues off: nothing is sent to MIDI, a long setup is shortened and a wait for Play becomes a short pause. It waits while a song or a set plays, and stops when one starts. The times are the configured waits: audio loading and MIDI delivery can add to them, so try the joins with the rig at rehearsal.

**Make emergency tracks**, in the same place, writes a folder for a spare player in case the computer fails. Each set entry becomes one stereo WAV, numbered in running order (`01 Insomnia.wav`), so a song played twice gets two files. The file has the song as it plays on Main: its saved volumes, pans and mutes, its drums and bass choice, its trims and fades, its speed and pitch, and its loudness setting. A song that chose the pedal's drums gets the drums it plays when the pedal is not armed. Tracks on the click bus or an aux bus, and tracks named like a click or guide, stay out, so the files have no click, count-in, spoken guide or MIDI. `00 Cue card.txt` lists each file with its length, key, capo and pitch, the sound to select by hand (the patch from the entry's plan), the drums in it and what was left out. Each file is read back after it is made and checked against the mix. A mix that would clip is turned down as a whole and the card says by how much, and a file with nothing audible in it is flagged. The folder is dated (`Friday set emergency tracks 2026-12-16 2105`) and is called `(incomplete)` until the last file is written, so **Stop**, a missing song or a failed write never leaves a folder that passes for a finished one or replaces an older one; a stopped or failed export removes its folder. Nothing starts by itself: before you start a file at the end of a song, stop the pedal's drums and the computer's feed to the desk. The files are for your own use at your own shows.

### Gapless and crossfade

- **Crossfade (s)** runs from 0 to 10 seconds. A prepared next song joins gaplessly at 0. **Crossfade to next** starts the prepared song early.
- **Trim start** and **Trim end** cut the ends. **Auto** trims to the audible part.
- **Fade in** and **Fade out** run from 0 to 10 seconds.
- **At the end** is **Play the next song**, **Stop the playlist** or **Loop the song**.

### Live jumps and loops

- **Tap a section** to arm a jump. **Double-tap** to jump now.
- **Loop** repeats the current section until you tap **Exit loop**.
- Jumps keep the metronome on the bar grid. Cues in a skipped section are not sent.

### Rehearsal ranges

Open **Rehearsal ranges** in the This song view to save a named range in seconds of the source song, up to 24 for each song. Choose a range while stopped, press **Enter rehearsal range**, then Play: the range loops with your count-in and mix. During a rehearsal, Send cues is held off without changing your saved choice, sections and play counts pause, and stage mode can't open. **Exit rehearsal** restores the song's live range and where it was, and re-arms the output that was armed before. If you pressed Panic during the rehearsal, cues stay off.

A moment you marked with **Mark that moment** while a song was loaded is listed there with its song time, newest first, up to 12 a song. **Save as range** saves a range from two bars before the mark to two bars after it, counted on the song's beat grid, or on its tempo when it has none. Check the range, then enter it as usual: it never starts looping by itself, and the rehearsal still holds Send cues off. **Forget** removes a mark. The marks are kept on this computer only and never change the song's saved settings until you save a range.

## Stage mode

Prepare the song or set, arm MIDI if it uses cues, and choose **Enter stage mode**.

- Large lyrics, a status strip (section, bars left, what is next) and a timeline. Setup, the mixer and seeking are locked. A song without lyrics or chords shows its road map instead: one block per section, sized by its length, with the current section filled and the next one outlined.
- **Play/Pause** is always there. Play starts with one tap. While a song plays, **Pause**, **Stop playback** and **Panic / stop MIDI** need a 0.6 s hold or a second press, because a pause stops the song the same way Stop does. The button fills from left to right while you hold it.
- **Panic / stop MIDI** pauses, clears queued MIDI, disarms and turns Send cues off.
- Stage mode does not arm MIDI or change the BPM. It stays on across playlist songs.
- **Audio ready** means the song can play without cues, MIDI clock, timecode or a tempo send. For songs that use MIDI, **No MIDI** asks for the assigned output and **Cues off** means it is connected but disarmed.
- **Check audio outputs** shows the actual Main and Click routes when one falls back or disconnects. Scheduled cues show the chart plan. Rig state distinguishes commands the app sent from reports received from the pedal.
- If the song has no lyrics or chords, choose **Exit stage** to add a chart.
- On the desktop, stage playback keeps the screen awake until you pause or exit.
- **Daylight** in the stage **⋯** menu, or **Display** in Setup, switches Performance and Stage to a light paper palette for outdoor gigs. **Follow the computer** changes with the computer's appearance, but never while a song plays.
- To rehearse a failure before the show, use **Rehearse a failure** in Setup. See the [show-day drill guide](SHOW-DAY-DRILL.md).

### Audience display

- **Open audience display** opens a second window for the lyrics, chords or a PDF page. Choose **Show on** to pick the display.
- If the display is unplugged, the window moves to the main screen. Playback continues.
- **Black between songs** and **Blackout** blank the screen.

### Band sync

Band sync lets bandmates follow on phones or tablets. It is off until you start it.

- Choose a private network address and port (8787 by default), then **Start band sync**.
- Bandmates open the address or scan the QR code, then type the six-digit PIN.
- **Allow followers to play, pause and stop** is off by default. **Stop band sync** disconnects everyone.
- The traffic is not encrypted. Use it on a network you trust.
- If a follower's phone stops hearing your app for five seconds (a locked phone, a weak access point), its screen shows **Lost link · last seen** with the section and the section that comes next, and the words stay there until the link is back. While the link is fine, a follower's screen labels the next line with **Next:** and its section when the song is about to change section. Stopping band sync clears the song from every follower's screen.

## Bluetooth

Bluetooth MIDI carries cues, transport input and clock. It cannot edit the pedal. Use USB for presets and settings. Bluetooth audio and Bluetooth MIDI are separate. Pairing the pedal as a speaker does not give you MIDI.

### Connect on Mac

1. In the Device screen, choose **Open macOS MIDI setup**.
2. In Audio MIDI Setup, choose **Window → Show MIDI Studio**, then **MIDI Studio → Open Bluetooth Configuration**.
3. Connect the pedal. Return to Tone Studio.
4. Enable USB / system MIDI if needed, select the pedal's **MIDI output**, then switch on **Send cues**.

### Connect on Windows or in a browser

1. Keep Valeton's phone app disconnected, and keep the pedal close by.
2. In the Device screen header, choose **Connect Bluetooth MIDI** and pick the pedal.
3. If the pedal asks for a PIN, pair it in your system's Bluetooth settings first.

The chooser lists GP-150, GP-180 and Valeton devices, and any device with the standard Bluetooth MIDI service.

### Send cues over Bluetooth

1. On the pedal, set **MIDI IN Source** to **BT Only** or **Mixed**. For pedals downstream, set **EXP/FS jack 2** to MIDI OUT.
2. Set each downstream pedal's channel. Check the GP-180's channel filter.
3. Add a timed command in **Song MIDI cues**, switch on **Send cues**, then use **Send MIDI now** to check the pedal responds.
4. Play the song.

### Reconnects and diagnostics

- If the link drops, the app shows **Reconnecting… (attempt n)** and retries by itself, up to every 30 seconds. **Stop reconnecting** gives up.
- A reconnect never starts playback. If a song is playing or paused part-way, cues stay off and a notice says **Connected. Check pedal before sending.** Choose **Send from the next cue** to send again without the patch, controllers or load triggers from earlier in the song, or **Keep cues off**. Between songs the same pedal re-arms by itself when Send cues is remembered for it. A different Bluetooth device is never armed by itself.
- A timed command more than 250 ms late is dropped and counted. The link stays open. Note-offs and the release of a switch press that went out are always sent.
- A write that fails or takes over a second closes the link. It is not retried.
- **Copy diagnostic report** and **Save log** include Bluetooth state and counters.
- **Copy diagnostic report** also lists the MIDI ports the system shows: maker, state, which inputs and outputs pair up by name, ports that share a name, the MIDI and SysEx permission, and whether the pedal was heard on its port. **List MIDI ports** in a song's MIDI check shows the same list, with **Copy MIDI port list**. A port can be listed and still be held by another app.

### Hardware results

Rig: Valeton GP-180, firmware 1.1.1, with a Strymon TimeLine on its MIDI OUT. GP-150 has not been tested on hardware.

| Date | Rig and link | Check | Result |
| --- | --- | --- | --- |
| 21 Oct 2026 | GP-180, USB | Read and back up presets | Passed. Inspection and a full 200-preset backup. |
| 26 Oct 2026 | GP-180, USB | Editor writes | Passed. Preset writes from the editor. |
| 21 Oct 2026 | GP-180, Bluetooth | Editor connection | Failed. The editor hello connected but got no reply. |
| 22 Oct 2026 | GP-180 + TimeLine, Bluetooth | Timed patch changes | Passed. Patches 15, 16 and 13 changed on time, and a seek did not replay cues. |
| 22 Oct 2026 | GP-180 + TimeLine, Bluetooth | One-time tempo | Passed. 120 and 141 BPM held steady. |
| 22 Oct 2026 | GP-180 + TimeLine, USB | One-time tempo | Passed. 90 and 120 BPM held steady. |
| 22 Oct 2026 | GP-180 + TimeLine, Bluetooth | Continuous MIDI clock | Failed. Large tempo jumps. |
| 22 Oct 2026 | GP-180 + TimeLine, USB | Continuous MIDI clock | Failed. Drift of about 3 BPM (119 to 122 at 120). |
| 28 Oct 2026 | GP-180, Bluetooth | Several commands in one Bluetooth packet | Failed before the ordering fix. 2 of 17 pairs arrived out of order. |
| 28 Oct 2026 | GP-180, Bluetooth | Several commands in one Bluetooth packet | Passed after the ordering fix. 17 of 17 pairs arrived in order. |

The Device screen shows the same results for the connected pedal under **What has been checked on a real pedal**, and a song's **MIDI device check** shows the cue checks for its output. Each line says how sure the result is: **Observed on one setup**, **Failed**, **Documented** (in the maker's MIDI list only), **Simulated only**, **Unknown** (the pedal is not identified, or its firmware differs from the one checked) or **Off on purpose**. A failure stays listed beside a later pass.

## Troubleshooting

- **Nothing reaches the pedal.** Check that **Send cues** is on, the output is right and the channel matches the pedal. Use **Send MIDI now** to test one command.
- **"N late MIDI commands dropped".** A stall never disarms the song. A message more than 250 ms late is dropped rather than played out of place. Note-offs and the release of any switch press that went out are always sent, and a release whose press was dropped is held back. Check the pedal if a patch looks wrong.
- **Cues stopped and the output disarmed.** Timing could not recover. Check the pedal, rearm and choose where to resume.
- **Tempo jumps.** Turn **Send MIDI Clock** off and use the one-time tempo command.
- **A pedal answers the wrong command.** Two pedals share a channel, or the pedal is on OMNI. Give each its own channel.
- **USB output silent after the Mac sleeps.** The app requests the ports again on wake. Send cues arms the pedal again if it returns, unless a song was playing when the computer slept.
- **The RC-10R lost its MIDI while its drums played.** No Stop reached the pedal, so it may still be playing. Songs that chose the pedal keep their fallback drums off, so the set never plays two drummers at once. Stop the pedal by hand if it still plays, then press **The RC-10R is silent**, or turn Send cues on again so the cues drive it.
- **The computer slept during a song.** The song paused before the sleep and stays silent on waking. Send cues is off. Choose **Continue from** the paused time, **Back to the top** or **Stay paused**, then turn Send cues on when the pedals are ready. A song with RC-10R drums offers only the top, since the pedal's place is unknown. All of these work in stage mode too.
- **The audio stopped during a song.** If the computer stays awake but its audio stops for two seconds while a song plays (a driver reset, the interface dropping off, or the system holding the audio), the song pauses at that point with the same choices, and Send cues goes off. Check the interface and its cable before **Continue from**. The app never restarts the audio by itself.
- **USB editor does not connect.** Connect the powered pedal by USB and use **Look for the pedal**. Close other MIDI apps.
- **Bug reports.** Use **Copy diagnostic report** or **Save log** in Diagnostics.

## Limits

- Timing is best effort. USB and system MIDI cues go to Web MIDI up to a second ahead. Bluetooth cues go about 120 ms ahead. A queued command is not an acknowledgement from the pedal.
- The app cannot read a pedal's channel, routing or state. Missed commands are never rebuilt.
- Gapless joins happen only when the next song is ready in time.
- Audio outputs, speed and pitch, gapless joins, multitrack import and MIDI timecode are not yet tested on hardware.
- Chord estimates cover common chord types only. Key estimates are less certain for modal music and key changes. Whisper lyrics can be wrong.
- Pedal profiles come from manuals. Only the GP-180 and TimeLine results above come from real hardware.
- Bluetooth editor management and RTP-MIDI are not supported.
