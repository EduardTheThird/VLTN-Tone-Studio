import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DRUM_PATTERNS, type DrumPattern } from "@/song/band/arrangement";

import { DRUM_PATTERN_LABELS } from "./band-labels";

export function DrumPatternPicker({
  label,
  value,
  inherited = false,
  disabled = false,
  hasOriginalDrums = true,
  onChange,
}: {
  label: string;
  value: DrumPattern | undefined;
  inherited?: boolean;
  disabled?: boolean;
  hasOriginalDrums?: boolean;
  onChange(value: DrumPattern | undefined): void;
}) {
  return (
    <label className="flex items-center justify-between gap-2 text-sm">
      Pattern
      <Select
        value={value ?? "song"}
        disabled={disabled}
        onValueChange={(value) => onChange(value === "song" ? undefined : value as DrumPattern)}
      >
        <SelectTrigger size="sm" aria-label={label}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {inherited && <SelectItem value="song">Song setting</SelectItem>}
          {DRUM_PATTERNS.map((pattern) => (
            <SelectItem key={pattern} value={pattern} disabled={!hasOriginalDrums && (pattern === "original" || pattern === "performance")}>
              {DRUM_PATTERN_LABELS[pattern]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </label>
  );
}
