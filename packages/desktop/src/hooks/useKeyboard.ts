import { useEffect } from "react";
import { useStore } from "../store";

export function useKeyboard() {
  const {
    setCommandPaletteOpen,
    setSettingsOpen,
    setActiveView,
    isCommandPaletteOpen,
    isSettingsOpen,
  } = useStore();

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const isCtrlOrMeta = e.ctrlKey || e.metaKey;

      // Ctrl/Cmd + K — Command Palette
      if (isCtrlOrMeta && e.key === "k") {
        e.preventDefault();
        setCommandPaletteOpen(!isCommandPaletteOpen);
        return;
      }

      // Ctrl/Cmd + , — Settings
      if (isCtrlOrMeta && e.key === ",") {
        e.preventDefault();
        setSettingsOpen(!isSettingsOpen);
        return;
      }

      // Escape — close modals
      if (e.key === "Escape") {
        if (isCommandPaletteOpen) {
          setCommandPaletteOpen(false);
          return;
        }
        if (isSettingsOpen) {
          setSettingsOpen(false);
          return;
        }
      }

      // Ctrl/Cmd + 1/2/3 — focus panels
      if (isCtrlOrMeta && e.key === "1") {
        e.preventDefault();
        setActiveView("main");
        return;
      }
    };

    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [
    isCommandPaletteOpen,
    isSettingsOpen,
    setCommandPaletteOpen,
    setSettingsOpen,
    setActiveView,
  ]);
}
