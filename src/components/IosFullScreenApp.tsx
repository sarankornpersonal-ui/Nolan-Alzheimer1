import { useEffect, useRef, useState } from "react";
import {
  motion,
  useDragControls,
  useMotionValue,
  useMotionValueEvent,
  useReducedMotion,
  useTransform,
  type PanInfo,
} from "motion/react";
import { X } from "lucide-react";
import type { SpokenLanguage } from "../types/assistant";

interface IosFullScreenAppProps {
  title: string;
  language: SpokenLanguage;
  icon: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
  variant?: "default" | "ios-settings" | "spotify-dark" | "calendar-light";
  hapticEnabled?: boolean;
  onToggleHaptic?: (enabled: boolean) => void;
  headerLeft?: React.ReactNode;
  headerCenter?: React.ReactNode;
  headerRight?: React.ReactNode;
}

function getViewportHeight(): number {
  if (typeof window === "undefined") return 840;
  return Math.round(window.visualViewport?.height || window.innerHeight || 840);
}

export function IosFullScreenApp({
  title,
  language,
  onClose,
  children,
  variant = "default",
  hapticEnabled,
  headerLeft,
  headerCenter,
  headerRight,
}: IosFullScreenAppProps) {
  const prefersReducedMotion = useReducedMotion();
  const isThai = language === "th";
  const dragControls = useDragControls();
  const dragY = useMotionValue(0);
  const isHapticOn =
    hapticEnabled !== undefined
      ? hapticEnabled
      : typeof window === "undefined"
        ? true
        : (() => {
            try {
              const saved = localStorage.getItem("nolan_haptic_feedback");
              return saved === null ? true : saved === "true";
            } catch {
              return true;
            }
          })();

  // Dynamic viewport height so dragConstraints & resistance feel weighted across all screen sizes
  const [windowHeight, setWindowHeight] = useState<number>(getViewportHeight);
  const [hapticClosing, setHapticClosing] = useState(false);
  const [isPastDismissThreshold, setIsPastDismissThreshold] = useState(false);
  const closeTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleResize = () => setWindowHeight(getViewportHeight());
    window.addEventListener("resize", handleResize, { passive: true });
    window.addEventListener("orientationchange", handleResize, { passive: true });
    window.visualViewport?.addEventListener("resize", handleResize, { passive: true });
    return () => {
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("orientationchange", handleResize);
      window.visualViewport?.removeEventListener("resize", handleResize);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (closeTimeoutRef.current !== null) {
        window.clearTimeout(closeTimeoutRef.current);
      }
    };
  }, []);

  const topDragBound = Math.round(Math.min(Math.max(windowHeight * 0.32, 130), 400));
  const bottomDragBound = Math.round(Math.min(Math.max(windowHeight * 0.42, 170), 480));
  const dismissThreshold = Math.round(Math.min(Math.max(windowHeight * 0.13, 54), 136));
  const dynamicElastic = Number(
    Math.min(0.38, Math.max(0.22, 0.18 + windowHeight / 5200)).toFixed(2)
  );

  useMotionValueEvent(dragY, "change", (latest) => {
    const past = Math.abs(latest) >= dismissThreshold;
    if (past !== isPastDismissThreshold) {
      setIsPastDismissThreshold(past);
    }
  });

  const dragScale = useTransform(
    dragY,
    [-topDragBound, 0, bottomDragBound],
    [0.78, 1, 0.76]
  );
  const dragRadius = useTransform(
    dragY,
    [-topDragBound * 0.7, 0, bottomDragBound * 0.7],
    [48, 0, 48]
  );
  const dragOpacity = useTransform(
    dragY,
    [-topDragBound * 1.15, 0, bottomDragBound * 1.15],
    [0.42, 1, 0.42]
  );

  const triggerTactileClose = () => {
    if (hapticClosing) return;
    setHapticClosing(true);

    if (isHapticOn && typeof window !== "undefined" && "vibrate" in navigator) {
      try {
        navigator.vibrate?.(14);
      } catch {
        // ignore
      }
    }

    if (prefersReducedMotion) {
      onClose();
      return;
    }

    closeTimeoutRef.current = window.setTimeout(() => {
      onClose();
    }, 85);
  };

  const handleDragEnd = (
    _event: MouseEvent | TouchEvent | PointerEvent,
    info: PanInfo
  ) => {
    setIsPastDismissThreshold(false);
    const absOffset = Math.abs(info.offset.y);
    const absVelocity = Math.abs(info.velocity.y);
    const velocityThreshold = Math.round(Math.min(Math.max(windowHeight * 0.48, 320), 460));
    if (absOffset > dismissThreshold || absVelocity > velocityThreshold) {
      triggerTactileClose();
    }
  };

  const containerMaxWidth =
    variant === "ios-settings"
      ? "max-w-xl md:max-w-2xl"
      : variant === "calendar-light"
        ? "max-w-5xl"
        : variant === "spotify-dark"
          ? "max-w-4xl md:max-w-5xl"
          : "max-w-3xl md:max-w-4xl";

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      drag={prefersReducedMotion ? false : "y"}
      dragControls={dragControls}
      dragListener={false}
      dragConstraints={{ top: -topDragBound, bottom: bottomDragBound }}
      dragElastic={dynamicElastic}
      dragTransition={{ bounceStiffness: 420, bounceDamping: 32 }}
      dragSnapToOrigin
      onDragEnd={handleDragEnd}
      style={{
        ...(prefersReducedMotion
          ? {}
          : {
              y: dragY,
              scale: dragScale,
              borderRadius: dragRadius,
              opacity: dragOpacity,
            }),
        backdropFilter: variant === "spotify-dark" ? undefined : "blur(48px) saturate(185%)",
        WebkitBackdropFilter: variant === "spotify-dark" ? undefined : "blur(48px) saturate(185%)",
      }}
      initial={
        prefersReducedMotion
          ? { opacity: 0 }
          : {
              opacity: 0,
              scale: 0.86,
              y: 28,
              borderRadius: 40,
            }
      }
      animate={
        prefersReducedMotion
          ? { opacity: 1 }
          : {
              opacity: 1,
              scale: 1,
              y: 0,
              borderRadius: 0,
            }
      }
      exit={
        prefersReducedMotion
          ? { opacity: 0 }
          : {
              opacity: 0,
              scale: 0.88,
              y: 24,
              borderRadius: 36,
            }
      }
      transition={
        prefersReducedMotion
          ? { duration: 0.1 }
          : {
              type: "spring",
              stiffness: 400,
              damping: 34,
              mass: 0.78,
            }
      }
      className={`fixed inset-0 z-30 flex flex-col overflow-hidden shadow-2xl gpu-layer ${
        variant === "spotify-dark"
          ? "bg-black text-white"
          : variant === "calendar-light"
            ? "bg-white/95 text-black"
            : variant === "ios-settings"
              ? "bg-[#EFF1F5]/92 text-[#000000]"
              : "liquid-glass-fullscreen"
      }`}
    >
      {/* Top Bar Area: Pull Grabber + Unified Aligned 3-Zone Header Row */}
      <div className="shrink-0 z-30 pt-[env(safe-area-inset-top)]">
        <div
          onPointerDown={(e) => {
            if (!prefersReducedMotion) dragControls.start(e);
          }}
          className="select-none touch-none pt-2.5 pb-1 flex justify-center cursor-grab active:cursor-grabbing"
        >
          <motion.button
            type="button"
            onClick={triggerTactileClose}
            aria-label={isThai ? `ปิด ${title}` : `Close ${title}`}
            animate={
              hapticClosing
                ? {
                    scaleX: [1, 1.42, 0.92, 1.05],
                    scaleY: [1, 0.7, 1.18, 1],
                    backgroundColor: "rgba(37, 99, 235, 0.85)",
                  }
                : isPastDismissThreshold
                  ? {
                      scaleX: 1.24,
                      scaleY: 1.1,
                      backgroundColor: "rgba(37, 99, 235, 0.65)",
                    }
                  : {
                      scaleX: 1,
                      scaleY: 1,
                      backgroundColor: "rgba(161, 161, 170, 0.45)",
                    }
            }
            className="w-10 h-1 rounded-full cursor-grab active:cursor-grabbing"
          />
        </div>

        {/* Single Unified Header Row aligned across every app */}
        <div
          className={`w-full ${containerMaxWidth} mx-auto ${
            variant === "ios-settings"
              ? "px-4 sm:px-6"
              : "px-4 sm:px-8"
          } min-h-[48px] pt-1 pb-2 flex items-center justify-between gap-2`}
        >
          <div className="flex items-center gap-2 min-w-0 flex-1">
            {headerLeft}
          </div>

          {headerCenter && (
            <div className="flex items-center justify-center shrink-0">
              {headerCenter}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 shrink-0">
            {headerRight}
            <motion.button
              type="button"
              whileHover={prefersReducedMotion ? undefined : { scale: 1.06 }}
              whileTap={prefersReducedMotion ? undefined : { scale: 0.92 }}
              animate={
                hapticClosing
                  ? {
                      scale: [1, 0.82, 1.14, 0.94],
                      boxShadow: [
                        "0 0 0 0 rgba(37, 99, 235, 0)",
                        "0 0 0 8px rgba(37, 99, 235, 0.32)",
                        "0 0 0 14px rgba(37, 99, 235, 0)",
                      ],
                    }
                  : {
                      scale: 1,
                      boxShadow: "0 0 0 0 rgba(37, 99, 235, 0)",
                    }
              }
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              onClick={triggerTactileClose}
              aria-label={isThai ? `ปิด ${title}` : `Close ${title}`}
              className={`w-10 h-10 rounded-full inline-flex items-center justify-center transition-colors cursor-pointer shadow-xs focus-visible:outline-2 focus-visible:outline-blue-600 shrink-0 ${
                variant === "spotify-dark"
                  ? "bg-white/12 hover:bg-white/22 active:bg-white/30 text-white"
                  : "bg-black/6 hover:bg-black/12 active:bg-black/18 text-zinc-700 hover:text-black backdrop-blur-md"
              }`}
            >
              <X className="w-4 h-4 stroke-[2.2]" aria-hidden="true" />
            </motion.button>
          </div>
        </div>
      </div>

      {/* Scrollable Full-Screen App Body */}
      <div
        className={`flex-1 overflow-y-auto pb-[max(6rem,calc(env(safe-area-inset-bottom)+5.5rem))] ${
          variant === "ios-settings"
            ? "px-4 sm:px-6 pt-1"
            : variant === "calendar-light"
              ? "px-4 sm:px-8 pt-1"
              : "px-4 sm:px-8 pt-2"
        }`}
      >
        <div className={`${containerMaxWidth} mx-auto`}>{children}</div>
      </div>

      {/* Apple iOS Home Bar Indicator Zone (Cleanly anchored at the bottom edge) */}
      <div
        onPointerDown={(e) => {
          if (!prefersReducedMotion) dragControls.start(e);
        }}
        className="fixed inset-x-0 bottom-[max(0.375rem,env(safe-area-inset-bottom))] z-30 flex flex-col items-center justify-center select-none touch-none pointer-events-auto cursor-grab active:cursor-grabbing"
      >
        <motion.button
          type="button"
          onClick={triggerTactileClose}
          whileHover={prefersReducedMotion ? undefined : { scale: 1.04 }}
          whileTap={prefersReducedMotion ? undefined : { scale: 0.94 }}
          aria-label={isThai ? "ปิดแอป" : "Close app"}
          className="group flex items-center justify-center px-10 py-2.5 rounded-full cursor-grab active:cursor-grabbing focus-visible:outline-2 focus-visible:outline-blue-600"
        >
          <motion.span
            animate={
              hapticClosing
                ? {
                    scaleX: [1, 1.3, 0.94, 1.04],
                    scaleY: [1, 0.72, 1.18, 1],
                    backgroundColor: "rgba(37, 99, 235, 0.85)",
                    boxShadow: [
                      "0 0 0 0 rgba(37, 99, 235, 0)",
                      "0 0 0 8px rgba(37, 99, 235, 0.28)",
                      "0 0 0 0 rgba(37, 99, 235, 0)",
                    ],
                  }
                : isPastDismissThreshold
                  ? {
                      scaleX: 1.18,
                      scaleY: 1.15,
                      backgroundColor: "rgba(37, 99, 235, 0.7)",
                    }
                  : {
                      scaleX: 1,
                      scaleY: 1,
                      backgroundColor:
                        variant === "spotify-dark"
                          ? "rgba(255, 255, 255, 0.45)"
                          : "rgba(24, 24, 27, 0.35)",
                      boxShadow: "0 0 0 0 rgba(37, 99, 235, 0)",
                    }
            }
            transition={{ duration: 0.18, ease: "easeOut" }}
            className={`w-36 sm:w-44 h-1.5 rounded-full transition-colors shadow-sm ${
              variant === "spotify-dark"
                ? "group-hover:bg-white/80"
                : "group-hover:bg-zinc-900/60"
            }`}
          />
        </motion.button>
      </div>
    </motion.div>
  );
}
