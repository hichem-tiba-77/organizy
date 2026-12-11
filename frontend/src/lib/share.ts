// Android share target (manifest share_target → /ideas?share_title&share_text&share_url).

export const SHARE_PARAMS = ["share_title", "share_text", "share_url"] as const;

/**
 * What another app shared, as one idea text: title, text and link on their
 * own lines, without repeating a part the text already holds. Null if empty.
 */
export function sharedText(params: URLSearchParams, max = 5000): string | null {
  const [title, text, url] = SHARE_PARAMS.map(
    (k) => params.get(k)?.trim() ?? "",
  );
  const parts = [
    title && !text.includes(title) ? title : "",
    text,
    url && !text.includes(url) ? url : "",
  ];
  const joined = parts.filter(Boolean).join("\n");
  return joined ? joined.slice(0, max) : null;
}
