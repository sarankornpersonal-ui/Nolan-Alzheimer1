import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion, type PanInfo } from "motion/react";
import {
  Ban,
  ChevronLeft,
  ChevronRight,
  ImagePlus,
  Plus,
  SunMedium,
  Trash2,
  X,
  ZoomIn,
} from "lucide-react";
import type { HomeScreenTemplate, SpokenLanguage } from "../types/assistant";
import { compressWallpaperImage } from "../hooks/useLockScreen";

interface HomeCustomizeModalProps {
  language: SpokenLanguage;
  templates: HomeScreenTemplate[];
  activeTemplateId: string | null;
  hapticEnabled: boolean;
  onSelectTemplate: (id: string | null) => void;
  onAddTemplate: (tpl: HomeScreenTemplate) => void;
  onUpdateTemplate: (id: string, patch: Partial<HomeScreenTemplate>) => void;
  onDeleteTemplate: (id: string) => void;
  onClose: () => void;
}

export function HomeCustomizeModal({
  language,
  templates,
  activeTemplateId,
  hapticEnabled,
  onSelectTemplate,
  onAddTemplate,
  onUpdateTemplate,
  onDeleteTemplate,
  onClose,
}: HomeCustomizeModalProps) {
  const prefersReducedMotion = useReducedMotion();
  const isThai = language === "th";

  const [mode, setMode] = useState<"collections" | "customize">("collections");
  const [focusedIndex, setFocusedIndex] = useState<number>(() => {
    if (!activeTemplateId) return 0;
    const idx = templates.findIndex((t) => t.id === activeTemplateId);
    return idx >= 0 ? idx : 0;
  });
  const [draftTemplate, setDraftTemplate] = useState<HomeScreenTemplate | null>(null);
  const [showZoomControls, setShowZoomControls] = useState(false);

  const createUploadRef = useRef<HTMLInputElement | null>(null);
  const editUploadRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (focusedIndex >= templates.length && templates.length > 0) {
      setFocusedIndex(templates.length - 1);
    }
  }, [focusedIndex, templates.length]);

  const pulse = (ms = 10) => {
    if (hapticEnabled && typeof window !== "undefined" && "vibrate" in navigator) {
      try {
        navigator.vibrate?.(ms);
      } catch {
        // ignore
      }
    }
  };

  const handleCreateFromFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const dataUrl = await compressWallpaperImage(file);
      const nextTpl: HomeScreenTemplate = {
        id: `home-tpl-${Date.now()}`,
        name: file.name.replace(/\.[^.]+$/, "").slice(0, 18) || "Home",
        imageUrl: dataUrl,
        zoom: 1,
        dimOpacity: 0.08,
      };
      onAddTemplate(nextTpl);
      setFocusedIndex(templates.length);
      setDraftTemplate(nextTpl);
      setMode("customize");
      pulse(14);
    } catch {
      // ignore invalid file
    }
  };

  const handleEditPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !draftTemplate) return;
    try {
      const dataUrl = await compressWallpaperImage(file);
      setDraftTemplate((prev) =>
        prev ? { ...prev, imageUrl: dataUrl, gradientCss: undefined } : prev
      );
    } catch {
      // ignore
    }
  };

  const handleCarouselDragEnd = (
    _event: MouseEvent | TouchEvent | PointerEvent,
    info: PanInfo
  ) => {
    if (templates.length <= 1) return;
    if (info.offset.x < -48 || info.velocity.x < -280) {
      setFocusedIndex((prev) => Math.min(templates.length - 1, prev + 1));
    } else if (info.offset.x > 48 || info.velocity.x > 280) {
      setFocusedIndex((prev) => Math.max(0, prev - 1));
    }
  };

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label={isThai ? "ปรับแต่งหน้าโฮม" : "Customize Home"}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: prefersReducedMotion ? 0.08 : 0.2 }}
      className="fixed inset-0 z-[75] bg-black text-white flex flex-col justify-between overflow-hidden select-none gpu-layer"
    >
      <input
        ref={createUploadRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={handleCreateFromFile}
        className="hidden"
      />
      <input
        ref={editUploadRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={handleEditPhoto}
        className="hidden"
      />

      <AnimatePresence mode="sync" initial={false}>
        {mode === "collections" ? (
          <motion.div
            key="home-collections"
            initial={{ opacity: 0, scale: prefersReducedMotion ? 1 : 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: prefersReducedMotion ? 1 : 0.98 }}
            transition={{ duration: prefersReducedMotion ? 0.08 : 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="absolute inset-0 bg-black flex flex-col justify-between pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] px-4 gpu-layer"
          >
            {/* Header */}
            <div className="flex items-center justify-between max-w-5xl w-full mx-auto px-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => createUploadRef.current?.click()}
                  aria-label={isThai ? "สร้างเทมเพลตหน้าโฮม" : "Create Home template"}
                  title={isThai ? "สร้างเทมเพลตหน้าโฮม" : "Add Home template"}
                  className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors cursor-pointer"
                >
                  <Plus className="w-5 h-5" />
                </button>
                {activeTemplateId && (
                  <button
                    type="button"
                    onClick={() => {
                      pulse(12);
                      onSelectTemplate(null);
                      onClose();
                    }}
                    aria-label={isThai ? "ล้างพื้นหลังหน้าโฮม" : "Clear background"}
                    title={isThai ? "ล้างพื้นหลัง (หน้าเปล่า)" : "Clear background"}
                    className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-zinc-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <Ban className="w-4 h-4" />
                  </button>
                )}
              </div>

              <h2 className="text-xs sm:text-sm font-medium tracking-[0.18em] uppercase text-white/90">
                HOME
              </h2>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Template Carousel (Hidden neighbor templates if user has not created any) */}
            <div className="flex-1 flex items-center justify-center overflow-hidden py-4 relative">
              {templates.length === 0 ? (
                /* Blank Clean State when user hasn't created any Home templates yet */
                <button
                  type="button"
                  onClick={() => createUploadRef.current?.click()}
                  className="w-[min(74vw,540px)] max-h-[52dvh] aspect-[16/10] rounded-[28px] border border-dashed border-white/25 bg-white/[0.04] hover:bg-white/[0.08] flex flex-col items-center justify-center gap-3 transition-all cursor-pointer active:scale-[0.98]"
                >
                  <div className="w-14 h-14 rounded-full bg-white/12 flex items-center justify-center">
                    <Plus className="w-6 h-6 text-white" />
                  </div>
                </button>
              ) : (
                <div className="relative w-full max-w-6xl flex items-center justify-center">
                  {templates.length > 1 && focusedIndex > 0 && (
                    <button
                      type="button"
                      onClick={() => setFocusedIndex((i) => Math.max(0, i - 1))}
                      aria-label="Previous template"
                      className="hidden sm:flex absolute left-4 z-30 w-10 h-10 rounded-full bg-black/50 hover:bg-black/75 border border-white/20 items-center justify-center cursor-pointer"
                    >
                      <ChevronLeft className="w-5 h-5" />
                    </button>
                  )}

                  <motion.div
                    drag={templates.length > 1 && !prefersReducedMotion ? "x" : false}
                    dragConstraints={{ left: 0, right: 0 }}
                    dragElastic={0.2}
                    onDragEnd={handleCarouselDragEnd}
                    className="flex items-center justify-center gap-4 sm:gap-8 w-full px-2 touch-pan-y"
                  >
                    {templates.map((tpl, idx) => {
                      const offset = idx - focusedIndex;
                      if (Math.abs(offset) > 1) return null;
                      const isFocused = idx === focusedIndex;

                      return (
                        <motion.div
                          key={tpl.id}
                          layout
                          onClick={() => {
                            if (isFocused) {
                              pulse(14);
                              onSelectTemplate(tpl.id);
                              onClose();
                            } else {
                              setFocusedIndex(idx);
                            }
                          }}
                          animate={{
                            scale: isFocused ? 1 : 0.86,
                            opacity: isFocused ? 1 : 0.65,
                          }}
                          transition={{
                            type: "spring",
                            stiffness: 360,
                            damping: 32,
                          }}
                          className={`relative rounded-[28px] overflow-hidden cursor-pointer shrink-0 shadow-2xl border gpu-layer ${
                            isFocused
                              ? "w-[min(74vw,620px)] max-h-[52dvh] aspect-[16/10] border-white/35 z-10"
                              : "hidden sm:block w-[22vw] max-w-[240px] max-h-[40dvh] aspect-[16/10] border-white/10"
                          }`}
                        >
                          <div className="absolute inset-0 bg-white overflow-hidden">
                            {tpl.imageUrl ? (
                              <img
                                src={tpl.imageUrl}
                                alt={tpl.name}
                                referrerPolicy="no-referrer"
                                draggable={false}
                                style={{ transform: `scale(${tpl.zoom || 1})` }}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div
                                style={{
                                  background: tpl.gradientCss || "#FFFFFF",
                                  transform: `scale(${tpl.zoom || 1})`,
                                }}
                                className="w-full h-full"
                              />
                            )}
                            {tpl.dimOpacity > 0 && (
                              <div
                                style={{ opacity: tpl.dimOpacity }}
                                className="absolute inset-0 bg-black"
                              />
                            )}
                          </div>

                          {/* Subtle Mini App Silhouettes Preview */}
                          <div className="relative z-10 h-full flex items-center justify-center gap-5 pointer-events-none opacity-85">
                            <span className="w-10 h-10 rounded-xl bg-white/80 shadow-md" />
                            <span className="w-10 h-10 rounded-xl bg-white/80 shadow-md" />
                            <span className="w-10 h-10 rounded-xl bg-white/80 shadow-md" />
                          </div>

                          {isFocused && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onDeleteTemplate(tpl.id);
                              }}
                              aria-label="Delete template"
                              className="absolute top-3 right-3 z-20 w-10 h-10 rounded-full bg-black/55 hover:bg-red-600 text-white flex items-center justify-center backdrop-blur-md cursor-pointer transition-colors"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </motion.div>
                      );
                    })}
                  </motion.div>

                  {templates.length > 1 && focusedIndex < templates.length - 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setFocusedIndex((i) => Math.min(templates.length - 1, i + 1))
                      }
                      aria-label="Next template"
                      className="hidden sm:flex absolute right-4 z-30 w-10 h-10 rounded-full bg-black/50 hover:bg-black/75 border border-white/20 items-center justify-center cursor-pointer"
                    >
                      <ChevronRight className="w-5 h-5" />
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Bottom Dots & Customize CTA (only shown when templates exist) */}
            <div className="flex flex-col items-center gap-4 pb-[max(0.5rem,env(safe-area-inset-bottom))] min-h-[76px] justify-end">
              {templates.length > 1 && (
                <div className="flex items-center gap-2">
                  {templates.map((tpl, idx) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => setFocusedIndex(idx)}
                      aria-label={tpl.name}
                      className={`w-2 h-2 rounded-full transition-all cursor-pointer ${
                        idx === focusedIndex ? "bg-white scale-110" : "bg-white/35"
                      }`}
                    />
                  ))}
                </div>
              )}

              {templates[focusedIndex] && (
                <button
                  type="button"
                  onClick={() => {
                    const target = templates[focusedIndex];
                    setDraftTemplate({ ...target });
                    setShowZoomControls(false);
                    setMode("customize");
                  }}
                  className="h-11 px-7 rounded-full bg-[#007AFF] hover:bg-[#0066D6] text-white text-sm font-medium shadow-lg transition-transform active:scale-95 cursor-pointer inline-flex items-center justify-center"
                >
                  Customize
                </button>
              )}
            </div>
          </motion.div>
        ) : (
          draftTemplate && (
            <motion.div
              key="home-customize-editor"
              initial={{ opacity: 0, scale: prefersReducedMotion ? 1 : 0.99 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: prefersReducedMotion ? 1 : 0.99 }}
              transition={{ duration: prefersReducedMotion ? 0.08 : 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="absolute inset-0 bg-black flex flex-col justify-between gpu-layer"
            >
              {/* Live Full-Screen Background Preview */}
              <div className="absolute inset-0 overflow-hidden bg-white">
                {draftTemplate.imageUrl ? (
                  <img
                    src={draftTemplate.imageUrl}
                    alt={draftTemplate.name}
                    referrerPolicy="no-referrer"
                    style={{ transform: `scale(${draftTemplate.zoom || 1})` }}
                    className="w-full h-full object-cover transition-transform duration-150"
                  />
                ) : (
                  <div
                    style={{
                      background: draftTemplate.gradientCss || "#FFFFFF",
                      transform: `scale(${draftTemplate.zoom || 1})`,
                    }}
                    className="w-full h-full transition-transform duration-150"
                  />
                )}
                {draftTemplate.dimOpacity > 0 && (
                  <div
                    style={{ opacity: draftTemplate.dimOpacity }}
                    className="absolute inset-0 bg-black pointer-events-none"
                  />
                )}
              </div>

              {/* Top Bar */}
              <div className="relative z-20 flex items-center justify-between px-5 sm:px-8 pt-[max(1.25rem,env(safe-area-inset-top))]">
                <button
                  type="button"
                  onClick={() => setMode("collections")}
                  className="h-10 px-5 rounded-full bg-[#007AFF] hover:bg-[#0066D6] text-white text-sm font-medium shadow-md transition-transform active:scale-95 cursor-pointer inline-flex items-center justify-center"
                >
                  Cancel
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => editUploadRef.current?.click()}
                    aria-label={isThai ? "เปลี่ยนรูปพื้นหลัง" : "Load photo"}
                    className="w-10 h-10 rounded-full bg-black/45 hover:bg-black/65 backdrop-blur-xl border border-white/25 text-white flex items-center justify-center cursor-pointer"
                  >
                    <ImagePlus className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowZoomControls((v) => !v)}
                    aria-label={isThai ? "ปรับขนาดและแสง" : "Zoom and brightness"}
                    className={`w-10 h-10 rounded-full backdrop-blur-xl border flex items-center justify-center cursor-pointer ${
                      showZoomControls
                        ? "bg-[#007AFF] text-white border-white/40"
                        : "bg-black/45 hover:bg-black/65 text-white border-white/25"
                    }`}
                  >
                    <ZoomIn className="w-4 h-4" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    pulse(14);
                    onUpdateTemplate(draftTemplate.id, draftTemplate);
                    onSelectTemplate(draftTemplate.id);
                    onClose();
                  }}
                  className="h-10 px-5 rounded-full bg-[#007AFF] hover:bg-[#0066D6] text-white text-sm font-medium shadow-md transition-transform active:scale-95 cursor-pointer inline-flex items-center justify-center"
                >
                  Done
                </button>
              </div>

              {/* Zoom & Dim Slider Card */}
              <AnimatePresence>
                {showZoomControls && (
                  <motion.div
                    initial={{ opacity: 0, y: -8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    className="relative z-30 mx-auto mb-auto mt-4 px-5 py-3.5 rounded-2xl bg-white/85 backdrop-blur-2xl border border-white/60 shadow-xl text-zinc-900 space-y-2.5"
                  >
                    <div className="flex items-center gap-3">
                      <ZoomIn className="w-4 h-4 text-zinc-600 shrink-0" />
                      <input
                        type="range"
                        min={1}
                        max={2.2}
                        step={0.02}
                        value={draftTemplate.zoom}
                        aria-label="Zoom background"
                        onChange={(e) =>
                          setDraftTemplate((prev) =>
                            prev ? { ...prev, zoom: Number(e.target.value) } : prev
                          )
                        }
                        className="w-40 accent-[#007AFF] cursor-pointer"
                      />
                      <span className="text-xs font-mono tabular-nums w-9 text-right">
                        {draftTemplate.zoom.toFixed(1)}x
                      </span>
                    </div>

                    <div className="flex items-center gap-3">
                      <SunMedium className="w-4 h-4 text-zinc-600 shrink-0" />
                      <input
                        type="range"
                        min={0}
                        max={0.45}
                        step={0.02}
                        value={draftTemplate.dimOpacity}
                        aria-label="Background contrast veil"
                        onChange={(e) =>
                          setDraftTemplate((prev) =>
                            prev ? { ...prev, dimOpacity: Number(e.target.value) } : prev
                          )
                        }
                        className="w-40 accent-[#007AFF] cursor-pointer"
                      />
                      <span className="text-xs font-mono tabular-nums w-9 text-right">
                        {Math.round(draftTemplate.dimOpacity * 100)}%
                      </span>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <div className="relative z-10 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-center pointer-events-none" />
            </motion.div>
          )
        )}
      </AnimatePresence>
    </motion.div>
  );
}
