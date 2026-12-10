import { createCn } from "cn/config";

/**
 * clsx + tailwind-merge, taught Organizy's custom tokens. Without this, the
 * merger reads `text-body` (a font size) as a colour and drops a `text-*`
 * colour next to it.
 */
export const cn = createCn({
  extend: {
    classGroups: {
      "font-size": [
        { text: ["title", "title-lg", "section", "body", "meta", "micro"] },
      ],
      shadow: [{ shadow: ["card", "panel"] }],
      rounded: [{ rounded: ["card"] }],
    },
  },
});
