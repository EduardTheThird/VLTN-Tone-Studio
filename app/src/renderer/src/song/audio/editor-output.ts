import { useOutputSettings } from "./output-settings";

/**
 * A short-lived AudioContext for editor previews (band previews, style auditions, rhythm previews) on the saved Main output, so a
 * preview plays where the song plays (the PA or interface feed) and not on whatever the system default happens to be. A device that
 * cannot be opened leaves the context on the system default: a preview is never worth an error.
 */
export function editorAudioContext(): AudioContext {
  const { deviceId } = useOutputSettings.getState().config;
  if (deviceId) {
    try {
      return new AudioContext({ sinkId: deviceId } as AudioContextOptions);
    } catch {
      /* Not available here: fall through to the default output. */
    }
  }
  return new AudioContext();
}
