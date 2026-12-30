# Changelog

All notable changes to VLTN Tone Studio. Versions match `app/package.json` and the GitHub Releases. The release workflow copies the section of the version it publishes into the release notes.

## [Unreleased]

## [0.9.70] — 2026-12-30

### Added

- **More MIDI outputs.** Lights, a looper or a second board can have its own USB port and its own cues, beside the main output. Add up to three by name in **MIDI setup**, choose **Goes to** when you build a cue, or write the name in the chart: `{midi:>lights pc 1 5}`. Each output has its own **Send** switch, timing and cleanup, so one that is unplugged or fails holds only its own cues. After it comes back mid-song it waits for you, and it then gets the state the song has at that place. App MIDI clock can go to one of them instead of the main output. The MIDI check and **Check playlist** say when a song's cues go to an output this computer lacks or that is off. Songs with no named cues play as before (spec 229).

### Fixed

- **Main and click on separate outputs of one interface** now play. On a device with four or more outputs, putting the click on 3/4 failed with "The audio outputs could not be set", which left Main silent and the click muted.
- **Back to the top** after the computer slept or the audio stopped now works in stage mode. It did nothing there, and a song with RC-10R drums, which offers no other way on, stayed stuck part-way.
- **Send from the next cue**, chosen with the song stopped, no longer recalls the patch on the next Play when **Before song preparation** is on, or when a pre-roll starts the song well before that place.
- **Show report** and **Release run sheet** count a song that joined the one before without a gap as played. It was listed as never played, so a run with such a join could not pass.
- A control change to 0 on a volume or expression controller is no longer left out when the change to 127 just before it was dropped as late. It was taken for the release of a dropped switch press, so the pedal stayed at its earlier value and nothing said so.
- **Listen** under Joins between songs can't start while a song or a set plays, and stops when one starts, so it never plays over the show on the Main output.
- **Download cue sheet for the bench** and the bench results use all the song's cues while **Send cues** is off. The RC-10R's were left out then, so the sheet lacked them and a passed test read **Test no longer matches**. **Check playlist** also counts the bar from the song's beat grid, as the song itself does.
- **Section calls** no longer say "Chorus" before a section named Post-chorus.
- Going back to the start of a song puts its **On load** patch back. After a stop part-way, the intro played on the last patch the song had reached, unless **Before song preparation** was on. A patch that no cue changes is not sent again, and `{nochase}` on the load line turns it off.
- A song paused between a cue that presses a pedal switch and the cue that lets it go no longer leaves the switch held.
- A pedal whose cable came out while the song stopped gets the clock's Stop, its note releases and its switch releases when cues are turned on for it again.
- **Send cues** turned off while the RC-10R's drums play stops the drums first.
- The notice after a sleep names the place the song now stands at when you seek before you continue.
- An earlier **Send from the next cue** no longer keeps a later **Send cues** from bringing the pedals up to date.
- The show-day drill says what a pedal that comes back mid-song does now: cues stay off until you choose **Send from the next cue**.
- **Band sync** no longer risks closing the app when a device on the network sends a broken message while its connection is being turned away because too many others are waiting to sign in.
- **A failed write or read of another slot** now puts the pedal back on the preset the app shows. A GP-5 or GP-50 could stay on the other slot, and the next knob you moved would then have changed the wrong preset.
- **Song library on Windows.** A backup, restore, PDF chart, page notes or model download no longer fails when virus scanning or indexing holds a new file for a moment. Exporting a set also copies the files on more kinds of drives that cannot link them.
- **Page notes on a PDF chart** go back to the last saved ones when saving fails, for example on a full disk. Before, the library could then refuse every backup as damaged until the notes were saved again.

## [0.9.69] — 2026-12-22

### Added

