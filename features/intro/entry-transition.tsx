"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useLocalAccount } from "@/lib/use-local-account";
import styles from "./intro.module.css";

type Phase = "idle" | "entering" | "revealing";
type Destination = "/room" | "/welcome";
const EntryContext = createContext<((destination: Destination) => void) | null>(null);

// Keep the curtain mounted while the destination loads.
export function EntryTransition({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [phase, setPhase] = useState<Phase>("idle");
  const busy = useRef(false);
  const navigationTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fallbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const enter = useCallback((destination: Destination) => {
    if (busy.current) return;
    busy.current = true;
    setPhase("entering");
    router.prefetch(destination);
    navigationTimer.current = setTimeout(() => router.push(destination), 500);
    fallbackTimer.current = setTimeout(() => window.location.assign(destination), 12000);
  }, [router]);

  useEffect(() => {
    if (phase !== "entering" || pathname === "/" || pathname === "/intro") return;
    if (navigationTimer.current) clearTimeout(navigationTimer.current);
    if (fallbackTimer.current) clearTimeout(fallbackTimer.current);
    const reveal = requestAnimationFrame(() => setPhase("revealing"));
    return () => cancelAnimationFrame(reveal);
  }, [pathname, phase]);

  useEffect(() => {
    if (phase !== "revealing") return;
    const finish = setTimeout(() => {
      busy.current = false;
      setPhase("idle");
      document.getElementById("main-content")?.focus({ preventScroll: true });
    }, 350);
    return () => clearTimeout(finish);
  }, [phase]);

  useEffect(() => () => {
    if (navigationTimer.current) clearTimeout(navigationTimer.current);
    if (fallbackTimer.current) clearTimeout(fallbackTimer.current);
  }, []);

  return <EntryContext.Provider value={enter}>
    <div className={styles.journey} data-phase={phase}>
      <div inert={phase !== "idle"}>{children}</div>
      {phase !== "idle" && <>
        <div className={styles.entryDarkness} aria-hidden="true"><div className={styles.entryMist} /></div>
        <span className={styles.srOnly} role="status">Открываем TinyMe…</span>
      </>}
    </div>
  </EntryContext.Provider>;
}

export function ContinueIntroLink() {
  const enter = useContext(EntryContext);
  const { account } = useLocalAccount();
  const destination = account ? "/room" : "/welcome";
  return <Link href={destination} className={styles.enterLink} aria-label="Продолжить"
    onNavigate={event => {
      if (!enter || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      event.preventDefault();
      enter(destination);
    }} />;
}
