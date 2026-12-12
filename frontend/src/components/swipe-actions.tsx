"use client";

import {
  animate,
  motion,
  useDragControls,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from "motion/react";
import { useEffect, useRef, useState } from "react";

import { useIsDesktop } from "@/hooks/use-media-query";
import { haptic } from "@/lib/haptics";
import { isTap, rightThreshold, swipeOutcome } from "@/lib/swipe";
import { cn } from "@/lib/utils";

type Icon = React.ComponentType<{ className?: string }>;
export type SwipeAction = { label: string; icon: Icon; onAction: () => void };

const BUTTON_W = 84;
/** The tray reaches under the card's rounded corners (no gap shows). */
const TUCK = 16;
const HINT_KEY = "organizy:swipe-hint";
/** One row per app run may play the hint; it plays once per device. */
let hintClaimed = false;

/**
 * Decision 29, phone only: swipe the card right for `right` (done), left to
 * reveal `left` (pin to today, move). Every action also exists on the card,
 * in its panel or its menu; the swipe is a shortcut. Vertical scrolling is
 * untouched (touch-action: pan-y, direction lock) and a swipe never counts as
 * a tap. Desktop renders the same tree with dragging off.
 */
export function SwipeActions({
  children,
  right,
  left = [],
  className,
}: {
  children: React.ReactNode;
  right?: SwipeAction;
  left?: SwipeAction[];
  className?: string;
}) {
  const isDesktop = useIsDesktop();
  const enabled = !isDesktop && (!!right || left.length > 0);
  const reduce = useReducedMotion();
  const box = useRef<HTMLDivElement>(null);
  const x = useMotionValue(0);
  const controls = useDragControls();
  const [open, setOpen] = useState(false);
  // Clip only while the card moves: at rest it keeps its shadow.
  const [active, setActive] = useState(false);
  const [armed, setArmed] = useState(false);
  const moved = useRef(false);
  // The action button a finger went down on (see the buttons below).
  const pressed = useRef<{
    label: string;
    x: number;
    y: number;
    t: number;
  } | null>(null);
  const firedAt = useRef(0);
  const vertical = useRef(false);
  const revealW = left.length * BUTTON_W;
  const rightCue = useTransform(x, [0, 120], [0, 1]);
  const leftCue = useTransform(x, [-revealW, 0], [1, 0]);

  const go = (to: number) => {
    const done = animate(
      x,
      to,
      reduce
        ? { duration: 0 }
        : { type: "spring", stiffness: 500, damping: 40 },
    );
    if (to === 0) void done.then(() => setActive(false));
    return done;
  };
  const close = () => {
    setOpen(false);
    void go(0);
  };

  // An open row closes on any touch outside it.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) close();
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Discoverability: the first swipeable row peeks its actions once per device.
  useEffect(() => {
    if (!enabled || reduce || left.length === 0 || hintClaimed) return;
    try {
      if (localStorage.getItem(HINT_KEY)) return;
    } catch {
      return;
    }
    // Claimed when it plays (not on mount): a remount, e.g. StrictMode's,
    // must not cancel it for good. The first row whose timer fires wins.
    const t = window.setTimeout(async () => {
      if (hintClaimed) return;
      hintClaimed = true;
      try {
        localStorage.setItem(HINT_KEY, "1");
      } catch {}
      setActive(true);
      await animate(x, -56, { type: "spring", stiffness: 300, damping: 26 });
      await new Promise((r) => setTimeout(r, 350));
      await go(0);
    }, 1200);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);

  const width = () => box.current?.offsetWidth ?? 360;

  return (
    <div
      ref={box}
      className={cn(
        "relative isolate rounded-card",
        active && "overflow-hidden",
        className,
      )}
    >
      {enabled && right && (
        <motion.div
          key="right"
          aria-hidden
          style={{ opacity: rightCue }}
          className="absolute inset-0 -z-10 flex items-center gap-2 rounded-card bg-success px-5 text-body font-semibold text-success-fg"
        >
          <right.icon
            className={cn(
              "size-5 transition-transform duration-150",
              armed && "scale-125",
            )}
          />
          {right.label}
        </motion.div>
      )}
      {enabled && left.length > 0 && (
        <motion.div
          key="left"
          style={{ opacity: leftCue, paddingLeft: TUCK }}
          className="absolute inset-y-0 right-0 -z-10 flex rounded-r-card bg-primary"
          aria-hidden={!open}
        >
          {left.map((a, i) => (
            <button
              key={a.label}
              type="button"
              tabIndex={open ? 0 : -1}
              // Right after a swipe, Chrome can take the next quick tap as
              // "stop the fling" and never send a click. So a finger acts on
              // lift (down and up on this button); click stays for mouse and
              // keyboard, and never runs the action a second time.
              onPointerDown={(e) => {
                pressed.current =
                  e.pointerType === "mouse"
                    ? null
                    : {
                        label: a.label,
                        x: e.clientX,
                        y: e.clientY,
                        t: e.timeStamp,
                      };
              }}
              onPointerUp={(e) => {
                const down = pressed.current;
                pressed.current = null;
                if (e.pointerType === "mouse" || down?.label !== a.label)
                  return;
                if (
                  !isTap(down, { x: e.clientX, y: e.clientY, t: e.timeStamp })
                )
                  return;
                firedAt.current = Date.now();
                close();
                a.onAction();
              }}
              onPointerCancel={() => (pressed.current = null)}
              onClick={() => {
                if (Date.now() - firedAt.current < 800) return;
                close();
                a.onAction();
              }}
              style={{ width: BUTTON_W }}
              className={cn(
                "flex h-full flex-col items-center justify-center gap-1 px-1 text-center text-micro leading-tight font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset",
                i === 0
                  ? "bg-primary text-primary-fg"
                  : "bg-primary-soft text-primary-soft-fg",
                i === left.length - 1 && "rounded-r-card",
              )}
            >
              <a.icon className="size-5" />
              {a.label}
            </button>
          ))}
        </motion.div>
      )}
      <motion.div
        key="card"
        drag={enabled ? "x" : false}
        dragControls={controls}
        dragListener={false}
        dragDirectionLock
        dragMomentum={false}
        dragElastic={{ left: 0.08, right: right ? 0.5 : 0 }}
        dragConstraints={{ left: -revealW, right: 0 }}
        style={{ x, touchAction: enabled ? "pan-y" : undefined }}
        onPointerDown={(e) => {
          moved.current = false;
          vertical.current = false;
          if (!enabled) return;
          // A drag handle (reorder) or anything marked data-no-swipe keeps its gesture.
          if ((e.target as Element).closest("[data-no-swipe]")) return;
          controls.start(e);
        }}
        onDirectionLock={(axis) => {
          vertical.current = axis === "y";
        }}
        onDragStart={() => {
          moved.current = true;
          setActive(true);
          setArmed(false);
        }}
        onDrag={(_e, info) => {
          // One tick (and a bigger icon) when letting go would now do the right action.
          const past =
            !!right &&
            !open &&
            !vertical.current &&
            info.offset.x >= rightThreshold(width());
          if (past !== armed) {
            setArmed(past);
            if (past) haptic(8);
          }
        }}
        onDragEnd={(_e, info) => {
          setArmed(false);
          const outcome = swipeOutcome(info.offset.x, info.velocity.x, {
            width: width(),
            canRight: !!right,
            canOpen: left.length > 0,
            open,
            vertical: vertical.current,
          });
          if (outcome === "right" && right) {
            close();
            haptic();
            right.onAction();
          } else if (outcome === "open") {
            setOpen(true);
            void go(-revealW);
          } else close();
        }}
        // A swipe isn't a tap; a tap on an open row just closes it.
        onClickCapture={(e) => {
          if (moved.current || open) {
            e.preventDefault();
            e.stopPropagation();
            if (open && !moved.current) close();
          }
          moved.current = false;
        }}
        className="relative"
      >
        {children}
      </motion.div>
    </div>
  );
}
