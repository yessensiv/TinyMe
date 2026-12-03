"use client";

import { useEffect } from "react";
import { Moon, Sun } from "lucide-react";
import { communityCloud } from "@/lib/community-client";
import { themeOf, useSavedPreference } from "@/lib/player-preferences";

export default function ThemeSelector() {
  const { value: theme, ready, set } = useSavedPreference('theme', 'tinyme:theme', themeOf, true);
  useEffect(() => {
    if (!communityCloud && ready) document.documentElement.dataset.theme = theme;
  }, [ready, theme]);
  return <section className="settings-card theme-settings">
    <Sun size={16} aria-hidden="true" />
    <h2>Оформление</h2>
    <p>{communityCloud ? 'Тема сохраняется в твоём аккаунте.' : 'Тема сохраняется на этом устройстве.'}</p>
    <fieldset className="theme-options" disabled={!ready}>
      <legend className="theme-legend">Цветовая тема</legend>
      {(["dark", "light"] as const).map(value => <label key={value} className="theme-option" data-selected={theme === value}>
        <input type="radio" name="tinyme-theme" value={value} checked={theme === value} onChange={() => set(() => value)} />
        {value === "dark" ? <Moon size={17} aria-hidden="true" /> : <Sun size={17} aria-hidden="true" />}
        <span>{value === "dark" ? "Тёмная" : "Светлая"}</span>
      </label>)}
    </fieldset>
  </section>;
}