- **What will I hear?** The tone sheet and the local NAM dialog now say, before anything is sent, whether the chosen model converts for the connected pedal, whether you will hear no cab or two (a capture with its cab plus a cab IR, or the GP-200 family's CAB block after it), what a cab IR file loses (its right channel, anything past half a second), how much of an IR a User IR slot keeps, and whether the capture's level is known. A file named unlike its listed format and a model with no architecture are called out (spec 242 phase 1).
- **A spare computer kit.** The Setup view can save a kit for a second computer (outputs, MIDI ports by name, pedal and controls) with a worksheet for mapping its devices and the cutover steps. On the spare, the kit is checked against the devices there, and its layout and control setup are added without being applied. Send cues, permissions and pairings stay behind, so the spare starts silent (spec 248 phase 1).
- **Score only the take a song was checked against.** The analysis evaluation records each song's recording (its length and digest) in the truth file with `--stamp-takes`, and gives no score for a song whose recording has changed. It also keeps blind listening reviews beside each song: `--queue` lists short excerpts to hear without the app's answer, `--queue --reveal` shows it afterwards, and the report counts agreeing and differing samples, with overlapping excerpts counted once (spec 237 phase 1).
- **Install updates after the show.** Downloading an update and installing it are now separate choices: **Download** fetches and checks it, and only **Install now** restarts into it. Quitting Tone Studio no longer installs a downloaded update, so the build that played the show is the one you open next (spec 224 phase 1).
- **What has been checked on a real pedal.** The Device screen and a song's MIDI device check now say, for the connected pedal, firmware and link, which checks passed on a real unit, which failed, and which are only documented or simulated. The guide's hardware results table is written from the same reviewed results (spec 245 phase 1).
- **Learn the drums by voice.** When a take's kick and snare repeat but its hi-hat varies, Generate now learns the kick and snare from the take and keeps a steady hi-hat (the steps played in most bars, or one per beat), and the part view says so (spec 252 phase 1).
- **On the pedal.** The RC-10R rhythm export lists what the pedal file changes from the preview (a tempo rounded to a whole BPM, hits moved onto its 96-step grid, stacked hits, low and mid toms that may sound the same) and marks the pedal result untested. The import guide carries the same lines (spec 258 phase 1).
- **Fairer rhythm matches.** Match a rhythm in the Band panel's Styles tab now compares every style on the same number of its own patterns, so a style with extra measured grooves no longer wins by having more tries. It leaves out styles in another meter, and triplet styles when the accents are straight, and says which feel it heard and what it left out. **Include other meters and feels** keeps them all (spec 251 phase 1).
- **Where the parts came from.** After **Generate**, the Band part view says for the section shown which bars of the drums and bass played like the take, used a pattern or beat from it, played the style, were kept by you or rest.
- **Length of bar.** The Timing tab can give one bar its own length, for a recording with a short or long bar. Every later bar line moves with it, so the later bars keep their length and no beat time moves. A preview says what moves before you apply it, and **Undo bar length** puts the bars back.
- **Skipped on this take.** A lyric line that the chart sings more than once, or that the recording seems to leave out, can be marked **Skipped on this take** at that one place. The line stays in your lyrics and the editor, and leaves the stage and audience views. **Sung here** brings it back. A new or restored chart starts without these marks.
- **No third in the band.** In a song marked **No clear third**, the generated bass and keys play detected major and minor chords as power chords, and a bass figure plays the fifth instead of a third guessed from the key. Chords written in the chart keep their third. Saved parts change only when you **Generate** again.
- **No clear third.** The song key panel can mark a song that has only a root and fifth. The key is named by its tonic alone, the panel says when the analysis could not tell major from minor, and the solo scale starts on the new **Suspended pentatonic** on the tonic.
- **Section calls.** Metronome settings can load your own spoken word for each kind of section and play it on the click output one bar before each section with that name. The switch is saved for each song and is off until you turn it on. A seek or a jump past the call's beat skips it.
- **Take a request.** The queue panel can find a song by title, artist or key and play it next, then carry on with the set. It shows which song the set returns to and offers one **Undo request** until the request starts or the queue changes. Searching never loads a song or sends cues.
- **Bass and kick.** Each section can choose how its generated bass meets the kick: **Land together**, **Hold through** (only on the bar's first beat and chord changes), **Answer** (a step after the other kicks) or **Keep my timing**. A note pulled onto the kick no longer moves across a chord change. Saved songs keep their parts until **Update…**.
- **Rest for part of a bar.** **Drums out** and **Bass out** can rest the first or last 1 to 4 beats of a bar, so a part can drop out under a lyric and come back mid-bar. The rest silences a generated fill or lead-in on those beats, and song maps carry it as `2` or `first 2` in the Beats column.
- **One fill at a time.** Generated drums and bass no longer fill together at every phrase end inside a section: they take turns, and neither fills under a sung pickup read from the chart's lyric lines. A marked **Fill** still plays on both. Saved songs keep their parts until **Update…**.
- **Songs that use a slot.** On the GP-150 and GP-180, a SnapTone or User IR slot's tip in Tones now names the saved songs whose cues recall the presets that play it, and the songs it could not check.
- **Next song needs a start.** When the next song in a set cannot be prepared while the current one plays, the current song finishes, the next one loads once more and then waits for Play with **Next song needs a start**, instead of the set stopping or the song starting after an unplanned gap.
- **Bench results in Check playlist.** Each song with an RC-10R bench result gets a line in the show check: a note when every replayed cue passed, a warning when one failed or the song's cues changed since the test. An outdated result now reads **Superseded** once a newer test of the same setup matches the song.
- **The line check remembers which outputs it tested.** Each check keeps the Main device and pair and where the click went. When you move the click to another pair or device, or Main to another interface, My rig says the last check doesn't cover the new outputs, and **Verify for show** asks for a new one instead of trusting a **PA silent** heard on another setup.
- **Bench results come back from RC-10R Workbench.** After a song replay on the bench, **Export result for the app** in the Workbench saves each replayed cue's result (passed, failed with why, or not observed). **Import bench result…** under Preview MIDI cues keeps it with the song and checks it against the song's cues as they are now. A result of older cues, another tempo or a changed CC says **Test no longer matches** and what changed. The RC-10R card shows the newest RC-10R result as a note. A USB test and a through-the-rig test stay separate, a newer run of the same test replaces the older, and importing never sends MIDI or turns on Send cues.
- **Audio that stops mid-song** while the computer stays awake (a driver reset, the interface dropping off, the system holding the audio) now pauses the song after two seconds, turns Send cues off and offers **Continue from**, **Back to the top** or **Stay paused**, the same as after a sleep. Before, the song went silent and its cues stood still while the app still showed it playing. The show report and the release run sheet record it as a fault.
- **Band sync** followers see the coming section: **Lost link · last seen Verse 2 · next Chorus** when the link drops, and **Next: Chorus** above the next line while following, when the next line starts a new section.
- **Release run sheet** keeps your choices for the run (what the run used, the number of songs and what you heard in each), so closing the show report no longer clears them. A new run starts with an empty sheet.
- **Mark that moment** now also keeps where the mark fell in the song. After the show, the song's **Rehearsal ranges** lists its marks, and **Save as range** saves a range from two bars before the mark to two bars after it, on the song's beat grid or tempo. The range is only saved and selected: you enter it and press Play yourself, so nothing loops on its own. The marks stay on this computer, up to 12 a song.
- **Release run sheet** at the end of the show report gives one result for a set played since the app started: each song, whether it played and stopped, every fault the log saw, and your **Heard clean** or **Problem heard** after listening. It reads **Pass** only with every song played, fault-free and heard clean, and says whether the run used the simulator, real audio or the real pedal. **Save run sheet** saves it with the build and platform.
- **Copy diagnostic report** lists every MIDI port the system shows, with its maker, state, whether an input and output of the same name pair up, and ports that share a name. It also says whether MIDI and SysEx were granted, that MIDI 2.0 negotiation is not exposed to the app, and whether the pedal was actually heard on its port. The same list is under **List MIDI ports** in a song's MIDI check, with **Copy MIDI port list**. Reading it never asks for MIDI permission.
- **RC-10R drums** stay off when the pedal loses its MIDI after its rhythm started. A pedal that got no Stop may still be playing, so a song that chose the pedal keeps its fallback drums silent, with **Drums: off until the RC-10R is silent** on its chip, until you press **The RC-10R is silent** or turn Send cues on again. The app never sends the pedal a blind Stop, since one toggle could start it instead.
- **Download cue sheet for the bench** adds a list of what the sheet leaves out (trigger messages, unplaced section cues, malformed or capped messages, messages with no named pedal, and whether the song follows recorded beats), and the export note says it. Older Workbench builds ignore the list.
- **Lost Main output** now also pauses the song when the saved device is still listed but can't be opened, or when it loses the outputs Main plays on, instead of moving the backing to the system default or onto outputs 1/2. The outputs on Main stay silent while the app changes Main's device, and stay silent if the change fails.
- **Band sync** followers now see **Lost link · last seen** with the section the song was in when their phone stops hearing the performer's app for five seconds, or the connection drops. The words stay at that moment instead of running on, and follow again as soon as the app is heard. When you stop band sync, the song's words leave the followers' screens.
- **Check playlist** names the heaviest moment of the set for memory: the song and the next one loaded beside it that need the most decoded audio, split into tracks, speed or pitch renders and live band changes, with what the app measured just now shown apart from the estimate. The per-song memory note now counts a saved speed or pitch render too.
- **Show report** under the MIDI check of a song keeps a short log of each show on this computer: songs loading (by alias, never by title), play and stop, the actions you ran and whether they applied, MIDI commands that were late, dropped or failed, outputs lost and back, and sleep. **Mark that moment** is a new remote control action that notes the moment, from any screen. The report shows a preview with times from the start of the log, lets you leave out song aliases, actions, MIDI timing or connections, and is saved only when you press Save report. It holds no titles, lyrics, paths, port names or SysEx, keeps at most 2,000 events, carries on after a crash, and nothing is sent anywhere.
- **Joins between songs** in the full report of Check playlist shows how each song starts after the one before: with no gap, a crossfade, a count-in, after pedal setup, or once you press Play. A strip shows the last two bars of one song and the first two of the next on one clock, with the setup and count-in between them, and the report names who owns the MIDI cues, the clock, the drums and each pedal preset, and why a join has to stop. A preset change that could cut a delay or reverb tail is named. **Listen** plays the join on the Main output with the cues off, so nothing is sent to the pedals.
- **Make emergency tracks** in Download set sheet writes one stereo WAV for each song of a set, numbered in running order, with the song's mix, trims, fades, speed and pitch, and the drums it plays without the pedal. Click, guide and aux tracks stay out, so there is no click or count-in. A cue card lists each file's key, the sound to pick by hand, the drums and what was left out. Each file is read back and checked, a mix that would clip is turned down and says so, and the dated folder only gets its name once every file is in, so a stopped or failed export never replaces a finished one.
- **Freeze for tonight** in a set or smart playlist records the show as it is, and from then on lists anything that changed: the running order, songs added or removed, and which parts of a song (audio, track mix, chart, tempo, lyrics, settings or entry settings) were saved differently. **Freeze again** takes the changes, **Unfreeze** stops the check.
- **Plan if the playback stops** for each set entry keeps the last safe chord, a phrase to repeat, the patch to select by hand, the count and the ending. **Download emergency strip** in Download set sheet saves them as one line per song with its key, capo and track pitch, to print or keep on a spare device. The set sheet text and CSV show the plan too.
- **About** and the diagnostics report show the commit a build was made from next to the version, so a build made from fork main can be told apart from the release with the same number.
- The app has its own icon: a pedal knob with a lit green LED, on macOS, Windows and Linux and in the browser tab. Preset (`.prst`) and capture (`.nam`) files get matching file icons, and the macOS disk image and the Windows installer get their own artwork.
- **Export layout** and **Import layout…** in Saved output layouts move a layout to another computer as a file. The devices are found there by ID or by a name only one device has, and a missing device asks for a replacement.
- **Download set sheet** in a set or smart playlist saves the running order as text or CSV, with durations, running time, entry instructions and stage notes. Sets also take a crew call, a show start and a break before each set, and each entry can have a stage note.
- **Saved MIDI control setups** keep remote bindings, macros, song triggers, tempo on start and timecode under a name, and export or import them as a file. Files from Setlist MIDI import too.
- **MIDI device check** in the MIDI view lists the enabled ports and each pedal's channel and trigger controllers, and sends one test note to the armed output.
- Smart playlists show **Check playlist** once their rules are saved, and a set's check waits until its changes are saved.
- **Rehearsal ranges** in the This song view save named stretches of a song in seconds. Enter one while stopped and press Play to loop just that part with your count-in and mix. MIDI cues are held off for the rehearsal, sections and play counts pause, and stage mode waits. **Exit rehearsal** puts the song back where it was and re-arms Send cues if it was on.
- **Saved output layouts** in Audio outputs keep your bus routing under a name, such as a club rig or headphones at home. Applying one finds the same device again, or the one device with the same name, and asks for a replacement when it can't. Layouts can't be applied while a song or set plays.
- **Arrange in slots** (experimental) copies a preset setlist's presets into consecutive pedal slots in setlist order, with the usual backup of replaced slots and a read-back of each slot, then points the setlist at the new slots. It runs on the simulator, and on a real pedal only with **Experimental pedal commands** on, until it has been checked on hardware. That switch can now be turned on for every pedal.
- **Time pasted lyrics** marks a line that the recording seems to leave out as **not sung**, keeping it in your lyrics, and says where the recording sings words that are not in them, such as a line sung twice or an ad-lib. Those words are not added.
- **Import** on the Setlist screen also reads a text or CSV list of presets, one slot or preset name per line with an optional note. A preview shows what each line matched on the connected pedal before the setlist is created.
- The preset setlist stage view has the **Daylight** theme (the sun button in its top bar), keeps the computer awake while it shows, and makes quitting or restarting for an update ask first.
- Remote control can step through a preset setlist: **Next preset in setlist**, **Previous preset in setlist** and **Go to setlist preset**. These bindings work on every screen, so a MIDI controller or page-turner can drive the setlist's stage view.

### Changed

- **Several slots are never replaced without a backup.** Copying, moving, swapping, clearing or arranging presets always saves the replaced ones to Replaced presets first, and restoring a backup always saves the whole pedal first. When a slot can't be read or the backup can't be saved, nothing is written. **Back up before every write** in Settings now only decides about writes to one slot.
- Preset setlists are saved in the song library instead of only on this computer, so library backups and set exports carry them. Restoring with **Add missing pedal settings** adds the setlists the library doesn't have. Setlists saved by an earlier version move into the library the first time it opens.

### Fixed

- **The same preset twice in a preset setlist.** The setlist's stage view and the **Next preset in setlist** and **Previous preset in setlist** bindings went back to the first use of a preset that a set uses more than once, so the rest of the set could not be reached. They now remember which use is playing.
- A USB footswitch that is plugged in, or plugged in again, while another screen is open now steps the preset setlist without going back to Songs & sets first.
- A trigger switch no longer stays held on the pedal when the computer stalls and its press is repeated late or replayed to catch up.
- Choosing **Keep open** when the song has unsaved audio no longer makes the next close or quit skip the question about the running show.
- A show frozen with **Freeze for tonight** no longer reports **song settings changed** when you save a rehearsal range or mark a lyric line as checked.
- Section calls recognise a section whose number is written against its name, such as Verse2.
- The hardware check list goes by the result for the firmware your pedal runs, also when a newer check was made on another firmware.
- A setlist file that names a slot the pedal doesn't have is refused, and an import past 500 setlists says so. Such setlists could not be saved with the library.
- **A pedal that reconnects mid-song recalls nothing.** When the output Send cues was on for comes back while a song plays or is paused part-way, cues stay off and a notice says **Connected. Check pedal before sending.** **Send from the next cue** turns them back on without sending the patch, the controllers or the load triggers from earlier in the song. Between songs the output re-arms as before, and a song's load triggers no longer go out again when the same device comes back. A different Bluetooth device is never armed by itself, and a Panic still keeps cues off.
- **A late release never leaves a switch held.** After a stall of more than 250 ms, a note-off, all notes off, or the release of a pressed trigger switch still goes out, over USB and Bluetooth. If the press itself was too late and dropped, its release is held back too, so the pedal never gets a release on its own.
- Waking the computer never starts playback. A song that was playing pauses before the computer sleeps (or as soon as it wakes, when the system gave no notice), Send cues stays off, and a notice offers **Continue from** the paused time, **Back to the top** or **Stay paused**. A song whose drums come from the RC-10R offers only the top. The drill's **Sleep and wake** does the same.
- The show-day drill says what Panic really does (playback pauses and Send cues turns off; a pedal keeps any command it already received) and that a Bluetooth pedal re-arms by itself on reconnect when Send cues is remembered for it. The RC-10R card says a confirmed transfer is one you marked, not one the app heard.
- In stage mode, **Pause** needs a 0.6 s hold or a second press while a song plays, like **Stop playback**. A single brush used to pause the song, which runs the same stop as Stop: stop cues go out, a join is cancelled and pedal drums need a restart.
- The **Mackie Onyx8** mixer steps no longer tell you to turn the click strip up and switch off its L-R assign. The Onyx8 has level knobs and no L-R assign switch, and its Mon send is pre-fader, so the steps now keep the click strip's level knob fully down and unmuted with its Mon send up, warn that a USB switch replaces that strip's own input, and say that the Main USB switch records the mix on USB 7/8. Check this on your desk before trusting it.
- With a private click, the **line check** asks two questions: whether you hear the click in your ears, and whether it is absent from both Main outputs (**PA silent** or **PA played it**). **Verify for show** warns until the second one is marked silent, and reports an error when the PA played it.
- **Check playlist** and **Verify for show** no longer warn that songs using RC-10R drums will play their fallback while the playlist is stopped and Send cues is on for the selected output.
- On the GP-180, slots holding the pedal's blank patch ("It's GP-180") now count as empty: **Arrange in slots** suggests the first run of them instead of slot 001, write pickers start at an empty slot, and restores no longer count them as presets. Clearing a GP-180 slot still writes the init patch.
- When **Learn key** or **Learn MIDI** finds the key or message already bound, the message now names the action that uses it, not only the key.
- Importing a setlist from a CSV with a slot column and a name column no longer drops lines whose slot cell is empty, and no longer stores the preset's name as its note. A name that doesn't match the preset in that slot is flagged in the preview.
- Restoring a backup on a computer with no saved pedal settings now ticks **Add missing pedal settings** by default, so the backup's pedal setup is kept. The dialog says why the box is ticked or not.
- **Export this set…** no longer fails when the song library is on a drive without hard links (exFAT or FAT drives, some network folders). The set's files are copied instead.
- A library or set backup that finds a missing or damaged saved file now lists every such file, by song, in one message instead of stopping at the first. It still writes no backup until they are fixed.

## [0.9.68] — 2026-12-10

### Added

- If the saved Main output disconnects during a song, playback pauses instead of carrying on through the computer's speakers. A banner names the device and offers **Continue on** the fallback output, in the Play view and in stage mode.
- **Daylight** theme for Performance and stage mode: a light paper palette with darker state colours for outdoor gigs. Choose it in Setup › Display or from the stage ⋯ menu, or let it follow the computer's appearance; it never switches while a song plays.
- **Rehearse a failure** in Setup stages a lost Main output, a lost MIDI output, a wake from sleep or late cues through the app's real handling, with DRILL shown in stage mode. The [show-day drill guide](docs/SHOW-DAY-DRILL.md) covers the full drill with cables.
- The MIDI cue preview downloads the song's cue list as CSV, or as a `cue-sheet-v1` JSON file for the RC-10R Workbench.

### Changed

- Band previews, rhythm previews and style auditions play through the saved Main output instead of the system default.
- Large Performance and Band screens are split into smaller parts. Nothing changes on screen.
- The RC-10R's settings files are read by the same code as the RC-10R Workbench, checked against one pedal's real files.

### Fixed

- Tapping along in the Band style audition now accounts for the output latency, so taps line up with what you heard.
- An RC-10R settings file that leaves out a CC setting no longer fails the whole reading. Check playlist reports "Not in the pedal's settings file" only for a CC the songs use.

## [0.9.67] — 2026-12-07

### Added

- Generated drums can follow the recorded performance, play a plain metronome kick, or build around that kick with different playing in verses, choruses and bridges. Auto-detect chooses an approach from the recording.
- Generated bass can follow recorded notes and rests, reuse detected pitches with a new rhythm, or arrange a part from the song’s chords. Auto-detect can choose the chord arrangement when the bass stem is unclear or closely follows the guitar an octave down.
- The Band Styles tab loops a passage so you can audition independent drum and bass styles and compare them with the original recording. Dance, Hip-hop / Rap, Electro and Punk add drum grooves and chord-following bass figures.
- Apply styles to a whole song or one section. The Styles tab can suggest drum and bass styles from guitar attacks in the current passage or from a tapped rhythm.
- The set updater can apply separate drum and bass generation choices to an existing playlist.

## [0.9.64] — 2026-12-01

### Added

- The MIDI view opens with **This song on your rig**: one line each for the audio outputs, the MIDI output, Send cues and the RC-10R, a lamp for its state, and the one thing to do next. The headline says Ready, how many things to check, or what stops the song.
- In stage mode, a song without lyrics or chords shows its road map: one block per section, sized by its length, with the current section filled and the next one outlined.

### Changed

- A calmer look: flat, opaque panels in place of the glass, squarer buttons and tabs, and colour kept for state.
- The transport says what it does: **Play song**, **Play playlist** or **Pause**, with the song position next to the time. The controls above it are grouped as Tempo, Click, MIDI clock and Drums, and **Hear click**, **Hear count-in** and **Confirm 120 BPM** replace the old one-word buttons.
- Plainer words across the app: analysis results, the MIDI check and Check playlist use singular and plural correctly and leave out counts of zero. A song that plays its own drums reads "RC-10R not used", not "Not ready". The RC-10R card describes the rhythm transfer as the next step to take.
- The stage status strip shows a larger section name with its colour as a marker, and "8 bars left". Stop and Panic fill from left to right while held.
- The RC-10R cards on the MIDI view show only when the RC-10R is in My rig, the song has RC-10R cues, or the song chose pedal drums.

## [0.9.63] — 2026-12-01

### Added

- After you time pasted lyrics, the lyrics view marks the lines worth a listen: “check” for a line that sits between its neighbours and “transcript” for one timed from the transcript rather than placed by its sound, with a count above the lyrics. Mark a line checked once you have listened, or edit it and its mark goes.
- Check playlist compares the RC-10R's settings, as last read from the pedal, with every song that uses RC-10R drums: a control channel or rhythm CC that does not match, or a break or level CC that is OFF while the song's cues send it, is a warning on that song. It asks you to read the pedal when it never was, and gives the date of a reading older than a week.

### Fixed

- The RC-10R drums card now checks the pedal's Rhythm break and Rhythm level CCs whenever the song's cues send them. Before, it only checked them when you had assigned your own CC numbers.
- The MIDI click follows the audio output's own clock, like the MIDI cues, so a click and a cue on the same beat leave together and the click no longer runs ahead of the audio by the device's buffer.

## [0.9.62] — 2026-11-30

### Fixed

- The trained beat tracker no longer reads a song in double time when it counts eighth notes through an intro or a chorus: in a stretch where the beats come twice as fast as in the rest of the song, every other beat is dropped, in step with the bars around it. The trained models also run on the processor now, where their results match the reference runtime. Songs are analysed again the next time they open.
- A tempo the analysis reads no longer replaces the grid it tracked with an even one, so the grid keeps following the song's own timing.

## [0.9.61] — 2026-11-30

### Added

- My rig mode (Settings → Songs & sets): sets the app up for a GP-180 on USB. Songs & sets opens first and leads the rail without Preset setlists, the MIDI setup names the GP-180 alone and hides the Bluetooth choices, and the Play tab folds the click and clock controls into one line that says how they are set.
- "This is right" next to the song key and the tempo keeps the analysed value as your own. Analysing again then offers a different key with "Use it" instead of replacing the one you confirmed.
- Trained chord model, bundled with the app: chords are read by a trained chord recogniser on the harmony stems, then smoothed over the song with the key and beats as before, and a major or minor chord with almost no third is named a power chord. The template reader stays as the fallback. Songs are analysed again the next time they open.
- Trained beat tracker (Settings → Songs & sets, a 191 MB download): beats and downbeats come from a trained model on the song's mix, with the built-in tracker as the fallback. A few short or long bars it hears become bar starts. Songs are analysed again the next time they open.
- Pasted lyrics are placed line by line by their sound: after the transcript finds roughly where each line is, an acoustic model places the line's first word in the vocals. Lines it cannot place keep the transcript's time, and the status says how many lines were placed each way.
- The split options say how long the open song should take with the chosen model and quality, from the last such split on this computer.
- `npm run eval:analysis` scores the analysis saved in the library against truth files (key, tempo, beats, chords, sections, lyric timing).
- MIDI cues follow the audio output's own clock, so they stay lined up with what you hear when the audio device buffers, and the loop-back cue delay is kept per MIDI output.

### Changed

- Key detection hears the third: the vocals' melody now counts, a power chord on the tonic counts as half a tonic chord, the chord that starts each section counts instead of the song's last chord, and the third sounding over each bass note decides between a minor key and its relative major. A rock song in F# minor that ends on A no longer reads as A major.
- New splits default to Best with the Max preset, since every analysis reads the stems. A choice you made by hand is kept.
- Lyrics transcription defaults to the Best model with three beams. A choice you made by hand is kept.
- Speed changes render with Rubber Band's finer engine instead of SoundTouch, so drum hits stay single and held chords no longer warble. SoundTouch stays as the fallback.

### Fixed

- GP-200JR and LT: SnapTone and User IR uploads wait 50 ms between frames and use 254-byte frames, so the pedal no longer drops them and Chromium on Linux no longer splits them (from upstream, not yet checked on a real JR).
- The GP-200 family no longer shows a made-up firmware version, and the session log shows every frame of a multi-frame reply.

## [0.9.60] — 2026-11-30

### Added

- Mixer support for the Mackie Onyx8: one tap puts the backing on USB 1/2 and the click on USB 3/4, and Check playlist, Verify for show and the rig setup sheet check and describe the mixer's routing.
- Line check in My rig: play numbered beeps on Main left, Main right and the click, and send a short, reversible test to each pedal, then mark what you heard. Verify for show asks for a line check from the same day.
- Mixer inputs in Performance setup: meters for every input, a 24-bit recording of every input for each song in the set, and a practice take that is added to the song as a track lined up with it.
- Measure the delay to the pedals by loop-back and delay the MIDI cues to match.
- Remote control bindings can listen on one MIDI channel, and Check playlist warns when a binding can be fired by the app's own cues or the clock.

## [0.9.59] — 2026-11-28

### Fixed

- Adding MIDI cues to a song's chart no longer shortens the chords around them, so the generated band stays the same and a confirmed RC-10R transfer no longer shows Needs export again.

## [0.9.58] — 2026-11-28

### Added

- The RC-10R drums card reads the pedal's own MIDI settings and shows any that don't match what the song's cues send, such as an unassigned rhythm break CC.
- Read the RC-10R from MIDI → RC-10R pedal without sending anything: see every memory with its rhythm, tempo, loops and the songs that use it.
- Play the RC-10R's recorded loops from the newest pedal backup and add one to the current song as a track.
- See how much space the RC-10R backups take and remove older ones, keeping the five newest and any from an interrupted send.

### Changed

- RC-10R backups copy the pedal's settings and only the loops that changed; unchanged loops are linked to the previous backup instead of copied again.
- Sending to the RC-10R shows its steps, how much it will back up, a hint when macOS is waiting for permission, and plain messages for common drive errors.
- The automatic RC-10R cue preview warns when a song's memory holds loops or is used by another song.

### Fixed

- Saving RC-10R cues no longer asks you to export an unchanged rhythm again.
- A send whose files were written and checked keeps its export record even when the drive is busy and won't eject; ejecting retries for about 15 seconds first.

## [0.9.57] — 2026-11-26

### Added

- Save an imported backing track and add it to a set in one step, then open Band Timing directly from the saved song.
- Compare the original, saved and proposed Band arrangements over the same section transition at matched levels.
- Set a 6/8 grid and adjust individual bar lines. Band, click, count-in, Stage and MIDI export share the timing grid.

### Changed

- Backup restore previews identical arrangements, alternate charts and mixes, and missing rig dependencies. Restores keep the destination rig by default.
- Stage reports audio-only readiness and calls attention to an unavailable audio route or expected MIDI output.
- Preset and performance screen names match their navigation labels. The guides walk through the first backing track, Band arrangement, verification and offline restore.

### Fixed

- Generated parts preserve written passing chords, slash bass, altered fifths, and explicit no-chord passages.

## [0.9.56] — 2026-11-25

This beta republishes the v0.9.55 app with fresh installers and update metadata.

## [0.9.55] — 2026-11-25

### Added

- **Verify for show** checks saved audio and chart checksums, the active audio routes, and the selected MIDI connection. Playlist checks estimate decoded audio for each song and its next preload.
- **Export this set** copies the selected playlist, saved audio, charts, mixes and cues to a portable backup with its pedal setup and tone and macro dependency inventory.
- MIDI health checks backing routing for a connected GP-150 or GP-180. **Test backing level** sends a two-second pink-noise signal through Main.

### Changed

- Stage shows scheduled cues separately from sent and reported pedal state, flags MIDI timing faults, and has a visible **Exit Stage** control.
- **Songs & sets** opens the song library. Import a backing track and choose whether to play, prepare it for a set or split stems. New installations ask which pedals you own.

### Fixed

- A private click mutes if its output device or channel pair becomes unavailable. Backing keeps a usable route and Stage displays the current fallback.
- Opening Tones or Settings with a fresh Mac profile skips the Keychain lookup. Stored TONE3000 sessions on Mac and Windows use asynchronous secure storage.

## [0.9.54] — 2026-11-25

### Fixed
- Held notes in the generated Fingers and Pick bass parts sustain through their written duration and keep decaying like the original recording.
- New songs with a basic beat in the original drum stem default to the generated style. You can still choose the original pattern.

## [0.9.53] — 2026-11-24

### Added
- Let generated drums learn a pattern from the song’s original drum stem, or choose new grooves, fills and drummer feel from Engine 4.
- Give later choruses a lift. Choose each section’s cymbals, kick, snare, bass articulation, octave jumps and hi-hat openness. Preview busyness and loudness on a pad, copy settings, lock a part’s notes or start with a band preset.
- Add piano, electric piano or organ, synth pads and rhythmic chords, synth bass, and per-section tambourine, shaker, claps or cowbell.
- Lift, soften, switch to drums only or take the band out at the next bar from Stage mode, a key or a footswitch.
- Name TimeLine, SY-200 and IR-200 presets and schedule them by section in the song’s Rig table. My rig has pedal setup cards, recall and clock tests, channel checks and a printable setup sheet.
- Follow recorded beats with MIDI clock and choose tempo settings and TimeLine divisions per song. Stage shows the last known pedal state and offers Reset rig and a one-step Solo change.
- Add breaks and section levels to RC-10R cues. Save memory settings with a song and compare them with a pedal backup.

### Changed
- Fingers and pick bass tones use more recordings and velocity layers, add real ghost and short notes, and reach low B.
- Pedal settings are now saved with the song library and its backups.

## [0.9.52] — 2026-11-23

### Added
- Rename a SnapTone or User IR on the GP-200: right-click a filled slot in Tones > On your GP-200 and pick Rename. The app reads the name back to check it.

### Fixed
- GP-150 preset numbers after overwriting presets. The Library and the preset bar showed the right names under the wrong slot numbers, so the arrows in the Rig jumped to other presets. Slots now follow the order of the pedal's list.
- Open dropdown lists were unreadable on Linux (white text on a light list).
- Security fixes: Electron and other dependencies updated, and several file reads hardened.

## [0.9.51] — 2026-11-20

### Added
- Drums can be set to the RC-10R pedal in This song, with a fallback to generated or original drums. Press Play and the pedal plays only when the song has RC-10R cues and Send cues is on with an output connected. Otherwise the fallback plays and a toast says why.
- A drums chip on the transport and in stage mode shows what is playing.
- The MIDI view has one RC-10R drums card with a ready checklist.
- A pre-show warning when an RC-10R song will fall back to other drums.
- A per-screen crash guard: a problem in one screen or view shows Reload screen instead of a blank window.

### Changed
- The global "Use pedal drums in every song" switch is replaced by the per-song choice. Songs with RC-10R cues were moved to pedal drums automatically, keeping their previous drums as the fallback.

### Fixed
- Opening This song could blank the window.
- Songs played with no drums when the pedal switch was on but the RC-10R was unreachable. They now play the fallback drums.

## [0.9.50] — 2026-11-19

### Added
- GP-150/GP-180: upload an A2 Lite `.nam` model into native NAM slots 1–20 from Tones. The app converts the file, asks before replacing the slot, and reads the list back to verify the new name. Other NAM types are refused before anything is sent. Not yet tried on a real pedal.
- The Band dialog says "Original tracks still fade here" when a hard ending is chosen but the original tracks keep fading.

### Fixed
- Cancelling a section jump after a vamp's exit bar has started no longer cuts the exit short.
- If the window fails to reload after a crash, or takes longer than 10 seconds, the app offers Reload or Quit instead of leaving a blank window.
- On songs with several stems, key and chord detection share one copy of each stem.

### Changed
- The packaged app no longer carries unused copies of the transcription runtime (about 100 MB smaller).
- The performance user guide is shorter and Bluetooth setup now lives in it.

## [0.9.49] — 2026-11-18

### Fixed
- MIDI scheduler clocks use measured monotonic alignment, so delivery of the start request cannot introduce a permanent timing offset. Repeat and jump destination state is queued ahead with its exact audio-boundary timestamp.
- Library FLAC loading fills playback storage directly in bounded, recycled chunks, removing a full intermediate decoded track and its playback copy. Metadata reads avoid materializing sample arrays. Playlist handovers release outgoing session ownership before the following preload, and ended buffer sources release native references after their audio tail. Simultaneous key and chord estimates share one worker copy of the harmony audio. Independent track controls, sample readers and immediate preloading remain available.

## [0.9.48] — 2026-11-16

### Fixed
- GP-150/GP-180 native NAM management uses the 20 selectable slots. Additional empty records in the pedal's name reply are not exposed as usable slots, and renames outside 1–20 are refused before sending. SnapTone and User IR capacity are unchanged.

## [0.9.47] — 2026-11-16

### Added
- GP-150/GP-180: Tones lists the pedal's 100 NAM slots and can rename them with readback verification. NAM slots are separate from SnapTones; file upload is not available.
- The NAM panel shows the active preset's SnapTone/NAM mode and can switch it live. Save the preset to keep the change. Mode changes appear in the unsaved-changes review; NAM management is disabled during a performance.


## [0.9.46] — 2026-11-16

### Fixed
- Long sets release unused preloaded players when a song starts after a gap, fixing audio retained across playlist entries. Gapless transitions keep the player they take over.
- Playback, library preloading and speed renders can share sample storage with the song instead of retaining a separate decoded copy. Saved-track identity, sample access for analysis/editing and per-track mixing are preserved.
- Library loading decodes at most two tracks concurrently per song, reducing temporary decoder heaps while preserving track order and allowing the remaining tracks to load if one fails. Preloading still starts immediately for manual crossfades.

## [0.9.45] — 2026-11-15

### Fixed
- Opening a song or the Band panel preserves its saved drummer grid and generated parts, including deliberately stale parts. BPM edits commit on Enter or leaving the field. Musical edits still update generated parts in the background while stopped.
- Play uses existing band audio without waiting for regeneration or a library save. A failed background render warns without blocking playback; an unfinished render cannot replace parts during playback.
- Before song preparation defaults off when no choice is saved. Explicit settings are preserved. Disabled custom commands are skipped with a warning, and songs without setup commands can chain or crossfade even when preparation is enabled. RC-10R memory settling and native-transfer guards remain in place.
- Drum and bass velocity layers use linear blends to avoid boosting correlated recordings. Kits share decoded source samples, including concurrent loads; failed loads can retry. Older saved band settings without Room stay dry. Existing rendered audio changes only when regenerated.
- A timed-out GP-150/GP-180 stored preset read retries once and validates the returned preset slot before returning data or writing. Wrong-slot replies are rejected; hardware compatibility still needs verification.

## [0.9.44] — 2026-11-15

### Added
- **Send generated drum rhythms directly to the RC-10R (macOS beta).** The rhythm export dialog detects the connected USB MIDI pair and enables native sending. Choose User rhythm 1–50, acknowledge an occupied slot, and review a complete verified pedal backup before writing. Other rhythm records keep their bytes. Optional kit and tempo settings target a separate phrase memory, 1–99.
- Native sending checks file readback, ejects storage before leaving editor mode, blocks performance MIDI during the connection, and offers recovery for interrupted transfers. Pedal playback and listening checks remain pending. Windows and browser builds keep file export.
- Stop the pedal’s rhythm/looper and save any unsaved phrase before connecting. Bounded state queries verify editor and mount transitions, control messages enter the session log, and quitting waits for native disconnect.

## [0.9.43] — 2026-11-14

### Fixed
- Play can finish refreshing generated drums and bass before starting. The set updater's playback guard no longer mistakes the song's own stopped preparation for active playback; bulk updates still refuse while a performance is busy.

## [0.9.42] — 2026-11-14

### Added
- Bring this set up to date: one step updates a playlist's generated band to the newest patterns, can switch clean bass to Warm and name GP-150/GP-180 preset cues, then runs the playlist check.

## [0.9.41] — 2026-11-14

### Added
- If the app's window crashes mid-set it reloads and offers to resume where the music stopped. The set comes back paused on the same song, with a Resume button, and nothing plays or sends MIDI until you press it. If the window crashes three times in a minute, or stops answering for five seconds, the app asks what to do instead of reloading on its own.

## [0.9.40] — 2026-11-13

### Added
- MIDI health shows how much memory the app and the open song use.

## [0.9.39] — 2026-11-13

### Added
- MIDI health checks a connected GP-150/GP-180's own MIDI settings and can correct them. Under "Pedal settings" it lists where the pedal disagrees with how the app drives it (MIDI in source, the USB or Bluetooth input channel, tempo clock source, the FS jack) with a button for each fix, and the playlist check reports the same once. The fix buttons wait while a song plays. The clock source fix is not confirmed on the pedal yet.

## [0.9.38] — 2026-11-13

### Added
- Tone Studio asks before closing or restarting for an update while a song is playing.

## [0.9.37] — 2026-11-13

### Changed
- The editor no longer re-reads the pedal while a song is playing; it catches up when playback stops. A patch change or save made on the pedal during a song is picked up once, shortly after the song stops, and the Rig screen says so until then.

## [0.9.36] — 2026-11-13

### Added
- **The generated drummer can count the song in.** A "Drummer counts in" menu in the Band dialog (Off, 1 bar, 2 bars, on sticks or the hat) renders a count through the generated drums, so the audience hears it where the metronome's count-in only reaches the click output. It plays ahead of the song when the song has no free bar before its first beat, only when a song starts from stopped or after the pause between songs, and not into a crossfade. If the metronome's count-in is on too, both play. The count is kept with the song as one extra track beside the generated drums, which the mixer does not show. Check by ear: the stick click is the cross-stick sample moved up and cut short.
- **A looped section plays without a fill until you release it, then leads into the next section.** A section set to Loop until released or Repeat once is a vamp when the song's drums are generated by the newest rules: its last bar has no fill or lead-in and its first has no crash, so it repeats cleanly, and the ring of its last bar carries into its start. Generate also renders an exit bar for each vamp, the last bar with the fill and bass lead-in, and the last pass plays it in place of the plain bar. A release inside the last bar lets the section go round once more first. The exit is not used when the song plays at another speed or pitch. A song made before this, or generated on the earlier rules, loops as it did.

## [0.9.35] — 2026-11-13

### Changed
- **Generated drums play in four-bar phrases with turnarounds, lead into every section with a fill sized to the change, and can build or drop in a section.** A section plays one groove for its whole length, the last bar of each phrase turns around, and the last bar of every second phrase has a small fill. The fill at a section's end is Auto, None, Short, Half bar or Whole bar (a menu in the Band dialog's Parts tab), and Auto sizes it to how big the change into the next section is. A section's Shape (in its More popover) can be Steady, Build, Drop or Half-time. A crash replaces the hat or ride on the same beat, and the drums play only what the bar's tempo allows: the busy hits drop above 150 BPM and a slow song fills in. A song made before this keeps its drums until you choose Update… in the Band dialog and generate again.
- A song map's Sections table reads and writes an optional Fill column (auto, none, short, half, whole) and Shape column (steady, build, drop, half).

## [0.9.34] — 2026-11-13

### Added
- **A song map can put marks on bars.** A `## Marks` table (Bar such as `Chorus 2:8`, or a Time, then Mark and Beats) turns an analysis like "the band stops before the last chorus" into a stop on that bar. The song brief explains the table and the draft map carries the song's own marks.
- **Try another for one section, or keep a section while the rest changes.** In the Band dialog's Notes tab, "Try another for this section" draws a new groove, fills and bass for that section only. "Keep this section" stops a later "Try another" for the whole song from changing it. Turning it on draws the section once more from its own seed.
- **See the generated drums and bass bar by bar, and mark a bar for a fill, a stop, a crash or a rest.** The Band dialog's Notes tab draws one section at a time (drum hits on their lanes, bass notes at pitch height, chords above). Click a bar to put a fill, a stop, a crash or a rest on it, or a stab. The parts update by themselves when playback is stopped, and your marks are listed under the view. The notes are kept with the song, so a song made before this shows them after its next Generate.

## [0.9.33] — 2026-11-13

### Added
- **A built-in room for the generated drums.** A Room slider under Drums (25% to start) mixes a short room under the drums, with no download. It is skipped when the drum tone chain has its own space block.
- **A heavier drum kit for rock and metal.** "Standard, heavier" is the standard kit with a thump and click on the kick, a brighter snare, lower toms and more room. A Kit menu under Drums picks it; Automatic uses it for metal, rock and half-time, and a song saved with the standard kit keeps it.
- **An extended low bass range for songs in D and lower.** Bass range gains "Extended low (5-string, drop tunings)", from B0, which puts a root of C sharp, D or E flat below the low E. A new song in C, C sharp, D or E flat plans with it while the range is still Normal, and the Band dialog says so. Check by ear: the lowest bass sample is F1, so the notes below it are pitched down from it.
- GP-150/GP-180 cues show the pedal's preset names, and MIDI health warns when a recalled preset has changed.
- **Choose how a song ends: a hit, a fill and hold, three hits or a slow-down.** The generated drums and bass end at the end of the last section with drums (or at the last full bar before the song's trim end) instead of wherever the beat tracker stopped. A hold, three hits or a slow-down can play past the end of the song, and the player now plays to the longest track.
- **A warm built-in bass tone.** A fixed chain in code (a 35 Hz high-pass, a gentle compressor and saturation, a dip at 400 Hz and a 4.5 kHz low-pass) that needs no download. A new song starts on it; Clean stays for songs that already have settings. The ending can be chosen under Feel, and the song's Trim end now sets where it lands. The playlist check also lists every song whose bass or drum tone files are missing on this computer, with a Download button for TONE3000 files.

### Changed
- The Performance tab has a transport bar that stays in view in every view. The playlist row, metronome and tempo controls stay in Play; the analysis line moves into an Analysis card in This song.
- The Play view opens with a full-width song timeline: the waveform, the sections in proportion to their length and coloured by kind, the playhead, the trimmed ends and the MIDI cues. Click to seek, drag to scrub, arrow keys to move.
- Times and tempos are shown rounded: trim and fade fields show at most two decimals with a dot on every computer (and take a comma when typed), the song time reads `0:00 / 5:30`, and a tempo reads `149.9 BPM` or `150 BPM`.
- Song screen controls show only what applies: no playlist row for a single song; the mixer labels its Level and Pan sliders and marks generated parts; section keys and the section count use the song's own sections; Stems waveforms are scaled to each track and list the generated drums and bass.
- Songs & playlists opens on the song list. Each song is one line with icon buttons (Load stays labelled), the backup actions and Analyse all songs are in a Library… menu, and Save the current song is a bar that shows only while the open song is not saved.
- **Stage mode puts the chart first and shows the section, the bars left in it, what comes next and the pedal preset.** A status strip, the song timeline (its blocks jump to a section) and a row of large actions replace the section buttons and status lines. Stop and Panic need a hold of 0.6 s or a second press, and between songs of a set a card shows the next song. Follow playback, Show MIDI commands and Edge flash are in the "⋯" menu.
- **Generated drums use several recordings of each hit and more loudness levels, so repeated hits no longer sound identical.**
- The Band dialog is organised in tabs (Parts, Feel, Sound, Notes, Timing) and shows all sections at once.
- **The generated bass keeps its fills in the song's key.** A run or approach note into a chord now walks the song's scale (from the key override, or a strong key estimate, and section keys) instead of the chord's own, so a fill into F in C major no longer plays a B flat. A song saved before this keeps the earlier bass until it is updated.
- **Songs made before the new bass can move to it.** A song saved with the earlier band patterns shows "This song uses the earlier band patterns." at the top of the Band dialog, with an Update… button that switches it to the newest patterns and generates again. The bass also reads the key saved on the song's library entry when the song has no key override and the analysis found none.
- **The generated bass plays a repeating figure in grooves and melodic parts.** A groove or melodic section plays a one- or two-bar figure (a rhythm with a root, fifth, octave, third or seventh on each note) written for its style and energy, chosen once for the section's name, so a chorus has a shape of its own and its fourth bar still varies. The kick lock keeps every figure note and moves one onto a nearby kick. Follow my playing picks the figure that fits the accents. Short figure notes (funk, reggae) last a third of their step. A song saved before this keeps the earlier bass until it is updated.
- **The generated bass stays in one register through a section.** Each section has a home octave, set by its most common root, and every root is the nearest instance to it, so a section no longer drops a root a ninth lower four bars later. A section's octave shift is part of that home octave, and a note that would leave the range moves an octave back on its own. A song saved before this keeps the earlier bass until it is updated.

### Fixed
- **In stage mode the chart now follows the song from the start**, instead of waiting for something to change on screen.
- **A missing bass or drum tone no longer replaces a song's generated part with a clean one unless you ask.** An automatic update stops with "Not updated: the bass tone's amp capture is missing", Generate asks "Generate with a clean bass?" first, and a part rendered clean because of a missing tone says so beside What plays.
- **GP-150/GP-180: a backup, rename or export no longer picks up the wrong preset when the pedal changes preset during the read.**
- **Generated bass slides and muted notes are heard again when humanise is on.**
- **A 3/4 song no longer plays a 4/4 groove squeezed into three beats.** There is a 3/4 style, a song with three beats to the bar uses it unless a section has a style of its own, and the style menus list the styles that fit the song first.
- **Generated parts change with the section even when the section marker is slightly off the bar line.** A section that starts a little after a bar line now gets that bar's fill, crash and first bass note.

## [0.9.32] — 2026-11-12

### Fixed
- **Simultaneous generated drum hits stay together.** Hats and crashes, or snares and toms, on the same beat share the original drummer’s hit instead of being pulled apart by timing alignment.
- **Clear automatic start trimming.** Song shape controls show when detected start silence is skipped and provide a saved **Play from the very start** checkbox for keeping silence or quiet intros. The detected-silence offer only trims the end and preserves the start choice. Updated silence-analysis documentation to match playback.

## [0.9.31] — 2026-11-11

### Improved
- **Prioritized preflight reports.** Playlist errors appear first across the set, followed by performance warnings. Optional section navigation and ordinary trim advice are collapsed and counted separately; configured arrangement actions, overlaps and sections beyond the original audio remain performance warnings. Song MIDI health uses the same separation.

### Fixed
- **Preparation-aware trim checks.** Account for bank/preset messages actually restored before playback and for pre-roll. Keep warnings for unsent notes/controls and later preset changes. Reporting allows 10 ms for boundary rounding without changing playback or cue times. Arrangement advice has its own limit so missing note-offs remain visible ([Before song](docs/PERFORMANCE.md#before-song-preparation)).

## [0.9.30] — 2026-11-11

### Added
- **Whole-playlist preparation overview.** Check playlist shows each saved song’s Before song sequence and configured waiting time, plus a total for the set. It follows saved trims, pre-roll, macros, effective tempo and automatic RC-10R memory choices. Changes to songs, defaults and MIDI setup refresh the checked report without loading audio or sending MIDI.
- **Preparation checks.** Flag disabled preparation, multiple preset recalls on one channel and custom actions that can run before music. Preparation-only songs receive output and saved-channel checks. Song previews show the same advisory warnings; intentional commands stay unchanged ([Before song](docs/PERFORMANCE.md#before-song-preparation)).

### Fixed
- A playlist song with no audio tracks reports an error without aborting checks for the rest of the playlist.

## [0.9.29] — 2026-11-11

### Added
- **Wait after each preparation command.** Set an individual loading wait for a Before song command line or macro. Bank-select/preset messages and macros stay together, with the global command gap between complete groups. Wait edits clear Ready while preserving once-command history.
- **Preparation sequence preview.** See automatic memory and preset selection, custom commands, waits, automatic tempo and Ready in actual send order, plus configured preparation time and skipped repeat-rule commands. Preview sends nothing and highlights the current step during preparation ([Before song](docs/PERFORMANCE.md#before-song-preparation)).

## [0.9.28] - 2026-11-11

Choose when your Before song commands repeat, so resuming a song can leave one-shot pedal actions alone.

- **Repeat rules in the cue builder.** For new or existing Before song commands choose Every start, Only from beginning or Once per song load. Named pedal commands, raw MIDI and macros are supported. Bank/preset messages on one command line share the rule, and existing commands keep Every start.
- **Resumes and trimmed starts.** Every start runs on each new preparation. Only from beginning runs from the playable start, including a trimmed start, and skips later resumes. Play reuses a valid Ready setup without repeating it; Prepare again respects the selected rules. Automatic RC-10R memory and song tempo retain their existing behaviour.
- **Once actions stay used after an interruption.** A once line is marked used when sending begins. Cancellation, send failure, reconnection, view changes and generated-audio rebuilds do not silently re-enable it. The app preserves the history when an unsaved song is first saved into the library. Actual MIDI edits or a fresh song load can create a new action.
- **Explicit reset and preserved chart editing.** Reset once commands clears the current load's history and Ready without sending MIDI; the next preparation can run the commands again. Chart tokens, macro order, reader hiding and row editing preserve the rules and command groups. Partial or failed sends cannot confirm what the pedal received, so reset deliberately when retrying a one-shot action.

Software validation: 4,434 app tests passed, 5 skipped, 159 protocol tests passed, type checks and app build passed. Tests cover resume and trimmed-start filtering, Ready reuse, partial cancellation, ambiguous send failures, explicit reset, bank/macro grouping, duplicate actions and chart/UI editing.

## [0.9.27] - 2026-11-11

Prepare pedals ahead of playback and use macOS system MIDI for Bluetooth connections.

- **Separate Prepare and Play.** Prepare pedals sends the song's setup and tempo, waits for loading and stops at Ready without count-in, audio or Play triggers. Play reuses that preparation without repeating setup commands. Ordinary Play still prepares automatically. Prepare again deliberately reruns setup; normal transport, stage view and remote bindings include the control.
- **Ready follows the current song and connection.** Tempo, cues, preparation options, speed, trims, position, output and arming changes invalidate Ready. Stop, Panic and manual MIDI commands clear it too. Play prepares the changed setup automatically. Ready confirms commands were sent and the wait ended, not that a pedal acknowledged its settings.
- **Mac Bluetooth setup stays outside the app.** Open macOS MIDI setup launches Audio MIDI Setup, keeping discovery out of Tone Studio's main process. Choose Window → Show MIDI Studio, then MIDI Studio → Open Bluetooth Configuration. Connect the pedal there and select its system MIDI output in Tone Studio. Replace a remembered Web Bluetooth output once; song cues and pedal channel settings stay unchanged.
- **Recoverable opening.** A pending system-app launch can be cancelled or retried after a timeout. Late launch results do not replace newer requests. Existing system MIDI connections stay intact, and reconnection does not resume playback. Windows and browser Bluetooth continue using their existing connection flow.

Software validation: 4,422 app tests passed, 5 skipped, 159 protocol tests passed, type checks and app build passed. The macOS system Bluetooth window was checked and listed GP-180 BLE offline. Prepare → Ready → Play, trim/disconnect invalidation and launch recovery were tested in software. No new live-pedal timing or full-playlist test is claimed.

## [0.9.26] - 2026-11-11

Prepare pedals before the song starts, with your own MIDI commands and time for presets to load.

- **Custom Before song commands.** In Performance → MIDI → Song MIDI cues, choose When → Before song. Add named pedal commands, raw MIDI or macros, move existing editable cues into preparation, and reorder command lines with ↑/↓. Bank/preset groups and macro message order stay together.
- **Loading time before audio.** Play prepares RC-10R memory and opening presets, sends your commands in order, waits for loading, sends automatic song BPM, and then starts the count-in and music. The loading wait defaults to one second; set it and an optional message gap per song, or save defaults. Opening presets are not repeated at 0:00; notes, drum/looper starts and later timed cues keep their musical times.
- **Progress and cancellation.** Ordinary transport and stage view show preparation progress with Cancel start. Cancellation clears the remaining sequence and prevents audio from starting. Changes to the song setup or output during preparation cancel the start. Commands already received by a pedal cannot be undone.
- **Playlist preparation.** Each song prepares after the outgoing song ends, avoiding preset changes during the previous song. Disable preparation to use crossfades. Whole-song loops do not repeat your preparation sequence. Preflight warns when custom GP tempo commands would be followed by automatic song BPM.

Software validation: 4,406 app tests passed, 5 skipped, 159 protocol tests passed, type checks and app build passed. Custom command entry was checked in the app preview; the new phase still needs live-pedal rehearsal. Previous v0.9.25 hardware testing confirmed Insomnia stayed aligned through its last chorus, its ending stopped naturally, and Silence started correctly in memory 02. The remaining songs and optional looper were not tested.

## [0.9.25] - 2026-11-11

RC-10R songs prepare their memory and tempo together, and rehearsal controls make the pedal's state clearer.

- **Memory and tempo preparation.** Editing a managed phrase memory updates its selection while stopped and armed. Play selects it again and allows a short settling interval. Compound-meter cue plans, native export and previews use the same quarter-note tempo conversion; 90 dotted-quarter BPM in 6/8 sends a 135 BPM clock target. GP tempo limits apply at the playback speed.
- **Safer interruption and cleanup.** Managed rhythm playback requires a restart after a mid-song pause, seek or reconnect. Play from beginning restores the start; unsupported live jumps, section loops, speed changes and pedal-memory crossfades are guarded. Queue clearing preserves an active controller release even when another press is already scheduled.
- **Visible tempo and drum playback.** Performance → MIDI shows the song pulse tempo, clock target and last queued tempo command. Use pedal drums in every song mutes the app's original/generated drum tracks across the set without changing saved mixes, including the next prepared song.
- **Export and transfer status.** Rhythm exports record their musical input revision. Changes distinguish Needs export from Needs transfer confirmation. After the converter transfer, explicitly confirm the phrase memory and User rhythm slot. An exported file alone never confirms the pedal's contents; older exports begin unverified.
- **Hardware test controls.** While playback is stopped and MIDI armed, test memory recall, Start, Fill, pattern change, Ending/Stop and 100/180 BPM. Restore sends the song target tempo and Stop; leaving the test or starting playback cleans up on the same connection. Tests do not edit song BPM or saved cues.

Software validation: 4,391 app tests passed, 5 skipped, 159 protocol tests passed, type checks and app build passed. Previous pedal tests confirmed automatic Start, the first Pattern 2 change, ending/Stop and an audible 100→180 BPM change through GP-180 Bluetooth MIDI. The new preparation path and full six-song timing still need hardware checks. A steady pedal clock can drift against a variable-tempo recording.

## [0.9.24] - 2026-11-10

RC-10R rhythm controls now give the pedal time to recognize each press.

- **A real trigger hold.** Configured RC-10R momentary controls and automatic rhythm cues schedule their release at least 100 ms after the press. This replaces the zero-duration pair that failed the live rhythm-start test. Start, pattern, fill and stop presses keep their normal timing.
- **Stop and cleanup stay ordered.** Pending releases are restored when playback clears the MIDI queue, and rapid repetitions keep their press/release order. The controller state follows the output across playlist sessions. Other pedals and continuous controller values are unchanged.
- **Clearer preflight.** Recognized RC-10R press/release pairs no longer appear as conflicting values. Genuine duplicates and unrecognized pairs still warn.

Existing automatic cue plans use the corrected output timing without rebuilding them. Automatic Start, the first Pattern 2 change and ending/Stop on pause were confirmed on the pedal through GP-180 Bluetooth MIDI. A later 100→180 BPM test confirmed audible tempo control; exact incoming BPM and full-song drift were not measured.

## [0.9.23] - 2026-11-10

Song edits now keep generated parts and automatic RC-10R drum cues current.

- **Automatic pedal cues.** In **Performance → MIDI → Automatic RC-10R drums**, preview and save memory recall, rhythm start, pattern changes, fills and ending for one song or a playlist. The first six playlist songs can recall phrase memories 1–6. Review each section's Pattern 1/2 choice and match the pedal's channel and CC assignments.
- **Edits update what depends on them.** Later BPM, trim, section and export changes recalculate the playable pedal cues. Musical changes refresh existing generated drums and bass while stopped, even with the Band panel closed. Trims use the full-length audio through the new range without an unnecessary render.
- **Playback waits for fresh parts.** Play waits for regeneration and saving. Playlist preparation discards changed songs, and a song needing new parts waits between songs instead of starting old audio. Failed saves keep the update pending.
- **Preserved song data.** Cue setup keeps other lyrics and MIDI commands, supports Undo and retries failed saves. Imported rendered parts are preserved. Export choices remember their source tempo and follow later grid-tempo changes.

Start songs from the beginning after a pause or seek. Match the RC-10R's tempo or incoming clock, intro, initial pattern and ending mode to the preview. Updated rhythm notes or native part assignments still need a fresh transfer through Rhythm Converter. Pedal transition timing remains to be checked on hardware.

## [0.9.22] - 2026-11-10

Export generated drums for the BOSS RC-10R with the parts already assigned.

- **Native rhythm export.** In the Band panel, generate drums and choose **Export for BOSS RC-10R…**. Select passages for Intro, Pattern 1, Fill 1, Pattern 2, Fill 2 and Ending, then save a native `.RC0` rhythm with its ranges, tempo, meter and Studio kit. Use **File → Import…** in RC-10R Rhythm Converter to load it without entering bar ranges manually.
- **Preview and reuse your choices.** Listen to each passage at the export tempo. Export choices stay with the song, and changes to the source, settings or beat grid require fresh generation. Whole bars and trailing silence are preserved.
- **MIDI and an import guide are included.** The export also provides a drum-only, single-track MIDI file and the six-part bar table. Explicit 6/8 timing is supported. Native rhythm names use eight characters, BPM is rounded to an integer, and fills are one bar.

Native Import replaces the converter's working rhythm list, so export a backup there first if you want to keep existing rhythms. Six-song native import and all part assignments were verified in the macOS converter; transfer and playback on the pedal remain to be checked.

## [0.9.21] - 2026-11-09

Generated drums and bass now play in time with the song.

- **Generated drums follow the drummer.** When a song has a drums stem, each generated kick, snare and hat moves onto the original drummer's hit, so the guitar and vocals no longer sound like they stutter against the beat. Turn it off with "Play with the drummer's timing" in the Band panel.
- **Hits land on the beat.** Each drum and bass sample now starts on its attack, and a tone chain's delay (an amp capture, a wet room) is taken out, so the generated parts no longer drag a few milliseconds behind.
- **Generate the band again** for songs you already made, so their drums and bass get the new timing.

## [0.9.20] - 2026-11-09

A fix for stuttery playback.

- **Doubled drums and bass no longer play.** A song set to play its generated drums or bass could also play the original part underneath, slightly out of time, which sounded like stutters. The original now stays off whenever its generated part plays, including for the next song in a playlist from its very first beat. Songs saved in that state are corrected when they play.

## [0.9.19] - 2026-11-08

Solo scales, and the band now plays through an outro after the drums stop.

- **Solo scales.** On the This song tab (and from a button in Lyrics & chords) the song's scale is drawn on the neck, for the key as you play it, capo and pitch shift included. It opens on the minor pentatonic (the relative minor in a major key), offers seven more scales and any root, lights up one box position at a time, and shows fret numbers or note names. Your choice is saved with the song.
- **Bass in an outro after the drums stop.** A section that starts after the last detected beat now gets its generated parts too, so an outro with no drums still has its bass. Generate the band again for songs like that.
- **Bass notes you set by hand always play.** A lead-in into the next section no longer plays over them, and a note a few milliseconds off its beat (as song maps write them) lands on that beat.
- **Songs skip the silence at their start.** A song with no trim start of its own starts on its first sound. Set Trim start to 0 to play from the very start.

## [0.9.18] - 2026-11-07

A fix for MIDI cues, and What's new shows this fork's features.

- **Remove a pedal command added twice.** A pedal command sent as several messages, such as Recall memory on the GP-180 (a bank select, then a program change), now has an X in Song MIDI cues, so a copy added by mistake can be removed. Undo puts it back. It is still edited in the chart text.
- **What's new covers the song features.** The dialog that opens after an upgrade shows the song library and live sets, the stems mixer, the Band panel, MIDI cues and stage mode.

## [0.9.17] - 2026-11-07

A fix for splitting part of a song.

- **A part split no longer cuts a song short.** Splitting only part of a song for Tone Match used to leave Performance and playlists playing just that part. Now the whole song plays, without the part's stems, and Performance says why. Those stems are never saved into the song.

## [0.9.16] - 2026-11-07

Everything from the original app's 0.9.0, next to this fork's own features.

- **A tuner, a metronome, and Randomize and Morph on the Rig.** The tuning fork button opens a chromatic tuner, the clock button next to Tap clicks at the preset's tempo, and the shuffle button nudges every knob or morphs toward another preset.
- **Preset setlists.** The new Setlist screen holds ordered lists of pedal presets for a gig, with its own stage mode. Song playlists and the Performance stage view work as before.
- **Tags, star ratings and search by model** in the Library.
- **Tune a song down or up** in the Stems tab with the Key control, for previewing and exporting tuned stems. Speed and pitch in Performance are unchanged.
- **Split just part of a song.** Drag over the waveform in the Stems tab to split only that part.
- **Tune a Tone Match proposal on the pedal** with the new Tune it on the pedal card.
- **New fonts:** Roboto for headings and Open Sans for the rest.

## [0.9.15] - 2026-11-07

Easier to trust at rehearsal: saving you can see, cues that stay on, and a better count-in.

- **Saving you can see.** A song in the library now saves new audio by itself: generated drums and bass, imported tracks, rendered parts and splits. It never saves while music plays. The Song header shows **Saved**, **Saving…**, **Not saved** or **Couldn't save**, and opening another song or closing the window asks first when audio would be lost.
- **Band dialog.** Generate, Preview and the other buttons sit in a bar at the bottom with progress and notices right next to them. When it's done you get **Close** and **Play from**. Preview plays a whole section, or 4 or 8 bars of it.
- **Metronome and count-in sounds.** Sticks, hi-hat, pedal hat, ride, snare, rock, toms, crash on one, cowbell, woodblock and more, with **Listen** to hear a bar first. Load your own hits as **My samples**, or **Send the click as MIDI** to a drum plugin.
- **Drum tone.** The generated drums can go through TONE3000 captures and a room IR, like the bass, with Clean, Glued kit, Room kit and Recorded kit presets.
- **MIDI cues.** Each cue in the MIDI tab has Edit and an X to remove it. Cues can fire on sections: **On section → Every Chorus** sends at every chorus, and follows the sections when they move.
- **Send cues stays on** across song loads, tab switches and restarts, and switches back on when the pedal reconnects.
- **Practice mute.** Mute guitar (or vocals, bass, drums, piano) in every song of a playlist at once. It can be bound to a key or footswitch.

## [0.9.14] - 2026-11-04

Song maps: a careful analysis of a song, from outside the app.

- **Export a song brief.** In **This song → Song map**, **Export song brief…** (or **Copy brief**) writes everything the app found in the song: its bars, sections, chords, the bass notes it heard, the lyrics, and a draft song map. Give it to an assistant along with the song.
- **Import a song map.** A song map is a Markdown file with the song's sections, the drums and bass for each section, bass note fixes, a timed chart with chords and lyrics, and notes. **Import song map…** or **Paste…** shows what each part will change. Tick the parts you want and press **Apply**. **Undo** puts the song back as it was.
- **Only what differs changes.** Sections that match keep their loops and colours, an unchanged tempo stays as it was, and a map that matches the song changes nothing ([Song maps](docs/SONG-MAP.md)).

## [0.9.13] - 2026-11-04

An easier Performance tab.

- **The Performance tab in views.** The play controls, tempo and metronome stay at the top. Under them, pick **Play** (sections, mixer and the lyrics and chords reader), **This song**, **Lyrics & chords**, **MIDI** or **Setup**. Setup holds what applies to every song. The view you used last opens next time ([Performance](docs/PERFORMANCE.md#overview)).
- **Shorter cards.** Long explanations sit behind **How this works**. The cards in Setup and MIDI fold away and still show their state when closed, such as "Audience display is off" or "Output disconnected".
- **Dialogs fit the window.** A tall dialog, such as **Analyse all songs**, now scrolls inside the window, and its buttons stay at the bottom where you can reach them.

## [0.9.12] - 2026-11-04

Bass notes in time, song sections, and a full bass tone chain.

- **Bass and drums stay on the bar when the song shifts.** When a song has a short bar and the chords then change on another beat, the bar lines move with it, so the bass no longer plays a beat late. Run **Analyse again** on a song to get the new bar lines.
- **Sections found from the whole song.** Analysis finds the intro, verses, choruses, bridge and outro, including an outro after the drums stop, a bridge where the bass drops out, and a loud chorus heard only once. Each section tells the band what to play: no drums or no bass where the song has none, louder in choruses, softer in quiet parts. Your own section settings still win.
- **Fix a wrong bass note.** Set the bass note for one beat, for a whole section, or for every repeat of it.
- **A bass tone chain.** Build a chain of up to 6 blocks: pedal, preamp and amp captures, a cab IR, and a room or hall IR for reverb, each with its own levels, mix and on/off. Pick each block from TONE3000 or a file. Presets give a DI and amp, a driven bass, and a studio bass with a little room. The chain matches the clean bass's loudness, including when blended with the dry bass.

## [0.9.11] - 2026-11-01

A bass that plays the song.

- **Generated parts sit at the song's level.** The drums and bass are matched to the song instead of playing at full volume: to the original bass or drums when the split found them, otherwise a little under the song. After **Generate**, the Band panel says how far under the song each part sits.
- **A bass part for each section.** In the sections table, each section has a **Bass part**: Ring out, Root pulse, Groove, Melodic, Walking, Pedal or Rest. **Auto** picks one from the section's name: verses ring out, pre-choruses pulse and build, choruses groove, bridges move or lift an octave, and outros end on a held note.
- **Busy and Loud per section.** **Busy** sets how many notes the bass plays and **Loud** how hard, so a verse can be sparse and soft and a chorus busy and strong. The drums soften or harden with Loud too. **Feel** sets how long the bass notes ring, from tight to ringing.
- **Phrasing like a bass player.** The bass plays in 4-bar phrases with small fills at phrase ends and a run into each new section, and a second verse varies a little from the first. **More** on each section sets the octave, the fills, a long first note in a chorus, and slides, muted notes and pickups.

## [0.9.10] - 2026-10-31

Mac downloads open again.

- **Fixed: the Mac app was "damaged".** The Mac downloads of 0.9.7 to 0.9.9 had a broken signature, so macOS on Apple silicon refused to open them. Builds now carry a valid signature that is checked before release. The first time you open a downloaded copy, macOS still asks you to allow it: open **System Settings › Privacy & Security** and choose **Open Anyway**.

## [0.9.9] - 2026-10-30

Your own sounds for the generated drums and bass.

- **A real bass tone.** In the Band panel, **Bass tone** plays the generated bass through a bass amp or DI capture and a cab IR. Pick them from TONE3000 or from your own `.nam` and `.wav` files, and set the drive, the level and how much of the clean bass to blend in. The tone is rendered when you press Generate, so playback is unchanged.
- **Your own rendered parts.** Export the parts as MIDI, render them with your own instruments, then choose **Use my rendered drums…** or **Use my rendered bass…**. If the file starts late, the app offers to line it up with the first note and says by how much. The part switches with **What plays** like a generated one, and **Back to generated** brings the generated part back.
- **Easier to find.** **Generate drums & bass…** is now a clear button above the mixer, with what was found and what plays, and it's in the command palette (⌘K).

## [0.9.8] - 2026-10-30

Analysis and lyrics work in the installed app.

- **Chords, key and sections are found again.** In every installed build since the song analysis arrived, three of its background workers were blocked, so each song said "Could not work out: chords, key, sections". Run **Analyse again**, or analyse your songs from the Library, to fill them in.
- **Lyrics catch the opening verse.** The vocals check measured against the loudest moment of the song, so a quiet first verse was skipped. Lines now end at phrase boundaries, never share a time, and music markers (♪) are left out. Pasted lyrics are timed from the words that match best.
- **Lyrics on Macs whose graphics acceleration hears nothing.** The app tries again on the processor, remembers that for this computer and version, and goes straight to the processor next time.
- **Band panel and mixer.** The panel fits the window on long songs and keeps the chord names after Generate. Generated parts no longer reset a song's analysis. **What plays** shows the part that really plays, and the mixer marks the tracks it switches off.
- **Song screen.** The header shows the song's title and artist, and the key and queue readouts are clearer.

## [0.9.7] - 2026-10-29

Better chords and key.

- **Chords follow the beat and stop flickering.** Chords now change only on beats, and the whole song's chord sequence is chosen at once, so one stray moment no longer flips a chord. The song's tuning is detected first, so a band tuned slightly off concert pitch still gets the right names.
- **More chord types.** Power chords (A5) are recognised instead of being forced into major or minor, along with 7, maj7, m7, sus2, sus4, dim, aug and slash chords (C/G) read from the bass stem. Harmony is read from the guitar, piano and other stems together.
- **A better key.** The key uses the detected chords, the first and last chords, the ends of sections and the bass, not just a pitch profile, so a song in E minor is no longer mistaken for G major as often. Clear Mixolydian or Dorian songs say so ("G major (Mixolydian)"), and a section in another key, such as a last chorus up a tone, is listed under the song's key.
- **Saved songs pick it up.** Each saved song gets the new chords and key the next time it is opened or analysed from the Library. Chords and keys you entered yourself are never changed.

## [0.9.6] - 2026-10-29

Every new song is analysed in one run, lyrics included.

- **Choose it before you split.** The Stems tab has an **After the split** block under the split's model and quality: tempo and beat, key, chords, sections, loudness and silence, the drums and bass check, and **lyrics** with their model, quality and language. All are on by default and remembered.
- **It starts by itself** the moment a split's stems land, or when you import audio or stems, without opening the Performance tab. It keeps going on other screens, pauses while music plays or a split runs, and saves to the right song even if you save it mid-run.
- **Lyrics come with it.** New songs get lyrics in the same run, with the model you chose. Lyrics you typed, pasted or that are from before 0.9.2 are never replaced automatically. An imported track named vocals or vox counts as the vocals; audio that hasn't been split gets everything but lyrics, with a note to split it.
- **Progress shows** in the status bar and under the split on the Stems tab: each step, the lyrics model download, and the transcription parts. **Analyse this song now** on the Stems tab runs the chosen steps again.
- One set of rules fills in a song's details, for a new song and for the Library's bulk analysis alike, so they always agree, and values you set yourself are never overwritten.

## [0.9.5] - 2026-10-29

Lyrics transcription works again.

- **Fixed: every lyrics transcription failed** with "window is not defined", for one song and from the Library alike, since 0.9.2. A new test now loads every background worker the way the app does, so this kind of break is caught before a release.
- **Lyrics from vocals has its own section** on the Performance screen. The model (Fast, Better, Best) and quality are chosen above the button, as for the stem split, and the button names the model it will use. It used to be folded away under the chart editor.

## [0.9.4] - 2026-10-29

Lyrics for songs you already have.

- **Redo lyrics from before 0.9.2.** The Library analysis skipped every song whose lyrics were made before 0.9.2, because it couldn't tell whether you had typed them, so a lyrics run could finish at once without doing anything. Tick **Include lyrics from before version 0.9.2** to transcribe them again with the model you choose. The old lyrics are kept, and **Restore the previous lyrics** on each song brings them back. Lyrics you have edited since are never replaced.
- **The dialog says what will happen.** Before a run, it counts how many songs will get new lyrics and why the others are skipped, and it won't start a lyrics-only run that has nothing to do.
- **Each song says what happened** to its lyrics (transcribed, skipped and why, or the error), and the model download shows its progress in the status bar.
- **Transcribe again** on a song with lyrics from before 0.9.2 asks before replacing them.

## [0.9.3] - 2026-10-29

Progress you can see, and a beat that follows your tempo.

- **Analysis runs in the background.** *Analyse all songs* can now be closed with **Run in background**. The status bar shows the progress on every screen: songs done, the current song and step, a bar and the time left, and when it is waiting for playback to stop or loading a song. When it finishes, the summary is one click away. The dialog lists each song as it finishes, and the Library shows the same progress line.
- **A stuck "playing" mark no longer stalls the analysis.** If a playlist is marked as playing when nothing plays, the analysis says so and offers **Run anyway**.
- **Find the beat from your tempo.** After you type or tap a BPM, **Find the beat at N BPM** fine-tunes your number (within 4%) and lines the beat up with the recording. **Keep exactly N** keeps your number and only moves the beat. **Undo** puts everything back, and suggested sections follow the new beat. The Band panel's *Find the beat* can start from your tempo too.

## [0.9.2] - 2026-10-29

Songs now analyse themselves, and the saved ones can be fixed in one go.

- **Songs are analysed when they come in.** After a split or a stem import, the app finds the tempo, beat, time signature, key, chords, loudness, whether drums and bass are there, the silence at each end, and suggested sections, and saves them with the song. It fills in only what you haven't set, never runs during playback, and a 3/4 is only offered, not applied.
- **No more 120 BPM by default.** Songs saved without a tempo used to be stored at 120. Their real tempo is now detected (with Undo), and **Detect** beside the BPM finds it again, with half and double.
- **Analyse saved songs.** *Library › Analyse selected… / Analyse all songs…* analyses saved songs without opening them, keeps tempos you set by hand, waits while a song plays, and lists every tempo it changed.
- **Original or generated drums and bass.** In the Band panel, *What plays* picks the original part, the generated one, or both, even when the song already has drums or bass. It switches during playback too, and a MIDI or remote binding can toggle it.
- **Better lyrics.** Choose the model (Fast, Better or Best) and the quality, as for the stem split. Only the sung parts are transcribed, which removes most invented lines; graphics acceleration is used when available. Paste your own lyrics to have them timed instead. Saved songs can be transcribed again in bulk without touching lyrics you wrote or edited, and the previous lyrics can be restored.
- **Playlists save when you say so.** Edits are a draft until **Save playlist** (or Cmd/Ctrl+S), with **Discard changes** and a prompt before leaving unsaved edits. Quick edits are no longer lost. Songs can be added from inside a playlist, Enter creates one, and the Library can make a playlist from the selected songs.

## [0.9.1] - 2026-10-29

Fixes from a review of the editor's own code, and a safer restore.

- **Restore compares first.** A restore backs up (or reads) the pedal, lists each slot as same, changed, different or empty, and by default writes only the changed slots. A backup's menu in the Library has *Compare with pedal* and *Pin backup*, and *Settings › Keep backups* can keep only recent backups (older ones move to the Trash).
- **Deleted items go to the Trash.** Collections, presets, songs, PDF charts and capture versions are moved to the system Trash instead of being removed.
- **Backups can't be left half-written.** A backup is built in a temporary folder and appears only when complete. Settings and other files are written so that a crash can't corrupt them.
- **Unsaved edits are protected.** Writing to another slot is refused while the Rig has unsaved changes, and a "back up first" copy that may be older than the pedal says so.
- **Safer downloads and sign-in.** The TONE3000 sign-in token is sent only to TONE3000; stalled downloads stop and can be cancelled; the image cache is capped.
- **Tighter app security.** The main window runs sandboxed, device permissions go only to the app's own pages, and the app opens only its own folders and files you chose. Valeton Suite set in Settings needs to be chosen once more.
- **macOS:** opening a preset from Finder while the window is closed brings the window back.

## [0.9.0] - 2026-10-28

The first release from the fork, EduardTheThird/VLTN-Tone-Studio. It brings the live-performance work to installed builds: the song library, playlists and backups; the stems player with a metronome; the lyrics and chords reader with stage mode; timed MIDI cues over USB or Bluetooth MIDI, with a pedal command library and preflight checks; key, chord and lyrics analysis; and generated drums and bass.

## Unreleased

### Fixed
- **A part split no longer cuts a song short.** Splitting only part of a song for Tone Match left Performance, the playlist and the saved song with stems just that long. Performance now plays the whole song without those stems and says why, the Band panel works on the whole song, and the part's stems are never saved.
- **Songs from an old backup open straight after a restore.** Restoring a backup made by an early version used to leave its songs unopenable until the app was restarted. They are now converted right away, with progress, as the restore finishes.
- **Saving a song no longer loses tracks.** A track that could not be read when the song opened is kept as saved instead of being deleted on the next save, and an unreadable source is never replaced by a mix of the stems.
- **A song put back from the Trash comes back.** The library used to delete a restored song folder again within ten minutes. It now adds the song back to the library.
- **A power cut during a save no longer loses the song.** The saved files and the library list are written to disk before the old copy is removed.
- **Mac downloads open again.** Builds without a signing certificate now carry a valid ad-hoc signature, so macOS no longer calls them damaged. The first time, macOS still asks you to confirm in System Settings › Privacy & Security › Open Anyway, until the app is notarized.
- **Lyrics transcription works again.** Since 0.9.2 every transcription, for one song or from the Library, failed with "window is not defined", because the lyrics worker loaded the song settings. A test now loads every worker without a page, so this can't come back unnoticed.
- **Chords, key and sections work in the installed app.** Three analysis workers were blocked in packaged builds, so every song said "Could not work out: chords, key, sections". A test now guards how the workers are created.
- **Lyrics catch the opening verse.** The vocal detector measured against the loudest moment, so a quieter start was skipped. Lines no longer share a time or break mid-phrase, and music markers (♪) are dropped; pasted lyrics are timed from their best-matched words ([Lyrics and chords](docs/PERFORMANCE.md#lyrics-and-chords)).
- **Lyrics still work when graphics acceleration hears nothing.** The app retries on the CPU, remembers that for this machine and version, and goes straight to the CPU next time. An empty result says which runtime heard what.
- **The Band panel and mixer are easier to use.** The panel fits the window on long songs and keeps chord names after Generate, and generated parts no longer reset a song's saved analysis. What plays now shows the part that actually plays, and the mixer marks the tracks it silences, uses the Stems tab's names and lines its rows up ([Generated drums and bass](docs/PERFORMANCE.md#generated-drums-and-bass)).
- **The song screen is easier to read.** The header shows the saved song's title and artist, and the key readout and queue count are clearer.

### Added
- **Automatic RC-10R rhythm cues.** In Performance → MIDI, preview the pedal's memory recall, rhythm start, pattern changes, fills and ending for a song or a whole playlist. Playlist order assigns consecutive phrase memories, with editable part choices and timing. Saving preserves existing lyrics and MIDI commands. Playable cues follow later BPM, trim, section, export and pedal-assignment changes automatically. Generated band parts refresh while stopped, Play waits for them, stale playlist preparations are discarded, and Undo restores previous song settings. Match the pedal's MIDI assignments once and test transition timing on hardware ([Automatic rhythm cues](docs/PERFORMANCE.md#automatic-rc-10r-rhythm-cues)).
- **Drum export for BOSS RC-10R.** Choose and preview six passages from the generated drums, then export a native `.RC0` rhythm with all six assignments, a single-track MIDI file and a matching guide. Use File → Import in Rhythm Converter to skip manual bar entry. Export choices stay with the song; fixed-tempo 2/4, 3/4, 4/4 and explicit 6/8 timing are supported. Native six-song bank import is verified in the macOS converter; pedal playback remains to be checked ([Drum export](docs/PERFORMANCE.md#generated-drums-and-bass)).
- **Solo scales.** See where to solo on the neck for the song's key. It opens on the minor pentatonic (the relative minor in a major key), with other scales, a root, box positions, and fret numbers or note names. It follows the pitch shift and the capo, shows in **This song** and from a **Solo scale** button in Lyrics & chords, and is saved with the song ([Solo scales](docs/PERFORMANCE.md#solo-scales)).
- **Song maps.** A song map sets a song's sections, the drums and bass for each section, bass note fixes, timed chords and lyrics in one go. Export a song brief from **This song → Song map**, have it filled in, then import the reply; the import shows what will change and can be undone ([Song maps](docs/SONG-MAP.md)).
- **Audio saves itself.** Generated drums and bass, imported tracks, rendered parts and stem splits in a song from the library are saved as soon as they exist, one save at a time and never while music plays. The Song header shows Saved, Saving… with the step, Not saved or Couldn't save, with a button to save or try again. Opening another song, or closing the window, asks first when audio isn't saved; a playlist that is playing never stops for it ([Song library](docs/SONG-LIBRARY.md)).
- **Count in on sticks or a hi-hat.** The metronome and the count-in can now play a drum sound instead of the click: sticks, a closed hi-hat, kick and hat, or ride. Next to **Metronome** there are **Sound**, **Count-in** and a count-in sound menu, so the count-in is no longer hidden in **Metronome settings**. The count-in sound follows the metronome unless you pick one. Each song keeps its own choice, with a default under **Defaults for songs without their own**. The samples load when you choose the sound, never at Play, and the click is used for any beat whose sample is not ready ([Metronome](docs/PERFORMANCE.md#prepare-a-song)).
- **More count-in sounds, and your own.** Next to the click there are now a cowbell and a woodblock, and a drummer set: sticks, pedal hat, hi-hat, open hat, ride and snare, plus patterns that change the drum on the beat: kick and hat, rock (kick on 1 and 3, snare on 2 and 4), toms from high to low, and a crash on one. The menus are grouped, and **Listen** plays one bar of the chosen sound at the song tempo without starting the song. **My samples** takes your own short hit (WAV, FLAC or MP3, at most 2 seconds) for the downbeat and for the other beats, bounced from a drum plugin; a slot left empty uses the click ([Click sounds](docs/PERFORMANCE.md#prepare-a-song)).
- **Send the click as MIDI.** Under **Metronome settings**, **Send the click as MIDI** plays each metronome and count-in beat as a General MIDI drum note on channel 10 (or another channel) on an output you pick, such as a virtual port feeding a drum plugin in another app. An **Offset (ms)** of −100 to +100 makes up for that app's delay, and **Also play the click here** keeps or mutes the built-in sound. It has its own output, does not need Send cues, and never goes to the cue output unless you pick it. It is not tried on hardware yet ([Click sounds](docs/PERFORMANCE.md#prepare-a-song)).
- **A tone chain for the generated drums.** The Band settings have a **Drum tone** next to the Bass tone. Add an outboard capture (a compressor, preamp, console or tape), a preamp capture and a space IR from TONE3000, or open files from this computer, or start from **Glued kit**, **Room kit** or **Recorded kit**. It renders when you press Generate (and in the preview), never during playback. A capture plays on the middle of the kit and the sides are kept, and a stereo room IR plays on each side. If a file is missing, the drums play clean and the panel says which one ([Generated drums and bass](docs/PERFORMANCE.md#generated-drums-and-bass)).
- **Remove and edit MIDI cues in the MIDI tab.** Each row of Song MIDI cues has an Edit button and an X. The X takes the cue out of the chart, and Undo puts it back. Edit loads the command and time so you can change them and press Update cue. Both are off while cues are armed and the song plays. The misleading "chart editor below" text is gone. A pedal command sent as several messages, such as a bank select and a program change, has an X too, so a cue added twice can be removed; it is still edited in the chart text.
- **MIDI cues on song sections.** Set **When** to **On section** in Song MIDI cues and pick "Every Chorus" or "Chorus 2 only": the cue is sent at the start of each matching section, so a pedal can switch patch on every chorus. In the chart it is `{midi@section Chorus: pc 1 5}`. The cues follow the sections when you move or rename them, jumping to or looping a section sends them, and starting in the middle of a chorus brings in the chorus patch. The table shows "Every Chorus (3×)" with the times as a tooltip, and preflight warns about a section name that matches nothing ([MIDI pedals](docs/MIDI-PEDALS.md#triggers-macros-and-song-midi-files)).
- **Practice mute.** Mute your own instrument once and it stays muted in every song, by hand, in a playlist and across gapless joins. Choose **Practice mute** on the Play tab, or bind **Practice mute: guitar** (and the other kinds) to a footswitch, key or page-turner. Muted rows show a Practice badge, a banner in Performance and stage mode has an Unmute button, and each song keeps its own saved mix ([Practice mute](docs/PERFORMANCE.md#practice-mute)).
- **Bluetooth MIDI for the GP-150 and GP-180.** The Device screen has a *Connect Bluetooth MIDI* button that opens a BLE-MIDI link to the pedal (desktop chooser, pairing prompt, automatic reconnect) and the diagnostic report now includes the Bluetooth state and counters. Editing the pedal stays on USB, because a GP-180 on firmware 1.1.1 did not answer the editor handshake over Bluetooth. See `BLUETOOTH.md`.
- **Tune a song down or up.** A *Key* control in the Song screen's mixer moves every stem by up to 12 semitones either way without changing the tempo, so you can play along to a song in E♭ or D with your guitar in standard tuning. It uses the Rubber Band Library's finer (R3) engine in offline mode, which is the best quality available in the browser. The shift is computed in the background (a few seconds per stem and minute of music, with a percentage shown), playback carries on from the same second, *Reset* brings the original back without computing anything, and *Export stems* writes the tuned stems with the shift in the file name.
- **Tune the Tone Match proposal on the pedal.** A new *Tune it on the pedal* card under the proposal checks it against what the pedal really plays. You play up to six takes of about 15 s in the song's style; each one is recorded through the pedal's USB audio and compared with the song's guitar (the same texture distance the offline refinement uses, so the takes don't have to be the same notes). After each take the five Guitar EQ bands are corrected from the spectral gap and the amp's Gain from the gain score. It stops when the takes stop getting closer, keeps the best one, and *Keep these settings* puts them in the proposal. Everything plays through the Rig's live edits and nothing is written to a slot.
- **Fix a wrong bass note yourself.** Click a beat or a chord in the Band panel's beat strip, pick the note and an octave, and choose where it applies: one beat, one bar, up to the next chord change, or one chord everywhere in its section. Your notes win over the original bass and the chords, and the list under the strip removes them one at a time or all at once ([Generated drums and bass](docs/PERFORMANCE.md#generated-drums-and-bass)).
- **Bar lines, sections and the original band.** Bar lines follow the chord changes and can shift partway through a song, for a short or long bar. Sections find verses and choruses that share chords and vocals, run on to the end so outros are found, name a bridge where the bass drops out, and call a loud section that does not repeat a chorus. The generated bass rests and the drums stop where the original does, and louder or quieter sections play one energy level up or down, with your own section settings winning. Run **Analyse again** on songs analysed before to get the new sections ([Prepare a song](docs/PERFORMANCE.md#prepare-a-song)).
- **Generated bass follows the original bass.** When the song has a bass stem, the generated bass plays the notes the original bassist played on each beat, and the chords give the passing notes. A new **Bass notes from** setting in the Band settings switches to the chords' own bass, and the beat strip shows the bass note under each chord change where it differs from the chord. Songs analysed before this release are analysed again the next time they open. See [Generated drums and bass](docs/PERFORMANCE.md#generated-drums-and-bass).
- **Each section gets its own bass part.** The Band panel's sections table has Bass part, Busy and Loud columns, and a More menu for octave, fills, hit the one, slides, dead notes and pickups. Auto picks a part from the section's name. Generated bass is set to the song's loudness, and the panel says how far under the song it sits. See [The bass part](docs/PERFORMANCE.md#the-bass-part).
- **Use your own render of the drums or bass.** Export the generated parts as MIDI, render them in your own DAW, and use the audio in place of the generated track. The file is length-checked, can be lined up with the first generated note, and works with What plays, the mixer and backups. Back to generated renders the part again.
- **A bass tone chain for the generated bass.** The generated bass can play through up to six blocks in your order (pedal, preamp, amp, cab IR, space IR), each from TONE3000 or a file on this computer, with drive, output, mix and on/off per block, a dry/wet for the chain, presets to start from, and Fast render. The chain renders when you press Generate, not during playback, is matched to the clean bass's loudness, and a missing file leaves the clean bass with a notice. See [Generated drums and bass](docs/PERFORMANCE.md#generated-drums-and-bass).
- **Better key estimates.** The key is read from the harmony, with the bass and the chords, which now run before it. Two sets of key weights are averaged, and a relative major or minor pair is decided by the first and last chords and the bass. The readout names a Mixolydian or Dorian flavour when the chords show one, and lists a section in another key, such as a last chorus a tone up. See [Performance](docs/PERFORMANCE.md#lyrics-and-chords).
- **Better chord estimates.** Chords name power chords, sevenths, sus2 and sus4, diminished and augmented chords, with slash basses such as C/G. They are read from the guitar, piano and other stems together, and the bass stem gives the bass note. Chords change only on the beats and lean towards the song's key, so they flicker less. Songs analysed before this release are analysed again the next time they open or in a batch run. See [Performance](docs/PERFORMANCE.md#lyrics-and-chords).
- **Every new song is analysed in one run.** After a split or an import, the analysis works out the tempo and beat, key, chords, sections, loudness, the drums and bass check, and lyrics, without opening the Performance screen. The Stems tab has an **After the split** block to choose the steps and the lyrics model before you split. The run goes on while you use other screens, and the status bar shows its progress. **Analyse this song now** runs the chosen steps again for a song that is already split. See [Saved songs](docs/SONG-LIBRARY.md#analysing-saved-songs).
- **Lyrics from vocals is its own section** on the Performance screen, with the model and quality choice above the button. It used to be folded away under the chart editor.
- **Analysis in the background.** A saved-song analysis keeps going when you close its dialog or leave the Song screen. The status bar shows the song, the step, a bar and the time left on every screen, and the Library shows the same line. **Run in background** closes the dialog; reopening it shows the run, and the summary stays until **Done**. A run that waits for a playlist can be released with **Run anyway** when no song plays. See [Saved songs](docs/SONG-LIBRARY.md#analysing-saved-songs).
- **Find the beat again from the tempo you set.** When a song's tempo was set by hand, tapped or taken from the chart, **Find the beat at N BPM** on the Performance screen finds the beat from that number, and **Keep exactly N** keeps the tempo as typed. **Undo** puts back the tempo, the grid and the sections. The Band panel's **Find the beat** starts from it too, with **Use my tempo**. See [Performance](docs/PERFORMANCE.md).
- **Playlist editing with Save.** A playlist's edits are a draft until **Save playlist** (or Cmd/Ctrl+S), with **Discard changes** and a prompt before leaving unsaved edits. **Add songs…** adds songs inside a playlist, or to the end of a set. Pressing Enter creates a playlist, and **New playlist from selected…** makes one from the songs ticked in the Library. Playlist changes are never dropped while another one is saving. See [Saved songs](docs/SONG-LIBRARY.md#saved-songs-and-live-playlists).
- **Suggested sections.** The analysis suggests a song's sections (intro, verse, chorus, bridge, solo and outro) on the bar lines, from its chords, loudness and vocals. A song with no sections takes them; a song with its own keeps them, and the section editor offers to replace them, with **Undo**. Songs analysed earlier are analysed once more to fill in their sections. The suggestions are a starting point to check by ear. See [Saved songs](docs/SONG-LIBRARY.md#analysing-saved-songs).
- **Analyse saved songs again.** Songs saved before the analysis have a wrong tempo, and a detected tempo can be half or double the real one. On the Performance screen, **Detect** beside the BPM finds the tempo again and offers the half and the double, with **Undo**; **Analyse again** on the analysis line runs every step again. In the Library, **Analyse selected…** and **Analyse all songs…** analyse saved songs without opening them. They skip the open song, wait while a song plays, and report the tempos they changed. See [Saved songs](docs/SONG-LIBRARY.md#analysing-saved-songs).
- **Compare backups with the pedal, and keep only recent backups.** A restore compares each slot with the pedal and writes only the changed slots by default (*Write all* is still there). Changed slots show the block-level difference. A backup's menu in the Library has *Compare with pedal* (read-only) and *Pin backup*. *Settings › Keep backups* can keep every backup, the newest 10 or 30 per pedal, or the last 90 days; older backups move to the Trash after each backup, and pinned ones are never moved. Desktop app only for pruning.
- **Generated drums and bass.** The Band panel finds the beat and writes drum and bass parts that follow its chords and sections, in styles with complexity, swing, humanise, and a follow-my-playing option. The parts are normal tracks in the mixer, and the notes can be exported as a MIDI file. It works offline, and never during playback. See [Performance](docs/PERFORMANCE.md#generated-drums-and-bass).
- **Choose original or generated drums and bass.** For each part, *What plays* picks the original, the generated part or both, for a song that has the part already as well as one that does not. The switch works during playback, and the choice is saved with the song and carried to similar songs. Remote and MIDI bindings can toggle each part. See [Performance](docs/PERFORMANCE.md#generated-drums-and-bass).
- **Band sync.** Bandmates on phones or tablets on the same local network follow the song, lyrics and chords, with their own text size and transpose. Off until you start it, PIN-protected and LAN-only, with optional remote play, pause and stop. The traffic is not encrypted. See [Performance](docs/PERFORMANCE.md#band-sync).
- **Audience display.** A second window shows the lyrics and chords, or a PDF page, on a projector or second screen, following playback. Choose the display (the app remembers it, and uses the main screen while it is unplugged), with chords, text size, rotation and blackout. Closing it never stops playback. The browser build opens the same view in a pop-up. See [Performance](docs/PERFORMANCE.md#audience-display).
- **PDF charts.** A saved song can show a PDF (lead sheet, chord chart or score) instead of its text chart. Scroll or one-page layouts (two pages side by side on a wide screen), pen, highlighter and text annotations saved with the song, page turns at song times that follow playback, and remote page actions that turn the PDF in stage mode too. The PDF and its annotations go into backups. See [Performance](docs/PERFORMANCE.md#pdf-charts).
- **Import ChordPro and chords above lyrics.** The chart editor reads ChordPro (`.cho`, `.chordpro`, `.pro`, `.crd`) and plain chords-above-lyrics text, with a summary of what was read and of each line that was kept as a comment. Headings, `//` comments and `{color:…}` spans are supported in the chart. See [Lyrics and chords](docs/PERFORMANCE.md#lyrics-and-chords).
- **Chart editor search, undo and colours.** The chart text box has search and replace (Cmd/Ctrl+F, Cmd/Ctrl+H), undo and redo, and colours for timestamps, chords, headings, comments, colour tags, MIDI commands, macros and directives. Remote keys do not run while it has focus. See [Performance](docs/PERFORMANCE.md#lyrics-and-chords).
- **Autoscroll styles.** Follow playback can move the lyrics line by line, smoothly between timed lines, or at a constant speed in lines per minute with a fit to the song's length. A manual or remote scroll pauses it for six seconds. See [Lyrics and chords](docs/PERFORMANCE.md#lyrics-and-chords).
- **Perform a set.** Song → Performance plays stems with a song-following metronome, a combined lyrics and chords reader with guitar chord tabs, and an estimated song key. See [Performance](docs/PERFORMANCE.md).
- **Timed MIDI cues.** Program changes, controllers, notes and SysEx fire at set times in a song, over USB or standard Bluetooth MIDI, with a pedal command library (TimeLine, RC-10R, IR-200, SY-200, GP-150, GP-180), custom pedal import and export, a one-time GP-180 tempo command and a preflight check. See [MIDI pedal command presets](docs/MIDI-PEDALS.md).
- **Song library and playlists.** Songs are saved with their audio, stems, chart, lyrics and mix, and ordered into playlists that play in sequence. A whole-playlist check and portable backup and restore are included. See [Song library](docs/SONG-LIBRARY.md).
- **Count-in, pre-roll and tap tempo.** A one- or two-bar count-in, a pre-roll, an optional start delay, four metronome modes, a beat light and tap tempo for the song BPM. See [Performance](docs/PERFORMANCE.md).
- **Song sections.** Name the parts of a song (Intro, Verse, Chorus …) and control them live: tap a section to jump to it at the next boundary, double-tap to jump now, loop a section until released, and set what happens at each section's end (continue, repeat once, loop until released, skip or pause). Sections are saved with the song. In Stage they replace the seek bar. See [Performance](docs/PERFORMANCE.md#sections).
- **Stage mode.** Large lyrics and transport, locked editing and seeking, always-visible MIDI status with a Panic button, and sleep prevention during playback.
- **GP-150 and GP-180 performance MIDI** with setup presets that cover both models.
- **Audio outputs.** Route the main mix, a click bus and two aux buses to chosen outputs of your interface, with a separate click device, a test tone per bus and a bus for each track. See [Audio outputs](docs/PERFORMANCE.md#audio-outputs).
- **Gapless playlists and crossfade.** The next song loads in the background, so most joins are gapless. A crossfade of up to 10 seconds and a **Crossfade to next** button are included. Each song has trim (with Auto), fades and an end behaviour: play the next song, stop the playlist or loop. See [Gapless and crossfade](docs/PERFORMANCE.md#gapless-and-crossfade).
- **Speed and pitch.** Play at 50–150% speed, shift pitch by up to ±6 semitones with fine tune, and set a capo. Each track can follow the pitch change or keep its own, and the metronome, count-in and tempo commands use the effective BPM. See [Speed and pitch](docs/PERFORMANCE.md#speed-and-pitch).
- **Multitrack import.** Add up to 32 audio files or a folder as extra tracks, with mute groups and per-track settings. Songs can be normalised to −14 LUFS, and track settings can be applied to similar songs. See [Multitrack import](docs/PERFORMANCE.md#multitrack-import).
- **Remote control.** Live actions (transport, songs, sections, lyrics scroll and text size, stage mode, mute groups, click, tap tempo, speed and arming) can run from a MIDI message, a key or a Bluetooth page-turner. Learn binds the next pedal message or key, shows its channel and names any clash, and a double-press option guards Stop and Panic. Start, Continue, Stop and CC 80 are now default bindings. See [Remote control](docs/PERFORMANCE.md#remote-control).
- **Load songs from MIDI.** A program change (with its bank) or Song Select on the selected input loads the saved song it names. Each song's trigger is learned or typed in the performance view, and the options choose whether songs can load from the whole library or the current playlist, what a trigger does while a song plays (ignore, arm as next, or stop and load now), and whether the song starts. Clashes between songs or with a remote action are named in the view and in playlist preflight. See [Load songs from MIDI](docs/PERFORMANCE.md#load-songs-from-midi).
- **Pedal state on mid-song start.** Starting or seeking into a song, or recovering from a stall, now sets each pedal to the patch and controller values in force at that point. Trigger controls such as looper and tap tempo are left out, and `{chase}` / `{nochase}` on a cue override the defaults.
- **Compact song library.** Saved songs are stored as lossless FLAC instead of raw float32, about half the disk space, and load straight from disk without passing the audio through the app's messaging layer. Songs saved by earlier versions are converted in the background at the next start, and old backups still restore. After conversion an older version of the app can no longer open the library. See [Song library](docs/SONG-LIBRARY.md).
- **Library organisation, queue and history.** Songs gain a key, year, keywords, notes, colour and folder, and the library can be searched, sorted, filtered and batch-edited. Playlists can be split into named sets, and smart playlists pick their songs by rules. The queue shows and edits what plays next without disturbing the song playing, each entry can end, loop or wait for Play, set times use the trimmed length, and a play is recorded at its halfway point in a history that can make a playlist. The library saves as version 4, which older versions refuse to open. See [Song library](docs/SONG-LIBRARY.md).
- **Bluetooth link resilience.** Bluetooth MIDI now packs messages that fall within a few milliseconds into one packet (stamped with their intended send time), so a busy stream no longer needs a write per message. If the pedal goes out of range or drops the link, the app reconnects on its own with a growing delay, without the device chooser; the song stays disarmed until you rearm it. **Stop reconnecting** is next to the status.
- **Library hygiene.** Restoring a backup can skip songs that are already in the library, so restoring twice no longer duplicates songs or playlists. A saved song's chart, BPM, lyrics and options now live only in the library, no longer also in local storage, and earlier copies are moved over. Leftover folders from interrupted saves are cleaned up automatically. See [Song library](docs/SONG-LIBRARY.md).
- **MIDI timecode.** Sends MIDI Time Code at 24, 25 or 30 fps (non-drop): a full frame at start, seek, jump, loop and speed change, then quarter frames that follow song time. Each song has an `HH:MM:SS:FF` offset, validated against the rate. Timecode replaces app MIDI clock, is not recommended over Bluetooth (preflight warns), and is silent during the count-in. See [Performance](docs/PERFORMANCE.md#midi-timecode).
- **MIDI over the network.** The guide now explains macOS Network MIDI (no code needed) and Windows RTP-MIDI setup, so network sessions are usable as ordinary ports. See [MIDI pedal command presets](docs/MIDI-PEDALS.md#midi-over-the-network).
- **Play history shows sets.** A play made in a playlist set shows its playlist and set name (for example "Gig › Set 1") next to the song. See [Song library](docs/SONG-LIBRARY.md).
- **MIDI triggers, macros and song MIDI files.** Charts can send commands on load, play, stop or end. Saved command lists (macros) are shared by every song, and a song can attach a standard MIDI file that plays with its cues at the song's speed. Cues also accept bank select, song select and Start/Continue/Stop. Preflight flags Start and Stop cues while app MIDI clock is on. See [MIDI pedal command presets](docs/MIDI-PEDALS.md#triggers-macros-and-song-midi-files).

### Changed
- **Songs skip the silence at their start by default.** A song with no trim start of its own now starts on its first sound, after the silence the song analysis found. Set **Trim start** to 0 to play from the very start of the file.
- **The Band dialog keeps its buttons in view.** Generate, Try another, Preview, Remove and Export MIDI sit in a bar at the bottom, with the progress, Cancel and notices beside them. After Generate the bar says it is done and offers Close and Play from the selected section. Preview now takes any section, or the playhead, for the whole section, 4 or 8 bars ([Generated drums and bass](docs/PERFORMANCE.md#generated-drums-and-bass)).
- **Send cues stays on.** Switching on **Send cues** is remembered for the output you chose, so it stays on for every song, tab switch and restart, and arms again when that output reconnects (Bluetooth or USB). The MIDI summary says "(remembered)" when the app armed itself. Choosing another output disarms, and you switch it on again for the new one. A fault still disarms at once and shows why, but keeps Send cues on for the next song or reconnect. **Panic / disarm** turns it off ([Performance](docs/PERFORMANCE.md)).
- **Lyrics start from the analysis, not from opening the lyrics panel.** The lyrics panel no longer starts transcription when it opens, and its "Transcribe lyrics when analysing" box is replaced by the lyrics step under **After the split** on the Stems tab. The panel's own buttons are as they were.
- GP-150 and GP-180 USB editor sessions are no longer read-only. Bluetooth is for performance MIDI only; Bluetooth editor management is disabled because the GP-180 gave no replies to its handshake.

### Changed
- **Pick the Valeton Suite again after updating.** Only a path chosen in the file picker is trusted now, so the path stored by an earlier version no longer counts: Settings shows no Suite until you choose it with *Choose…*, and *Open Valeton Suite* does nothing until then (on macOS the default install in Applications still works with no path). The app no longer opens or runs any other path the page asks for: only folders it hands out itself (logs, the library) and files you picked in a dialog.
- **Deleting in the Library moves things to the Trash.** Deleted collections, presets and capture versions go to the system Trash (a `.trash` folder in the library if the Trash refuses, emptied of anything older than 30 days), so a mis-click can be undone. The dialogs and toasts say so. The web build still deletes for good and says that.
- **Window and file safety.** The main window runs sandboxed, and MIDI, SysEx and audio capture are granted only to Tone Studio's own pages.

### Fixed
- **RC-10R controls get a real press.** Same-time press/release pairs for configured RC-10R controls now have a 100 ms hold at the MIDI output. The press keeps its planned time, pending releases survive output cleanup, and other pedals are unchanged. Preflight recognizes these pairs instead of reporting them as conflicting values.
- **Generated drums play with the original drummer's timing.** The offbeat kicks of a generated drum part sat evenly between the beats while the real drummer played them a little early, so they flammed against the guitar and vocals that were played with that drummer. When a song has a drums stem, each generated hit now moves onto the original drummer's hit (within 40 ms), and a bass note locked to a kick moves with it. There is a **Play with the drummer's timing** switch in the Band settings, on by default. Generate the band again to fix a song you already made.
- **Generated drums and bass land on the beat.** The generated drums and bass played 5 to 10 ms behind the beat, which made vocals and guitar sound flammed against them. Each sample now starts early by its own attack time, and a tone chain that delays a part (a fully wet room or an amp capture) has its delay measured and taken out, so the hits line up with the beat. Generate the band again to fix a song you already made.
- **Doubled drums and bass no longer play.** A song set to play its generated drums or bass could also play the original part underneath, which made a playlist sound stuttery. The original now stays off whenever its generated part plays, including for the next song in a playlist from its very first beat.
- **Generated bass plays in an outro after the drums stop.** The beat grid ends where the drums stop, so a section after that got no generated parts. The band now carries the beat on through any section that starts after the grid's last beat, so an outro with no drums still gets its bass.
- **A bass note you set by hand always plays.** A lead-in into the next section, a fill or a pedal no longer plays over it, and a note whose time is a few milliseconds off its beat (as song maps round them) still lands on that beat.
- **A part split no longer cuts a song short.** Splitting only part of a song for Tone Match left Performance and the Band panel with stems just that long. Performance now plays the whole song without them and says why, and the part's stems are never saved.
- **Bluetooth keeps messages sent together in order.** Two messages sent at the same moment over Bluetooth could reach the pedal second one first, because one took a shortcut past the other's timer. On a GP-180 that showed as a program change landing 65 to 158 ms apart from its partner. Timed messages now wait in one queue, in timestamp order.
- **Songs from an old backup open straight after a restore.** Restoring a backup made by an early version used to leave its songs unopenable until the app was restarted. They are now converted right away, with progress, as the restore finishes.
- **Saving a song no longer loses tracks.** A track that could not be read when the song opened is kept as saved instead of being deleted on the next save, and an unreadable source is never replaced by a mix of the stems.
- **A song put back from the Trash comes back.** The library used to delete a restored song folder again within ten minutes. It now adds the song back to the library.
- **A power cut during a save no longer loses the song.** The saved files and the library list are written to disk before the old copy is removed.
- **Settings and library files survive a crash or a full disk.** Settings, collection details, tone records, capture drafts and the window position are written to a temp file and renamed into place, one save at a time, so a crash can no longer leave half a file or lose a change. A settings file that can't be read is kept as `settings.corrupt-<date>.json` instead of being overwritten with defaults, and only known settings with the right type are kept. On Windows, a rename that fails because Defender or an indexer holds the file is retried for about a second.
- **A pedal backup is never listed half done.** A backup is built in a temp folder and moved into place only when every file is in, and Restore refuses one that is missing files. If the final move fails, the finished copy is kept and the error says where it is. Left-over temp folders are removed an hour later.
- **Writes can't drop unsaved edits, and stale backup copies are flagged.** Writing a preset to another slot while the current one has unsaved edits is refused. The write dialog warns when the backup copy it would use may be older than what is on the pedal. Progress messages use the pedal's own slot names (GP-200 family *12-C*).
- **Downloads can no longer hang.** A stalled separation model or TONE3000 download fails after about a minute and a model download picks up where it stopped. The Song screen has a *Cancel* next to the model progress. Download errors keep their own message (not found, signed out, rate limited) instead of the generic one.
- **TONE3000 sign-in is kept private.** The token goes only to TONE3000 over https, including across redirects. On Linux without a keyring the token stays in memory for the run instead of being kept on disk with a fixed key, and Settings says so. TONE3000 images are limited to 10 MB and an image type, and the image cache is capped at 50 MB.
- **Closing the window on macOS doesn't break the app.** Reopening it works, and a preset opened from Finder while no window is open is queued instead of lost. Clicking *Download* twice no longer starts two update downloads.
- **GP-150 / GP-180 record levels accept the pedal's −21 dB.** A GP-180 reported its Bluetooth and Mic record levels as −21 dB, which the app declared out of range, so the value was shown wrong and could not be set back. Their range is now −21…+20 dB.
- **GP-180 editor writes are checked on a real pedal.** Renaming a preset, saving it to a slot, reading it back and changing a pedal setting over USB all worked on a GP-180 (firmware 1.1.1). Uploading a User IR was not tried.
- **Mac downloads open again.** Builds without a signing certificate now carry a valid ad-hoc signature, so macOS no longer calls them damaged. The first time, macOS still asks you to confirm in System Settings › Privacy & Security › Open Anyway, until the app is notarized.
- **Lyrics transcription works again.** Since 0.9.2 every transcription, for one song or from the Library, failed with "window is not defined", because the lyrics worker loaded the song settings. A test now loads every worker without a page, so this can't come back unnoticed.
- **Chords, key and sections work in the installed app.** Three analysis workers were blocked in packaged builds, so every song said "Could not work out: chords, key, sections". A test now guards how the workers are created.
- **Lyrics catch the opening verse.** The vocal detector measured against the loudest moment, so a quieter start was skipped. Lines no longer share a time or break mid-phrase, and music markers (♪) are dropped; pasted lyrics are timed from their best-matched words ([Lyrics and chords](docs/PERFORMANCE.md#lyrics-and-chords)).
- **Lyrics still work when graphics acceleration hears nothing.** The app retries on the CPU, remembers that for this machine and version, and goes straight to the CPU next time. An empty result says which runtime heard what.
- **The Band panel and mixer are easier to use.** The panel fits the window on long songs and keeps chord names after Generate, and generated parts no longer reset a song's saved analysis. What plays now shows the part that actually plays, and the mixer marks the tracks it silences, uses the Stems tab's names and lines its rows up ([Generated drums and bass](docs/PERFORMANCE.md#generated-drums-and-bass)).
- **The song screen is easier to read.** The header shows the saved song's title and artist, and the key readout and queue count are clearer.
- **Normalising keeps the song's peak below full scale.** A song measured at −19.8 LUFS with a −3 dBFS peak was raised by +5.8 dB and clipped at the device. The gain is now also limited so the song's peak stays at or below −1 dBFS, and the control says when the peak set it. Songs normalised by earlier versions are measured again the next time you turn normalising on.
- **A playlist join uses the next song's count-in.** A song with a one-bar count-in after a song without one joined gaplessly, with no count-in. The count-in clicks now start at the outgoing song's end, at the next song's own tempo and count-in length.
- **Imported tracks without a split no longer blank the Stems tab.** A library song with imported tracks but no split stems opened the Stems tab onto a blank window. The tab now shows the split prompt, so the song can be split.
- **Scrolling over a knob scrolls the page.** A knob on the rig turned with the mouse wheel or trackpad wherever the pointer was, so scrolling the page could change a setting, such as a global like the Mic record level, and send it to the pedal. A knob now turns with the wheel only after you click or Tab to it. Dragging and keys work as before.
- **A set keeps playing on another Song tab.** Switching from Performance to Songs & playlists, Stems or Tone match hid the Performance panel and stopped the set, so its queue could not be edited while it played. The panel now stays mounted and is hidden: the set plays on, the queue can be edited, and the Performance tab shows the same position when you return. While Performance is hidden, only transport and song keys run; other keys, such as Page Down, the arrows, stage mode and tap tempo, are left to the page. Leaving the Song screen still pauses the set.
- Pausing a set and pressing Play resumes the set. A set of one song showed "Play song" and resumed as a single song, so the play was recorded without its set. The button reads "Play playlist" while a set is loaded and paused, and Pause, a seek, Next and Previous keep the set, so a play counted afterwards records it.
- The Performance status reads "Playlist waiting for Play" when the next song's entry asks to wait for Play, instead of "Playlist playing", until Play starts it.
- Autoscroll follows playback once the text chart replaces a PDF chart. The lyrics stayed at the top until the text size changed, because the row positions were measured while the PDF was shown. They are now measured again when the text chart appears and when the lyrics change size, such as after a font loads or the window resizes.
- Bluetooth MIDI keeps messages sent with the same timestamp in order. A message sent a moment after an earlier one, with a timestamp the earlier one was still waiting for, could be written first. Messages now wait in timestamp order, so a pedal's program-change pair arrives in the order the song sent it.
- MIDI timecode now runs to a playlist join. The outgoing song sent its quarter frames only until the hand-over, about half a second early, so a receiver freewheeled across the join. Its quarter frames now run to the join, and the next song's full frame follows them. A pause, stop or seek straight after the join stops them.
- **PDF page turns move in scroll layout.** A remote or key page turn (Page Down, a learned pedal, Next page) now scrolls a PDF in scroll layout at once, in stage mode and outside it, with no animation to stall in a window that is not painting. Half a page in stage, nine tenths of a page otherwise.
- Soloing a muted track in a mute group now plays it alone. The solo also unmutes that track and mutes the rest of its group, the same as an unmute does. Before, the track's solo was set but it stayed silent, because the mute won.
- Importing tracks into a song that has no split keeps the song's own audio as a track, so it still plays and stays in the mixer beside the imported tracks. Before, the mixer and playback dropped it once tracks were added.
- Quitting the app no longer shows an "Object has been destroyed" error. The audience display closes after the performance window has gone, and its status and the other messages sent to that window during quit are now skipped instead of throwing.
- A song's `@stop` and `@end` triggers now reach the pedal over Bluetooth MIDI. They were dropped when the output was cleared straight after a pause, a playlist stop or the end of a song, so only USB sent them.
- A section loop or jump no longer sends the cue at its boundary twice. The cue at the old end of the passage is not sent, and a chase leaves out the patch and controllers that the cue at the new position sets, so the pedal is left on the right patch.
- A speed change no longer re-sends the pedals' patch and controller state. The song position does not move at a speed swap, so the pedals already have that state.
- With app MIDI clock on and no count-in, Start and the first clock pulses go out on time at the start of the audio. The audio is held back 150 ms, so the pulses are not sent as one burst. A start with a count-in is unchanged.
- **A set warns at once when its next song cannot be loaded.** The next song loads in the background while the current one plays. If that load fails, the Performance view shows the song's name and the reason straight away, instead of only when the set reaches the join. The set still stops at the join, and the warning clears when the next song changes or loads.
- The song BPM field takes a typed value. Typing keeps the text, and it is committed (clamped to 30–300) on blur or Enter; Escape restores the current BPM. Stepping with the arrows still sets the value at once.
- A Bluetooth MIDI command that arrives more than 250 ms late is now dropped and counted instead of closing the Bluetooth connection.
- Pause and panic only release channels that sent notes, so they no longer trigger the GP-180 looper Stop.
- A stall no longer disarms MIDI for the rest of the song. Late program changes, controllers and notes are dropped (note-offs are always sent), the schedule re-syncs, and a notice shows what was dropped. USB cues are queued up to a second ahead with exact timestamps. MIDI only disarms when timing cannot recover.
- GP-180 backups keep the connected pedal model rather than defaulting to GP-150.
- Our own scheduled MIDI that comes back through a THRU input is now recognised by its wire time. A USB cue is queued up to a second early, so its echo used to be missed and could fire a binding. The echo window is 200 ms.
- On the GP-150 and GP-180, cues for other pedals now go out before the pedal's own, so they reach the other pedals on time instead of after the pedal's next message.
- Saved songs no longer fail to load with "Missing or damaged audio".
- Starting or seeking mid-song no longer replays controller messages that a pedal profile assigns to triggers (such as the RC-10R looper). Preflight warns about a controller it cannot tell apart from a trigger, and says how to decide.
- Starting mid-song waits 100 ms after the pedal state is sent before the audio starts, and Start and Continue are sent after it.
- Playlist joins no longer send MIDI Stop, and the set keeps playing with its USB output armed across a join instead of pausing.
- The next playlist song is preloaded even when it has no stem split, so joins into plain backing tracks are gapless.
- Chord names follow the song's key override (or the library key) when transposed or using a capo, so a flat key shows Eb rather than D#.
- USB MIDI is queued at most 0.2 s ahead, so Pause stops queued cues almost at once.
- MIDI tokens inside `//` comment lines in a chart are ignored, so they no longer break the chart.
- Each pause or stop sends one MIDI Stop, and each resume sends the play trigger.
- The USB MIDI output recovers after the computer sleeps. A dead port disarms with a message instead of silently sending nothing.
- A slow-starting audio output no longer disarms cues as a stall.
- A steady audio offset of 30 ms or more is followed after three checkpoints, so cues and MIDI clock stay on the audio instead of running early for the whole song. It no longer uses up the resync margin for later hitches.
- A speed change or section jump that falls due as the audio passes it is always carried out, so the MIDI clock and cues move to the new rate and position instead of staying on the old one.
- A song loaded by hand, or by a program change or remote binding, keeps the USB or system MIDI access, output and input of the song before it. Song triggers and remote bindings keep working after a load. Cues start disarmed, as before, until you arm them.
- Play no longer disarms the cues after the computer sleeps. The scheduler worker reads the same clock as the audio, and a worker from before the sleep is replaced on wake, so cues stay armed on the first Play after a long sleep.
- Key bindings work in stage mode, and while a checkbox or button has focus. Page Down, the arrows, T and a learned key ran nothing in stage mode, and a focused checkbox or button after a click swallowed them. Stage mode no longer blocks them, and a text field, a slider or another open dialog still does.
- **Lyrics from before 0.9.2 are no longer skipped silently.** The Library's Lyrics step treats those charts as unknown, not yours, and the dialog says how many songs it will skip and why, before the run starts. Tick **Include lyrics from before version 0.9.2** to transcribe them; each song keeps its previous lyrics for **Restore the previous lyrics**. The list and summary give each song's lyrics result, including failures with their message.

## Upstream 0.9.0 (grzmol) - 2026-11-04

### Added
- **A tuner on the Rig.** The new *Tuner* button (tuning fork) opens a chromatic tuner: it shows the note, the frequency in Hz and how many cents sharp or flat you are, and turns green when you are within 5 cents. It listens to the pedal's USB audio by default, or any audio input you pick. It plays nothing and doesn't touch the preset. A *Mute the pedal* switch sets the preset's Out volume to 0 while you tune and puts the old value back when you close the tuner, so nothing plays and nothing is left unsaved. It works on every supported pedal.
- **A metronome.** The clock button next to *Tap* clicks at the preset's tempo, and a tempo change while it runs is heard on the next beat. It plays through the pedal's USB sound card when the pedal is connected, otherwise through the system output, and says which in a toast. A volume slider sits next to it and is remembered.
- **Setlists and a stage mode.** A new *Setlist* screen holds ordered lists of pedal presets for a gig, one set per pedal model, with a note on every song, reordering by drag or arrow buttons, and JSON export and import. A preset remembers its name, so when a slot is overwritten the list warns you and offers to follow the preset to its new slot or to take the new one. *Stage mode* fills the window with the current preset's name, your note and the next preset; → / Space / Page Down play the next one, ← / Page Up the previous, Esc leaves, and it follows the footswitch.
- **Tags, star ratings and search by model in the Library.** Rate presets on this computer, tag them, and filter the list by name, tag, a model in the chain or stars (`plexi clean stars:4`).
- **Split just a part of a song** (#39, by [@carlosadrianosousa](https://github.com/carlosadrianosousa)). Before the split, the Stems tab shows the song's waveform: drag across it to pick a riff or a solo (at least 5 s), preview it with *Play the part*, and only that part is split, so it is faster, uses less memory, and Tone Match reads that one tone instead of the whole song's average. The summary names the part, and *Choose another part…* goes back to the picker without reloading the song. With no part chosen nothing changes.
- **Randomize and Morph.** The shuffle button on the Rig nudges every knob by a subtle, medium or wild amount (levels and switches stay put), or morphs the sound toward another preset with a slider (blocks that run the same model blend, the others stay). Both land in the undo history.

### Changed
- **Roboto for headings and Open Sans for the rest of the interface** (it was Inter). Both fonts ship with the app, so nothing is downloaded.

### Fixed
- **The IR match recorder works in packaged builds** (#38, by [@carlosadrianosousa](https://github.com/carlosadrianosousa)). The recorder's worklet was small enough for Vite to inline as a `data:` URL, which the app's Content Security Policy refuses to run, so *Match the cabinet with an IR* failed with "Unable to load a worklet's module". It is now always its own file.
- **Searching Tones no longer crashes on a result without sizes** (#37, by [@carlosadrianosousa](https://github.com/carlosadrianosousa)). TONE3000 sometimes returns a tone without `sizes`, which threw a `TypeError` in the grid and in the "compatible only" filter.
- **The TONE3000 App key setting now explains itself.** The old text said to leave the key empty to use the one the build came with; it now says where to get a key and that changing it signs you out.

## [0.8.1] - 2026-10-21

### Fixed
- **The GP-150, GP-180, GP-200LT and GP-200JR are no longer read-only.** 0.8.0 announced full support, but the app still refused to change their memory on a real unit ("hasn't been tested on one"): presets, names, restores, imports, pedal settings, the Global EQ, SnapTone and User IR uploads were locked. They now write like the GP-5, GP-50 and GP-200. The GP-50 extras and the GP-200 family's Global EQ write stay behind *Settings › Experimental pedal commands*, as the README says.

## [0.8.0] - 2026-10-20

### Added
- **Choose the stem separation model and quality.** The Stem Splitter used to run only Demucs `htdemucs_6s`. It now offers three models: *Standard* (htdemucs_6s, six stems, 285 MB, the default; on the graphics card when it can run it), *Fine-tuned* (the htdemucs_ft bag, four stems with the cleanest vocals, drums and bass, no guitar, 662 MB) and *Best* (htdemucs_ft's drums, bass and vocals with htdemucs_6s's guitar, piano and other, six stems, 782 MB). The fine-tuned files run on the processor only: their export has an op the WebGPU runtime can't place. Splits with them take several minutes. A fine-tuned split has no guitar, so Tone match asks you to split again with a six-stem model. There are three quality presets: *Fast*, *Balanced* (half-overlapping chunks, two averaged shifts, about 3× the time) and *Max* (four shifts, about 6×). Pick them before the split or from *Split again…* on the mixer. The choice is remembered, and the mixer says which model and quality made the stems. The picker shows which models are downloaded, downloads a model's missing files (an interrupted download picks up where it stopped) and deletes a model's files to free disk space.
- **Tone Match builds a SnapTone from your captures.** A new card under Tone match ranks the amp and pedal NAM captures you have downloaded from TONE3000 (or pick one there from the card) against the song's guitar. Each capture plays the guitar part of Valeton's test signal; one without a cab goes through a cab IR designed for this song from its own output, so no recording is needed. The card ranks them by how well their gain and tone match the song's guitar, and says why. *Build the SnapTone* converts the one you choose with that IR inside (GP-5 family). On the GP-200 family it converts the capture alone and offers the IR for a User IR slot. It then waits at the Tones Write step: nothing goes to the pedal until you press Write. The IR can also be saved as a WAV. The ranking is an estimate: the song's mix and the test signal's level move the gain reading, and each capture is heard at the one setting it was captured at.
- **Search TONE3000 from the app.** Tones has a new *Search* tab: type an amp, pedal or artist and narrow the results by gear, NAM architecture, sort order and the format toggle. The search runs in the main process (the query is cleaned and capped, results are cached for ten minutes and a refused request never signs you out); a newer search wins over an older one, and when a search fails it offers the embedded *Browse TONE3000* flow.
- **Tone match refines the amp and the EQ.** A ranked capture is refined offline in the worker: a texture loss and CMA-ES tune the amp's drive and an EQ against the song's guitar, and the proposal now carries that EQ.
- **What's new.** A carousel with screenshots opens once after an update (desktop, and not on a first launch) and from *Help › What's new* and the command palette.
- **The board fits the window, with zoom.** 100% now means *fit*: the pedals are sized from the free space of the board and their real proportions, so a whole GP-200 board fits at 1280×720 and up; below that it crops and scrolls. A map-style bar beside the board zooms from 70% to 200% (also Ctrl + wheel) and remembers the setting. A loupe shows the knob you turn, magnified with its value above it; faders show none.
- **Pedals, amps and cabs that look like the real ones.** About 150 effect models have their own look after the pedal they model: colour, proportions, typeface, jewel LED, footswitch cover, wah treadle and so on (Boss compacts, Tube Screamer, MXR, Rat, Fuzz Face, Cry Baby, graphic EQs, reverbs, delays …). Amp heads follow Marshall, Orange, Mesa, Peavey, Diezel, Vox, Fender and others, with tolex, grille cloth, faceplates and knobs with a printed scale; the cab is a 4x12 stack dressed like its amp. Pedals are joined by patch cables, the board and stage have metal, fabric and wood, and the board scrolls with a brushed-metal slider.
- **Choose the model before the first split.** Opening a song no longer splits it at once: the model and quality choice comes first.

### Changed
- Page titles are one size (32 px) on every screen; Library, Tones, Device, Song, the title bar and the What's new dialog fit narrow and short windows better (icon-only toolbar, wrapping headers, split bar under the model list, tab bar that keeps its tabs).
- Empty states start at the top of their pane, unread Library slots show a dash instead of "Not read yet" 60 times, and empty Tones slots recede.
- Gear drawings no longer use SVG filters or blend modes (grain and metal are pre-rendered images) and the model picker draws its thumbnails only once, so long lists scroll smoothly.
- **Every supported pedal is fully supported.** The GP-150, GP-180, GP-200, GP-200LT and GP-200JR are no longer marked experimental or read-only: Tone Studio reads, writes, backs up, restores, imports, exports and uploads SnapTones and User IRs on all of them.

### Fixed
- **A pedal with one knob has it in the middle, and knobs stay inside a pedal's panel.**
- **A WebGPU device loss in the middle of a split no longer fails the split.** The chunk that failed runs again on WebAssembly and the rest of the split goes on the processor; the session log records it.

## [0.7.2] - 2026-10-15

### Fixed
- **A GP-200LT that doesn't answer User IR name reads connects.** A GP-200LT on firmware 1.6.0 answered the identity query, the settings and the drum state, but never *Read User IR name 1*, so every connection stopped after four tries with "The pedal answered but not like a GP-200LT". Drum state, User IR names, drum style names and SnapTone names are now optional when connecting a GP-200: when the pedal doesn't answer the first entry of a list, Tone Studio stops asking for that list, notes it in the session log ("No reply to User IR names: Tone Studio goes on without it") and goes on reading the presets. The simulator can play such a pedal (`MockGp200` option `silentQueries`, virtual port `--silent 0x1009`).
- **Slots the pedal didn't list are never treated as empty.** User IR (or SnapTone) slots of such a pedal keep their default names ("User IR 1" …) but show *contents unknown* in the slot pickers and on Tones: Tones proposes none of them for a new file, and writing to one shows the same *Replace* warning as an occupied slot. A slot written since then shows the file's name.
- **An upload the pedal confirmed no longer fails afterwards.** When the GP-200 confirms a User IR or SnapTone upload but doesn't answer the name read that follows, the write counts as done (the log notes the skipped read) instead of reporting a timeout. A refused upload still fails.
- "Not like a GP-200" (or GP-5) is only said when no reply identified the pedal. A pedal that identified itself and then stops answering a preset read is reported as "The GP-200LT stopped answering while Tone Studio read it", with the step that failed.

## [0.7.1] - 2026-10-12

### Fixed
- **A GP-200 connects.** Tone Studio waited for the pedal to answer *Read pedal mode* (SOFTWARE_STATE), which a GP-200 in normal mode never does, so every connection stopped after four tries with "GP-200 port found, but it doesn't answer". USB captures of Valeton's GP-200 editor ([phash/gp200editor](https://github.com/phash/gp200editor)) show the pedal names itself in its reply to the identity query. Tone Studio now takes the model from that reply, treats an answer to *Read pedal mode* only as firmware update mode, and resends both together when the pedal says nothing. The simulator no longer answers *Read pedal mode* in normal mode either.
- A connection that fails after the pedal sent anything at all, even a reply nobody waited for, is reported as "A port answered, but not like a GP-200" instead of a silent port held by another app.
- **Splitting a song into stems (and Tone Match) no longer looks stuck when the graphics card can't run the model.** The processor fallback ran on a single thread, about 20 s per 7.8 s chunk, with the bar at 0 % until the first chunk was done; on a laptop a song took tens of minutes. The app window is now cross-origin isolated (COOP/COEP), so the fallback uses up to 8 threads: about 4× faster in our tests. The progress card says whether the model is still starting, or which of the graphics card or the processor runs the split. The session log records the backend, why WebGPU wasn't used, and how long the start and each split took.

## [0.7.0] - 2026-10-12

### Added
- **Valeton GP-150 and GP-180 support.** Tone Studio connects to a GP-150 or GP-180 (told apart by the MIDI port name; USB ids `0186` and `0188`) and runs every screen on it:
  - *Rig*: all 12 modules (PRE, WAH, DST, NS, AMP, NR, CAB, EQ, MOD, DLY, RVB, VOL) in any order; models and knob ranges come built in; footswitches A and B per preset (A, B and C on the GP-180); tempo and volume sent live.
  - *Library*: 200 slots labelled `001` to `200`, 15-character names, *Reset to init patch*. `.prst` files are 1128 bytes, the same file as the GP-180's.
  - *Tones*: 100 SnapTone slots (50–99 yours) and 20 User IR slots, written over USB.
  - *Device*: the pedal settings, the Global EQ and its switch. The MIDI monitor decodes its messages.
  - Tone Match and the simulator (`?mock=gp150`, `?mock=gp180`, *Device › Simulate*).

  The protocol, preset file and effect list come from USB captures of a GP-180, published by [Valeton-GP180-Rev-Eng](https://github.com/majabojarska/Valeton-GP180-Rev-Eng) (GPL-3.0); the GP-150 speaks the same protocol. The effect list is generated by `app/scripts/gp150-catalog-from-gp180-re.mjs`. Neither model has been tested by this project yet, so Tone Studio doesn't write to their memory (presets, names, settings, Global EQ, uploads). Reading, backups and live edits work.
- **Your own NAM captures from Tones.** *Tones › Add NAM from disk…* (or a `.nam` opened or dropped while Tones is showing) turns a capture on your computer into a SnapTone and writes it to the user slot you pick: Tone Studio checks the file (A1 or A2), proposes a name from the capture's own metadata and the first empty slot, and offers a cab IR on the GP-5 and GP-50. Nothing is linked to TONE3000, and nothing changes on the pedal until you press Write.

### Known limitations
- GP-150 and GP-180: the expression pedal and knob 1–3 assignments of a preset are kept but can't be edited, and NAM files can't be uploaded. The checksum in their `.prst` files is cleared when Tone Studio changes a preset, which the pedal is reported to accept. External footswitch functions other than *Patch +* and *Patch −* show by number. The GP-150's USB id comes from driver databases, not from a unit.

## [0.6.0] - 2026-10-12

### Added
- **Session log.** Tone Studio logs every connection step, connection and request error, change in what the host sees (USB, driver, interfaces, Valeton apps), long job, and every MIDI message with its decoded text and all bytes in hex. It doesn't depend on the MIDI monitor being on. The desktop app writes it to `logs/` in its data folder: 4 MB files, the newest 20 MB kept. The browser build keeps it in memory for the tab. *Device › Diagnostics › Session log* saves it as one file (*Save log*) or opens the folder. The diagnostic report says where it is. The log includes the presets read from and written to the pedal.
- **Tone Match on the GP-200, GP-200LT and GP-200JR.** The proposal picks the same amps, drive, EQ, delays and reverbs from the GP-200 effect list, switches WAH off and leaves the VOL pedal alone; the audition plays it through live edits and the IR match records the pedal's USB audio, as on the GP-5 family. The cabinet comes from the amp's Auto CAB Match when an imported list has it, else from a matching GP-200 cab by name. Not tried on a real GP-200 yet.

### Fixed
- **GP-200 connection diagnostics on Windows.** The *Driver* row shows the driver Windows bound to the GP-200's MIDI interface (MI_03), or the USB MIDI 2.0 fault, instead of a false "No driver is bound". A driver other than *USB Audio Device* (such as Valeton's ASIO driver) is a warning. Models whose MIDI interface isn't measured (GP-200LT, GP-200JR) are found by USB class, and say "Couldn't tell" rather than warn when that fails.
- **Valeton's GP-200 editor is detected.** When `GP-200.exe` (or `GP-200.app`) runs, the header, *Exclusive access* row and banners say it holds the port. Texts for a GP-200 never ask to close Valeton Suite.
- A silent port on the USB MIDI 2.0 driver opens the driver guide. Otherwise the note lists what can hold the port on Windows, browsers with a MIDI page included; the browser build also points at `chrome://flags/#use-winrt-midi-api`.
- The Windows 11 guide covers Valeton's ASIO driver and ends with a restart when the old driver sticks.

### Changed
- The diagnostic report lists the USB interfaces of Valeton devices (driver, name, MIDI class) and which Valeton apps run.
- **The GP-200 effect list is built in.** Effect names and knob ranges for the GP-200, GP-200LT and GP-200JR come with the app, so blocks show their models and knobs as soon as the pedal connects. Importing `algorithm.xml` from Valeton's GP-200 editor is now optional: it adds units, Auto CAB Match and exact menu values, and *Use the built-in list* goes back. The simulator's generated presets use the list's models and defaults.
- **Tone Studio is licensed under GPL-3.0.** The built-in list is generated from [kabir0st/gp200-studio](https://github.com/kabir0st/gp200-studio) (GPL-3.0) by `app/scripts/gp200-catalog-from-studio.mjs`.

### Known limitations
- The built-in GP-200 list has no units, no Auto CAB Match and plain 0, 1, 2… menu values (the Empire OD *Mode* may need the imported list to send the right value). Drives and boosts are listed in both PRE and DST, and Auto Swell, Hold and Freeze in both PRE and MOD; Hammy only in PRE.

## [0.5.0] - 2026-10-11

### Added
- **Valeton GP-50 support.** Tone Studio recognises the connected model by itself (from the size of the preset it reads) and works the same on a GP-50 as on a GP-5: live editing, the library, backups and restore, SnapTones and User IRs over USB. A GP-50 has 552-byte presets, sent in 29 frames.
- **The GP-50's own effects.** On a GP-50 the model picker offers PRE AC Sim, PRE Cry Wah and the CAB AC (Dreadnought) cabinet, and delay and modulation pedals show their *Sync* switch. A GP-5 doesn't show them.
- **Presets across models.** A GP-5 preset written to a GP-50 is converted without loss. A GP-50 preset written or restored to a GP-5 loses its GP-50-only models, and the confirmation lists them first. Restore accepts backups of either model.
- **Valeton GP-200, GP-200LT and GP-200JR support.** Tone Studio connects to the GP-200 family (a GP-200R or GP-200X reports as a GP-200) and runs every screen on it:
  - *Rig*: a flat chain where every block moves, the FX loop's send and return too; CTRL 1–8 assignments per preset; patch settings (EXP 1A/1B/2, Quick Access 1–3, pan, FX loop, drum style, author, note); tempo 40–250 BPM with tap, sent to the pedal live.
  - *Library*: 256 slots (255 on the JR) labelled like the pedal, `01-A` to `64-D`, with 16-character names and *Reset to init patch*. `.prst` files are 1224 bytes; 1176-byte files from older editors open too.
  - *Tones*: 10 SnapTone slots (0–4 play in AMP, 5–9 in DST) and 20 User IR slots of 1024 samples, written over USB.
  - *Device*: the pedal settings of each model and the Global EQ. The MIDI monitor decodes the family's messages.
- **GP-200 effect list.** Valeton's effect names and knob ranges can't ship with Tone Studio. *Device › GP-200 effect list* reads `algorithm.xml` from your GP-200 editor (*Find automatically* in the desktop app, or *Choose file…*) and keeps it on your computer. Without it, effects show as numbers and their knobs can't be edited.
- **Experimental pedal commands.** *Settings › Experimental pedal commands* turns on commands known only from Valeton's software, not yet tried on a real pedal: on a GP-50, EXP settings, live tempo, footswitch and chain changes, reading a slot without selecting it, and deleting, copying and moving presets inside the pedal; on the GP-200 family, the Global EQ. It is off by default; the simulator always has them.
- **Simulated pedals.** *Device › Simulate* offers every supported model, and the browser build opens them with `?mock=gp50`, `?mock=gp200`, `?mock=gp200lt` and `?mock=gp200jr`.
- **A cab IR inside a SnapTone.** When a NAM capture becomes a SnapTone on a GP-5 or GP-50 (Tones or the capture editor), you can pick a cab IR: a downloaded TONE3000 IR or a WAV file. Tone Studio plays the capture through the IR before measuring it, at the dry capture's level, so amp-only captures sound complete where an engaged SnapTone bypasses CAB. Captures that already include the cab (TONE3000 *Amp + cab*, or the file's gear type *Amp + cab* / *Pedal + amp + cab*) offer no cab IR, and neither does the GP-200 family, where CAB keeps playing after the SnapTone.

### Changed
- Texts name the connected pedal (GP-5, GP-50 or a GP-200 model) instead of always saying GP-5. Backups go into `<model>-YYYY-MM-DD` folders (`gp50-…`, `gp200-…`) titled after the model; `backup.json` records it. Diagnostic reports are saved as `valeton-diagnostics-*.txt`.
- SnapTone and User IR links of a tone remember which model they were made on, and the Tones screen only treats a link as "on your pedal" when the model matches.
- The README is rewritten for every supported model: a section on the GP-200 family, a support table for the GP-5, GP-50, GP-200 family and GP-150 (not supported), install notes and the simulators.

### Known limitations
- The GP-50 path hasn't been tried on a real GP-50 by this project yet. Reading, writing and Program Change select on a GP-50 come from drewmerc302/valeton-gp50, which tested them on hardware. Live edits, SnapTone and User IR uploads use the protocol the two pedals share; Valeton Suite 2.1.0's own code sends a GP-50 the same bytes.
- No GP-200, GP-200LT or GP-200JR has been tried by this project yet. The GP-200 family's protocol comes from Valeton's GP-200 editor (static analysis of version 1.8.0); the LT and JR are known only from its code.
- The GP-200LT and GP-200JR are read-only on a real unit until one has been tested: Tone Studio reads them, backs them up and plays live edits, but doesn't write presets, restore, change settings or upload SnapTones and IRs. Whether they have SnapTone slots isn't known yet.
- The GP-200 Global EQ isn't read from the pedal: the panel shows what the pedal reports while connected, over the editor's factory values.
- Tone Match isn't available on the GP-200 family: it proposes presets from the GP-5 and GP-50 effects.

## [0.4.0] - 2026-10-10

### Added
- **In-app updates.** When Tone Studio starts and finds a newer release on GitHub, it asks whether to download and install it. On Windows and with the AppImage, *Download and install* fetches the update, checks it against the SHA-512 published with the release, and restarts into the new version. The progress shows in the dialog, and *Hide* lets you keep working while it downloads. On macOS and with the `.deb`, the dialog offers the release page instead.
- **Safe restarts.** The app never restarts for an update while it is writing to or backing up the GP-5. If the preset has unsaved changes, it asks first. *Later* or *Install when I quit* installs a downloaded update the next time you close the app.
- **Update controls.** *Help › Check for updates…*, the command palette and the About dialog check right away. *Settings › About* shows the version and the update status. It also has *Check for updates automatically* (on by default: at launch and every six hours). Nothing is downloaded until you agree.

### Changed
- Releases also publish `latest.yml`, `latest-linux.yml` and the installer blockmaps, which the app updates from. Each release is created as a draft and only published once every file is uploaded. The workflow stops if the update files are missing or name another version.

### Known limitations
- 0.4.0 is the first version that can update itself. To get it, download it from the Releases page; from 0.4.0 on, the app offers new versions by itself.
- macOS builds aren't signed yet, so macOS can't install updates in place. The app opens the release page instead.

## [0.3.0] - 2026-10-10

### Added
- **User IRs over USB.** Tone Studio writes cab IRs straight to the GP-5's 20 User IR slots, without Valeton Suite, on Windows, macOS and Linux. It works for IR tones from TONE3000, for a `.wav` you drop on the window or open, and for the IR made by Tone Match. The WAV is prepared the way Suite does it: first channel, resampled to 44.1 kHz, 24-bit, first 512 samples (11.6 ms, all the GP-5 keeps). Before you write to an occupied slot, the app shows what you'll replace.
- **TONE3000 app key in Settings.** Enter your publishable key under *Settings › TONE3000 account*. If you change it, the app signs you out. With no key set, Tones links to Settings.
- **Tone Match is easier to find.** It's in the command palette (*Tone match*, *Split a song into stems*), and after a split the stems view shows a *Match the guitar tone* button. The analysis starts as soon as the split finishes.

### Changed
- *Sign in to TONE3000* now signs you in and comes straight back; you no longer have to pick a tone first. *Browse TONE3000* still opens the tone picker.
- Tones opens on the *Trending* list.
- User IR slots are numbered 1–20 everywhere, like on the pedal and in the Rig.
- The Song screen remembers whether you were on Stems or Tone match.
- *Settings › Valeton Suite* is only used to find the SnapTone test signal and for firmware updates, and it's hidden on Linux.
- Builds made locally with `npm run dist` include Valeton's SnapTone test signal when it's in the git-ignored fixtures folder. Published builds still ask for the file once.

### Removed
- The Valeton Suite hand-off for IRs: the *Ready for Valeton Suite* folder, *Open Valeton Suite* and linking the slot after Suite.

### Known limitations
- Overwriting a User IR slot that already holds an IR hasn't been tested on a GP-5 yet. The pedal can't send an IR back, so keep the WAV of anything you replace.

## [0.2.0] - 2026-10-10

### Added
- NAM A2 captures become GP-5 SnapTones (bit-exact with Valeton Suite's renderer).
- Song screen: splits a song into six stems on your computer, and Tone Match proposes a GP-5 preset and a matching IR from the guitar stem.

## [0.1.0] - 2026-10-10

### Added
- Editor and librarian for the Valeton GP-5: Rig, Library, Tones, Device and Settings.
- NAM A1 captures become SnapTones in the app and are written to the pedal over USB (no Valeton Suite).
- TONE3000 sign-in, tone lists and downloads.
- Release builds for macOS (`.dmg`), Windows (NSIS) and Linux (AppImage, `.deb`).

[0.9.0]: https://github.com/EduardTheThird/VLTN-Tone-Studio/releases/tag/v0.9.0
[0.8.1]: https://github.com/grzmol/VLTN-Tone-Studio/compare/v0.8.0...v0.8.1
[0.8.0]: https://github.com/grzmol/VLTN-Tone-Studio/compare/v0.7.2...v0.8.0
[0.7.2]: https://github.com/grzmol/VLTN-Tone-Studio/compare/v0.7.1...v0.7.2
[0.7.1]: https://github.com/grzmol/VLTN-Tone-Studio/compare/v0.7.0...v0.7.1
[0.7.0]: https://github.com/grzmol/VLTN-Tone-Studio/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/grzmol/VLTN-Tone-Studio/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/grzmol/VLTN-Tone-Studio/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/grzmol/VLTN-Tone-Studio/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/grzmol/VLTN-Tone-Studio/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/grzmol/VLTN-Tone-Studio/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/grzmol/VLTN-Tone-Studio/releases/tag/v0.1.0
