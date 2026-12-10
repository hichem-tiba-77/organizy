"use client";

import { useState } from "react";

// Pixel-class Android viewport (the primary design target).
const PHONE = { width: 412, height: 915 };

// Add each screen here as it is built (Phase 2 steps 3-11).
const SCREENS = [
  { label: "Home", path: "/" },
  { label: "Today", path: "/today" },
  { label: "Spaces", path: "/spaces" },
  { label: "Task panel", path: "/dev/task" },
  { label: "Ideas", path: "/ideas" },
  { label: "People", path: "/people" },
  { label: "Person", path: "/dev/person" },
  { label: "Login", path: "/login" },
  { label: "Design", path: "/design" },
];

type Theme = "light" | "dark";

function frameSrc(path: string, theme: Theme) {
  const sep = path.includes("?") ? "&" : "?";
  // ?theme= forces the theme inside this frame only (see components/theme.tsx).
  return `${path}${sep}theme=${theme}`;
}

export function PhoneFrames() {
  const [scale, setScale] = useState(0.6);
  const [themes, setThemes] = useState<Record<string, Theme>>({});
  const [reloadKey, setReloadKey] = useState(0);

  const themeOf = (path: string): Theme => themes[path] ?? "light";
  const setAll = (theme: Theme) =>
    setThemes(Object.fromEntries(SCREENS.map((s) => [s.path, theme])));

  return (
    <div className="min-h-screen bg-neutral-200 p-6 text-neutral-900">
      <header className="mb-6 flex flex-wrap items-center gap-4">
        <h1 className="text-lg font-semibold">Device preview</h1>
        <span className="text-sm text-neutral-600">
          {PHONE.width} × {PHONE.height} · hot reload
        </span>
        <label className="flex items-center gap-2 text-sm">
          Zoom
          <input
            type="range"
            min={0.35}
            max={1}
            step={0.05}
            value={scale}
            onChange={(e) => setScale(Number(e.target.value))}
          />
          <span className="w-10 tabular-nums">{Math.round(scale * 100)}%</span>
        </label>
        <button
          className="rounded-md bg-white px-3 py-1.5 text-sm shadow"
          onClick={() => setAll("light")}
        >
          All light
        </button>
        <button
          className="rounded-md bg-neutral-900 px-3 py-1.5 text-sm text-white shadow"
          onClick={() => setAll("dark")}
        >
          All dark
        </button>
        <button
          className="rounded-md bg-white px-3 py-1.5 text-sm shadow"
          onClick={() => setReloadKey((k) => k + 1)}
        >
          Reload all
        </button>
      </header>

      <div className="flex flex-wrap gap-6">
        {SCREENS.map((screen) => {
          const theme = themeOf(screen.path);
          return (
            <figure key={screen.path} className="flex flex-col gap-2">
              <figcaption className="flex items-center justify-between text-sm">
                <a
                  href={screen.path}
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium hover:underline"
                >
                  {screen.label}
                </a>
                <button
                  className="rounded px-2 py-0.5 text-xs ring-1 ring-neutral-400"
                  onClick={() =>
                    setThemes((t) => ({
                      ...t,
                      [screen.path]: theme === "light" ? "dark" : "light",
                    }))
                  }
                >
                  {theme === "light" ? "☀ light" : "☾ dark"}
                </button>
              </figcaption>
              <div
                className="overflow-hidden rounded-[28px] bg-neutral-900 p-2 shadow-xl"
                style={{
                  width: PHONE.width * scale + 16,
                  height: PHONE.height * scale + 16,
                }}
              >
                <iframe
                  key={`${reloadKey}-${theme}`}
                  title={screen.label}
                  src={frameSrc(screen.path, theme)}
                  className="origin-top-left rounded-[20px] bg-white"
                  style={{
                    width: PHONE.width,
                    height: PHONE.height,
                    transform: `scale(${scale})`,
                  }}
                />
              </div>
            </figure>
          );
        })}
      </div>
    </div>
  );
}
