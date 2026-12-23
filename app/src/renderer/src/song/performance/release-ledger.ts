/** A full-frame timecode SysEx: the only timecode message worth sending late, since it is what sets the receiver's position. */
export function isFullFrame(bytes: number[]): boolean {
  return bytes[0] === 240 && bytes[1] === 127 && bytes[2] === 127 && bytes[3] === 1 && bytes[4] === 1;
}

/**
 * What to do with a message that is already past STALE_MS. Note-offs are always sent so notes cannot hang. A late full frame is sent,
 * because it is one message that sets the position. Late quarter frames are dropped, never sent in a burst: the next piece is due a
 * fraction of a frame later and carries the current value.
 */
export function lateAction(bytes: number[]): "send" | "drop" | "ignore" {
  const status = bytes[0] & 240;
  if (bytes[0] === 248) return "ignore";
  if (bytes[0] === 241) return "drop";
  if (isFullFrame(bytes)) return "send";
  if (status === 128 || (status === 144 && bytes[2] === 0)) return "send";
  // All notes off only goes where notes were played (the panic), and it is cleanup, so it is never held back.
  if (status === 176 && bytes[1] === 123 && bytes[2] === 0) return "send";
  return "drop";
}

/** The controller a control change is for, by status (channel) and number. Null for any other message. */
function controllerKey(bytes: readonly number[]): string | null {
  return bytes.length === 3 && (bytes[0] & 240) === 176 ? `${bytes[0]}:${bytes[1]}` : null;
}

/** A controller sent as a 127 press and a 0 release: a momentary pedal switch, the RC-10R start, a hold. */
function pulseKey(bytes: readonly number[]): string | null {
  return bytes[2] === 0 || bytes[2] === 127 ? controllerKey(bytes) : null;
}

/**
 * Decides, at one stage of the MIDI path, whether a message still goes out (spec 216). Every stage that drops late messages (the
 * scheduler worker, its client, the Bluetooth radio) keeps one, so they all make the same call:
 *
 * - on time, everything goes;
 * - late, attacks, fills and old clock are dropped (see `lateAction`), note-offs still go;
 * - the release of a press that went out at this stage always goes, however late, so a momentary command cannot stay held;
 * - the release of a press this stage dropped is dropped too, without counting it as lost, since sending it alone could act;
 * - a zero is no release when the pedal still holds another value from here, as a volume at 100 does: it is an ordinary change and goes.
 */
export class ReleaseLedger {
  /** Presses that went out and are still held, by status and controller */
  private held = new Set<string>();
  /** Presses this stage dropped, whose releases must not go out alone */
  private lost = new Set<string>();
  /** The last value each controller was sent at this stage, which tells a value controller from a switch */
  private values = new Map<string, number>();

  constructor(private readonly staleMs: number) {}

  /** `lateMs` is how far past its due time the message is (zero or less when on time). */
  judge(bytes: readonly number[], lateMs: number): "send" | "drop" | "ignore" {
    const late = lateMs > this.staleMs;
    const key = pulseKey(bytes);
    if (key && bytes[2] === 127) {
      if (late) {
        // A switch that is already held stays held: only this repeat of its press is dropped, and its release still has to go out.
        if (!this.held.has(key)) this.lost.add(key);
        return "drop";
      }
      this.sent(bytes);
      return "send";
    }
    if (key) {
      if (this.lost.delete(key) && !this.values.get(key)) return "ignore";
      if (this.held.has(key)) {
        this.sent(bytes);
        return "send";
      }
    }
    const verdict = late ? lateAction([...bytes]) : "send";
    if (verdict === "send") this.sent(bytes);
    return verdict;
  }

  /** Records a message that goes out whatever `judge` would say, such as a chase, so its press counts as held and its release as done. */
  sent(bytes: readonly number[]): void {
    const key = controllerKey(bytes);
    if (!key) return;
    this.values.set(key, bytes[2]);
    // Any other value is a move of a value controller: it neither presses nor releases.
    if (bytes[2] !== 0 && bytes[2] !== 127) return;
    this.lost.delete(key);
    if (bytes[2] === 127) this.held.add(key);
    else this.held.delete(key);
  }

  /** Whether a press on this controller went out and has not been released here. */
  holds(bytes: readonly number[]): boolean {
    const key = pulseKey(bytes);
    return !!key && this.held.has(key);
  }
}
