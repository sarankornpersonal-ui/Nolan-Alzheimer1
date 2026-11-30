import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import type { SessionStatus } from "../types/assistant";

interface BottomAiAuraProps {
  visible: boolean;
  status: SessionStatus;
  hasOpenApp: boolean;
}

export function BottomAiAura({
  visible,
  status,
  hasOpenApp,
}: BottomAiAuraProps) {
  const prefersReducedMotion = useReducedMotion();
  const isSpeaking = status === "speaking";
  const isConnecting = status === "connecting";

  const intensityScale = hasOpenApp ? 1.04 : 0.96;
  const baseOpacity = isSpeaking ? 0.45 : isConnecting ? 0.35 : 0.28;

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="bottom-ai-aura"
          aria-hidden="true"
          initial={{ opacity: 0, y: 24 }}
          animate={{
            opacity: baseOpacity,
            y: 0,
            scale: prefersReducedMotion ? 1 : intensityScale,
          }}
          exit={{ opacity: 0, y: 28 }}
          transition={{
            duration: prefersReducedMotion ? 0.12 : 0.4,
            ease: [0.16, 1, 0.3, 1],
          }}
          className="fixed inset-x-0 bottom-0 h-44 sm:h-52 pointer-events-none z-[35] overflow-hidden"
        >
          {/* Subtle Ambient Mist */}
          <div
            className="absolute inset-x-0 bottom-0 h-full"
            style={{
              background:
                "linear-gradient(to top, rgba(0,122,255,0.06) 0%, rgba(56,189,248,0.02) 40%, transparent 100%)",
            }}
          />

          {/* Organic Gentle Shimmer */}
          <div
            className="ai-aura-drift absolute -bottom-16 left-[15%] w-[48%] h-44 rounded-full blur-3xl"
            style={{
              background: isSpeaking
                ? "radial-gradient(ellipse at center, rgba(56,189,248,0.18) 0%, rgba(37,99,235,0.08) 50%, transparent 75%)"
                : "radial-gradient(ellipse at center, rgba(56,189,248,0.12) 0%, rgba(59,130,246,0.05) 50%, transparent 75%)",
            }}
          />

          <div
            className="ai-aura-sweep absolute -bottom-20 right-[15%] w-[48%] h-44 rounded-full blur-3xl"
            style={{
              background: isSpeaking
                ? "radial-gradient(ellipse at center, rgba(99,102,241,0.14) 0%, rgba(59,130,246,0.06) 50%, transparent 75%)"
                : "radial-gradient(ellipse at center, rgba(96,165,250,0.1) 0%, rgba(129,140,248,0.05) 50%, transparent 75%)",
            }}
          />

          {/* Minimal Soft Horizon Arc */}
          <motion.div
            animate={
              prefersReducedMotion
                ? undefined
                : {
                    opacity: isSpeaking ? [0.4, 0.7, 0.4] : [0.25, 0.45, 0.25],
                    scaleX: isSpeaking ? [0.98, 1.03, 0.98] : [0.99, 1.02, 0.99],
                  }
            }
            transition={{
              duration: isSpeaking ? 2.2 : 3.8,
              repeat: Infinity,
              ease: "easeInOut",
            }}
            className="absolute bottom-0 left-1/2 -translate-x-1/2 w-[72%] max-w-2xl h-14 rounded-t-full blur-2xl"
            style={{
              background:
                "linear-gradient(90deg, rgba(56,189,248,0.08) 0%, rgba(59,130,246,0.18) 50%, rgba(56,189,248,0.08) 100%)",
            }}
          />
        </motion.div>
      )}
    </AnimatePresence>
  );
}
