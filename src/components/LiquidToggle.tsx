import { motion, useReducedMotion } from "motion/react";

interface LiquidToggleProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  ariaLabel: string;
  accent?: "blue" | "emerald";
}

export function LiquidToggle({
  checked,
  onChange,
  ariaLabel,
  accent = "emerald",
}: LiquidToggleProps) {
  const prefersReducedMotion = useReducedMotion();

  const activeTrackClass =
    accent === "blue"
      ? "bg-[#007AFF] border-transparent"
      : "bg-[#34C759] border-transparent";

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border p-0.5 transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 ${
        checked
          ? activeTrackClass
          : "bg-zinc-200 border-zinc-200/80"
      }`}
    >
      <motion.span
        layout
        transition={
          prefersReducedMotion
            ? { duration: 0.05 }
            : { type: "spring", stiffness: 500, damping: 32, mass: 0.6 }
        }
        className={`pointer-events-none block h-6 w-6 rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.15),0_1px_1px_rgba(0,0,0,0.06)] ${
          checked ? "translate-x-5" : "translate-x-0"
        }`}
      />
    </button>
  );
}

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

interface LiquidSegmentedControlProps<T extends string> {
  options: Array<SegmentedOption<T>>;
  value: T;
  onChange: (next: T) => void;
  layoutId: string;
  ariaLabel: string;
  size?: "sm" | "md";
  isThai?: boolean;
}

export function LiquidSegmentedControl<T extends string>({
  options,
  value,
  onChange,
  layoutId,
  ariaLabel,
  size = "md",
  isThai = false,
}: LiquidSegmentedControlProps<T>) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className="relative inline-flex items-center gap-0.5 rounded-full bg-zinc-200/50 backdrop-blur-md p-1 border border-black/[0.04]"
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            className={`relative z-10 rounded-full transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
              size === "sm"
                ? "px-2.5 py-0.5 text-[11px] min-h-[26px]"
                : "px-3 py-1 text-xs min-h-[30px]"
            } ${isThai ? "font-light" : "font-medium"} ${
              active ? "text-zinc-950 font-semibold" : "text-zinc-600 hover:text-zinc-900"
            }`}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                transition={
                  prefersReducedMotion
                    ? { duration: 0.05 }
                    : { type: "spring", stiffness: 450, damping: 32, mass: 0.7 }
                }
                className="absolute inset-0 -z-10 rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.12),0_1px_1px_rgba(0,0,0,0.04)]"
              />
            )}
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}
