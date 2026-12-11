import type { MetadataRoute } from "next";

// Installable PWA (PROPOSAL "Android"): Chrome on Android makes it a WebAPK.
// Hex is required here (launcher UI, not CSS), and a manifest can't follow the
// theme: the splash uses the brand indigo (--primary, light), which reads in
// both themes, and the status bar is themed per scheme by the theme-color
// meta in app/layout.tsx once the page loads.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Organizy",
    short_name: "Organizy",
    description: "Spaces, tasks, today and people in one place.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#5252d8",
    theme_color: "#faf9f7",
    categories: ["productivity"],
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/icons/monochrome-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "monochrome",
      },
    ],
    // Long-press the app icon (SPEC: Today / Quick add / New idea).
    shortcuts: [
      {
        name: "Today",
        url: "/today",
        icons: [
          {
            src: "/icons/shortcut-today-96.png",
            sizes: "96x96",
            type: "image/png",
          },
        ],
      },
      {
        name: "Quick add",
        short_name: "Add task",
        url: "/?add=task",
        icons: [
          {
            src: "/icons/shortcut-add-96.png",
            sizes: "96x96",
            type: "image/png",
          },
        ],
      },
      {
        name: "New idea",
        url: "/ideas?add=idea",
        icons: [
          {
            src: "/icons/shortcut-idea-96.png",
            sizes: "96x96",
            type: "image/png",
          },
        ],
      },
    ],
    // Share text or a link from any app straight into the Ideas inbox.
    share_target: {
      action: "/ideas",
      method: "GET",
      enctype: "application/x-www-form-urlencoded",
      params: { title: "share_title", text: "share_text", url: "share_url" },
    },
  };
}
