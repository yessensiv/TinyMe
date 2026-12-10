"use client";
import { useEffect, useState } from "react";
import { displayedActiveMs } from "./session-clock";

export function useSessionClock(activeMs: number, running: boolean, cloud: boolean) {
  const [display, setDisplay] = useState(activeMs);
  useEffect(() => {
    setDisplay(activeMs);
    if (!cloud || !running) return;
    const started = performance.now();
    const update = () => {
      if (document.hidden || !document.hasFocus() || !navigator.onLine) return;
      setDisplay(displayedActiveMs(activeMs, performance.now() - started, true));
    };
    const timer = setInterval(update, 1000);
    return () => {
      clearInterval(timer);
    };
  }, [activeMs, running, cloud]);
  return cloud ? display : activeMs;
}
