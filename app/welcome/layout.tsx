"use client";

import { useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useLocalAccount } from "@/lib/use-local-account";
import styles from "../home.module.css";

export default function WelcomeLayout({ children }: { children: ReactNode }) {
  const { account } = useLocalAccount();
  const router = useRouter();
  const signedIn = Boolean(account);

  useEffect(() => {
    if (signedIn) router.replace("/room");
  }, [signedIn, router]);

  if (signedIn) return <main id="main-content" className={styles.pending} tabIndex={-1}>
    <p role="status">Открываем твою комнату…</p>
  </main>;

  return children;
}
