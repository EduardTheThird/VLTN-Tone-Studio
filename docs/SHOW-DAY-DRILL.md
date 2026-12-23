# Show-day failure drill

A 20-minute run-through, before a gig or after an update that touches MIDI or audio, that answers one question: if this breaks tonight, what will I see and what do I do?

Use the set you will play and the whole rig: the pedals on USB or MIDI, the audio interface feeding the PA, and the second screen if you use one. Write each result down as pass or fail with the version you tested.

## Practise without cables first

Performance → Setup → **Rehearse a failure**. Start the drill (it can't start while a set plays), play a song, and stage each fault. The app runs the same handling the real fault uses. Stage mode shows **DRILL** in amber the whole time, so a staged fault is never mistaken for a real one.

| Staged fault | What you should see |
| --- | --- |
| Lose the Main output | Playback pauses. A banner names the output and offers **Continue on …** the output that stands in for it. |
| Lose the MIDI output | Cues disarm and MIDI health records the fault. After 3 seconds the output comes back. During a song, cues stay off and the notice says **Connected. Check pedal before sending.**; between songs the output re-arms if Send cues is remembered for it. |
| Sleep and wake | A playing song pauses and waits for you, with Send cues off, until you choose Continue, Back to the top or Stay paused. A stopped song only reopens MIDI: an armed output re-arms, or the status says to arm it again. |
| Drop late MIDI | The stage strip says MIDI degraded, with 3 late commands dropped. |

End the drill before the set.

## Then the real thing

| # | Do this | Expect within a second or two | Then |
| --- | --- | --- | --- |
| D1 | Unplug the pedal's USB cable mid-song | Audio carries on. Cues disarm and MIDI health shows the fault. | Plug it back in. Cues stay off and the notice asks you to check the pedal; **Send from the next cue** turns them on with no patch recall, and the next cue arrives. |
| D2 | Unplug the audio interface mid-song | Playback pauses. The banner offers **Continue on** the computer's output. | Plug it back in and press Play, or tap Continue if the show must go on. |
| D3 | Close the lid for two minutes, then open it | MIDI is checked on wake. With no song playing, an armed output re-arms, or the status says to arm it again. A playing song pauses with Send cues off and waits for you. No restart. | One click with no song playing. During a song, choose how to go on, then turn Send cues on. |
| D4 | Quit the app's window process from the system's activity monitor mid-set | The window reloads with **Resume at …** | Resume. |
| D5 | Unplug the looper's MIDI input while its rhythm runs | The app is unaffected. | Note how the pedal behaves when the cable returns, and whether it needs a Stop and Start. |
| D6 | Press Panic during a song | Playback pauses, the session's notes get All Notes Off on the channels it owns, and Send cues turns off. A pedal keeps any command it already received, so a looper or a held effect can still sound. Write down what you still hear. | Arm again, then press Play. |
| D7 | Turn off Bluetooth MIDI, if you use it | Cues disarm and MIDI health shows the fault. When the pedal reconnects mid-song, cues stay off and the notice asks you to check the pedal; **Send from the next cue** turns them on with no patch recall. Between songs they re-arm by themselves if Send cues is remembered for it. | Arm again if they stayed off. Test it with Send cues remembered and not remembered. |
| D8 | Unplug the second screen | The audience window moves to the main screen without a gap. | Plug it back in. |

The app never claims a fault was tested on your hardware. Your written results are the record. A queued cue, an open port and a heard change are three different results: write down what you heard.
