import type { Metadata } from "next";
import type { CSSProperties } from "react";
import { EntryTransition } from "@/features/intro/entry-transition";
import { PlayerPreferencesProvider } from "@/lib/player-preferences";
import "@fontsource-variable/inter/index.css";
import "@fontsource-variable/cormorant-garamond/index.css";
import "./globals.css";
import "./studio.css";
import "./cozy.css";
import "./motion.css";
import "./notifications.css";
import "./statistics.css";
import "./refinements.css";
import "./select.css";
import "./inspector.css";
import "./account.css";
import "./welcome.css";
import "./design-tokens.css";
import "./polish.css";
import "./redesign.css";
import "./panel-layout.css";
import "./music-shelf.css";
import "./statistics-poster.css";
import "./landing-hero.css";
import "./room-details.css";
import "./settings-studio.css";
import "./evening-studio.css";
import "./sunset.css";
import "./themes.css";
import "./progress.css";
import "./progress-graph.css";
import "./shop.css";
export const metadata: Metadata = {
  title: "TinyMe — комната по интересам",
  description:
    "Собери любимые фильмы и музыку в пиксельной комнате. Поделись своей полкой и познакомься с людьми по интересам.",
};
export default function Layout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const cloud = process.env.NEXT_PUBLIC_COMMUNITY_MODE === "cloud";
  const content = <EntryTransition>{children}</EntryTransition>;
  return (
    <html lang="ru" data-theme="dark" suppressHydrationWarning style={{
      '--font-inter': '"Inter Variable", sans-serif',
      '--font-cormorant': '"Cormorant Garamond Variable", serif',
    } as CSSProperties}>
      <body>
        {cloud ? <PlayerPreferencesProvider>{content}</PlayerPreferencesProvider> : <>
          <script dangerouslySetInnerHTML={{ __html: 'try{document.documentElement.dataset.theme=localStorage.getItem("tinyme:theme")==="light"?"light":"dark"}catch{document.documentElement.dataset.theme="dark"}' }} />
          {content}
        </>}
      </body>
    </html>
  );
}
