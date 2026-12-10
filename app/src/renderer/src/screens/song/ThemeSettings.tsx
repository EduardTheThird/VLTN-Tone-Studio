import { SettingsCard } from "@/components/ui/settings-card";
import { THEME_CHOICES, THEME_LABELS, useTheme } from "@/state/theme";

/** Dark for a dim stage, Daylight for glare (spec 199). Applies to this screen and stage mode; the Rig keeps the dark look. */
export function ThemeSettings() {
  const choice = useTheme((s) => s.choice);
  const theme = useTheme((s) => s.theme);
  return (
    <SettingsCard title="Display" summary={`Theme: ${THEME_LABELS[choice]}`} storageKey="performance-theme" defaultOpen={false}>
      <fieldset className="flex flex-wrap gap-4 text-sm">
        <legend className="mb-2 text-silkscreen-3">Theme for Performance and stage mode</legend>
        {THEME_CHOICES.map((option) => (
          <label key={option} className="flex items-center gap-2">
            <input type="radio" name="performance-theme" value={option} checked={choice === option} onChange={() => useTheme.getState().choose(option)} />
            {THEME_LABELS[option]}
          </label>
        ))}
      </fieldset>
      {choice === "system" && (
        <p className="text-xs text-silkscreen-3">Showing {theme === "daylight" ? "Daylight" : "Dark"}. A change on the computer waits until playback stops.</p>
      )}
    </SettingsCard>
  );
}
