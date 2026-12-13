import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { FollowerGate, STOP_SECOND_PRESS_MS } from "@/song/performance/band-control";

/**
 * A button for something that must not happen by accident, such as stopping the song on stage. It acts after a hold of 0.6 s (the button fills
 * while it is held), or on a second press within 0.6 s of the first, by the same rule as a band follower's stop. A first press only arms it.
 */
export function HoldButton({
  children,
  armedLabel,
  onConfirm,
  className,
  tone = "danger",
  disabled,
}: {
  children: ReactNode;
  armedLabel: string;
  onConfirm: () => void;
  className?: string;
  /** Danger for Stop and Panic; neutral for an action that is ordinary once confirmed, such as Pause */
  tone?: "danger" | "neutral";
  disabled?: boolean;
}) {
  const gate = useRef(new FollowerGate());
  const [armed, setArmed] = useState(false);
  const [holding, setHolding] = useState(false);
  const hold = useRef<ReturnType<typeof setTimeout>>(undefined);
  const disarm = useRef<ReturnType<typeof setTimeout>>(undefined);
  const held = useRef(false);

  useEffect(
    () => () => {
      clearTimeout(hold.current);
      clearTimeout(disarm.current);
    },
    [],
  );

  const release = () => {
    clearTimeout(hold.current);
    setHolding(false);
  };
  const pressDown = () => {
    held.current = false;
    setHolding(true);
    hold.current = setTimeout(() => {
      held.current = true;
      setHolding(false);
      setArmed(false);
      onConfirm();
    }, STOP_SECOND_PRESS_MS);
  };
  const click = () => {
    // The click that ends a completed hold is not a second press.
    if (held.current) {
      held.current = false;
      return;
    }
    clearTimeout(disarm.current);
    if (gate.current.take("transport.stop").kind === "run") {
      setArmed(false);
      onConfirm();
      return;
    }
    setArmed(true);
    disarm.current = setTimeout(() => setArmed(false), STOP_SECOND_PRESS_MS);
  };

  return (
    <Button
      variant="outline"
      data-armed={armed || undefined}
      data-holding={holding || undefined}
      disabled={disabled}
      className={`relative min-h-14 overflow-hidden text-lg font-semibold shadow-[0_0_0_2px_currentColor] hover:shadow-[0_0_0_2px_currentColor] ${armed ? "text-led-warn" : tone === "danger" ? "text-led-fault" : ""} ${className ?? ""}`}
      onPointerDown={pressDown}
      onPointerUp={release}
      onPointerLeave={release}
      onPointerCancel={release}
      onClick={click}
    >
      {/* The button fills from the left while it is held; it acts when the fill reaches the right edge. */}
      <span
        aria-hidden
        className="absolute inset-y-0 left-0 bg-current opacity-25"
        style={{ width: holding ? "100%" : "0%", transition: holding ? `width ${STOP_SECOND_PRESS_MS}ms linear` : "none" }}
      />
      <span className="relative flex flex-col items-center leading-tight">
        {armed ? armedLabel : children}
        <span aria-hidden className="text-[11px] font-medium opacity-80">
          {armed ? "or hold" : "hold, or press twice"}
        </span>
      </span>
    </Button>
  );
}
