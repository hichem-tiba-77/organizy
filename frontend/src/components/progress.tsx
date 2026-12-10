import { cn } from "@/lib/utils";

type ProgressProps = {
  value: number;
  /** Done tasks show their bar in the success colour. */
  done?: boolean;
  className?: string;
  label?: string;
};

/** Slim bar in the current space colour (set --space with spaceStyle). */
export function ProgressBar({
  value,
  done,
  className,
  label = "Progress",
}: ProgressProps) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      className={cn(
        "h-1.5 w-full overflow-hidden rounded-full bg-surface-sunken",
        className,
      )}
    >
      <div
        className={cn(
          "h-full rounded-full transition-[width] duration-250 ease-out-soft",
          done ? "bg-success" : "bg-space",
        )}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

/** Ring with the percentage in the middle (space summary cards, space header). */
export function ProgressRing({
  value,
  done,
  size = 48,
  stroke = 5,
  className,
  label = "Progress",
}: ProgressProps & { size?: number; stroke?: number }) {
  const pct = Math.max(0, Math.min(100, value));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      className={cn(
        "relative inline-grid shrink-0 place-items-center",
        className,
      )}
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          className="stroke-surface-sunken"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct / 100)}
          className={cn(
            "transition-[stroke-dashoffset] duration-250 ease-out-soft",
            done ? "stroke-success" : "stroke-space",
          )}
        />
      </svg>
      <span className="absolute text-micro font-semibold tabular-nums">
        {pct}%
      </span>
    </div>
  );
}
