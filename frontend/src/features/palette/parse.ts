// Command palette input: a search, or quick add when it starts with a prefix
// ("t " task, "s " step, "e " event, "i " idea, "p " person). Light parsing of
// #space, !priority, @person (tasks), today/tomorrow/weekday and event times. Pure: dates are
// computed from the server's today passed in.
import { addDays, parseISODate } from "@/lib/dates";

export type AddKind = "task" | "step" | "event" | "idea" | "person";

const PREFIX: Record<string, AddKind> = {
  t: "task",
  s: "step",
  e: "event",
  i: "idea",
  p: "person",
};

export type PaletteInput =
  | { mode: "search"; query: string }
  | { mode: "add"; kind: AddKind; rest: string };

export function parseInput(input: string): PaletteInput {
  const m = /^([tseip]) ([\s\S]*)$/i.exec(input);
  if (m) return { mode: "add", kind: PREFIX[m[1].toLowerCase()], rest: m[2] };
  return { mode: "search", query: input.trim() };
}

export type Priority = "low" | "medium" | "high";

export type QuickAdd = {
  title: string;
  spaceId?: string;
  priority?: Priority;
  /** Task due date or event day (ISO). */
  due?: string;
  /** Event start / end, "HH:MM". */
  start?: string;
  end?: string;
  /** Task: people named with @name, to link once it exists. */
  personIds?: string[];
  /** Step: text to find its task. */
  taskQuery?: string;
  errors: string[];
};

const PRIORITIES: Record<string, Priority> = {
  h: "high",
  hi: "high",
  high: "high",
  m: "medium",
  med: "medium",
  medium: "medium",
  l: "low",
  lo: "low",
  low: "low",
};

// Short forms that are also everyday words (sun, sat, wed) are left out.
const WEEKDAYS = ["", "mon", "tue", "", "thu", "fri", ""];
const WEEKDAY_FULL = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
];

/** today / tomorrow / weekday (next one, today included) → ISO date. */
function dateWord(word: string, today: string): string | null {
  const w = word.toLowerCase();
  if (w === "today") return today;
  if (w === "tomorrow" || w === "tmr") return addDays(today, 1);
  let day = w ? WEEKDAYS.indexOf(w) : -1;
  if (day < 0) day = WEEKDAY_FULL.indexOf(w);
  if (day < 0) return null;
  const now = parseISODate(today).getUTCDay();
  return addDays(today, (day - now + 7) % 7);
}

/** "14:00", "9h", "10h30", "2pm", "2:30pm" → "HH:MM". Plain numbers are not times. */
function time(word: string): string | null {
  const m =
    /^(\d{1,2}):(\d{2})(am|pm)?$/i.exec(word) ??
    /^(\d{1,2})h(\d{2})?$/i.exec(word) ??
    /^(\d{1,2})()(am|pm)$/i.exec(word);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2] || 0);
  const ampm = m[3]?.toLowerCase();
  if (ampm && (h < 1 || h > 12)) return null;
  if (ampm === "pm" && h < 12) h += 12;
  if (ampm === "am" && h === 12) h = 0;
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

const squash = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f\s]/g, "");

export type PersonRef = {
  id: string;
  full_name: string;
  nickname?: string | null;
};

/** @word → people: a whole name word or nickname first, then a prefix. */
function matchPeople(key: string, people: PersonRef[]): PersonRef[] {
  const words = (p: PersonRef) => [
    squash(p.full_name),
    ...`${p.full_name} ${p.nickname ?? ""}`
      .split(/\s+/)
      .filter(Boolean)
      .map(squash),
  ];
  const exact = people.filter((p) => words(p).includes(key));
  return exact.length
    ? exact
    : people.filter((p) => words(p).some((w) => w.startsWith(key)));
}

export function parseQuickAdd(
  kind: AddKind,
  rest: string,
  ctx: {
    spaces: { id: string; name: string }[];
    today: string;
    people?: PersonRef[];
    /** false: leave today / fri… in the title (a form with its own date). */
    dates?: boolean;
  },
): QuickAdd {
  const out: QuickAdd = { title: "", errors: [] };
  const words: string[] = [];
  const dated = (kind === "task" || kind === "event") && ctx.dates !== false;

  for (const word of rest.trim().split(/\s+/).filter(Boolean)) {
    // #space (not for steps or people); "#12" or an unknown #word stays text.
    if (
      word.length > 1 &&
      word.startsWith("#") &&
      kind !== "person" &&
      kind !== "step" &&
      !/^#\d+$/.test(word)
    ) {
      const key = squash(word.slice(1));
      const exact = ctx.spaces.filter((s) => squash(s.name) === key);
      const hits = exact.length
        ? exact
        : ctx.spaces.filter((s) => squash(s.name).startsWith(key));
      if (hits.length === 1) {
        out.spaceId = hits[0].id;
        continue;
      }
      if (hits.length > 1) {
        out.errors.push(`${word} matches more than one space`);
        continue;
      }
    }
    if (
      kind === "task" &&
      word.startsWith("!") &&
      PRIORITIES[word.slice(1).toLowerCase()]
    ) {
      out.priority = PRIORITIES[word.slice(1).toLowerCase()];
      continue;
    }
    if (kind === "task" && word.length > 1 && word.startsWith("@")) {
      const hits = matchPeople(squash(word.slice(1)), ctx.people ?? []);
      if (hits.length === 1) {
        if (!out.personIds?.includes(hits[0].id))
          out.personIds = [...(out.personIds ?? []), hits[0].id];
        continue;
      }
      if (hits.length > 1) {
        out.errors.push(`${word} matches more than one person`);
        continue;
      }
    }
    if (kind === "step" && word.length > 1 && word.startsWith("^")) {
      out.taskQuery = [out.taskQuery, word.slice(1)].filter(Boolean).join(" ");
      continue;
    }
    if (dated && !out.due) {
      const date = dateWord(word, ctx.today);
      if (date) {
        out.due = date;
        continue;
      }
    }
    if (kind === "event") {
      const [a, b] = word.split("-");
      const start = time(a);
      const end = b !== undefined ? time(b) : null;
      if (start && (b === undefined || end)) {
        out.start = start;
        if (end) out.end = end;
        continue;
      }
    }
    words.push(word);
  }

  out.title = words.join(" ");
  if (kind === "event" && !out.start) out.errors.push("Add a time, e.g. 14:00");
  if (out.start && out.end && out.end <= out.start)
    out.errors.push("The end is before the start");
  return out;
}

/**
 * The text without the words that set `field` (a chip was picked instead, so
 * the chip wins). For a space, an ambiguous #word goes too: the chip settles it.
 */
export function dropTokens(
  text: string,
  field: "spaceId" | "priority",
  ctx: Parameters<typeof parseQuickAdd>[2],
): string {
  const sets = (word: string) => {
    const one = parseQuickAdd("task", word, ctx);
    return (
      one[field] !== undefined ||
      (field === "spaceId" && word.startsWith("#") && one.errors.length > 0)
    );
  };
  return text
    .split(/(\s+)/)
    .filter((w) => !w.trim() || !sets(w))
    .join("")
    .replace(/\s{2,}/g, " ")
    .trimStart();
}
