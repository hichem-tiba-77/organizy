"use client";

import { Command } from "cmdk";
import {
  ArrowRight,
  CalendarClock,
  ChevronDown,
  CornerDownLeft,
  Home,
  Keyboard,
  Layers,
  Lightbulb,
  ListChecks,
  Plus,
  Search,
  SquareCheckBig,
  Sun,
  User,
  Users,
} from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { Kbd } from "@/components/kbd";
import { ResponsiveDialog } from "@/components/responsive-dialog";
import { useShell } from "@/components/shell/shell-context";
import { SpaceDot } from "@/components/space";
import { InlineError } from "@/components/states";
import { Skeleton } from "@/components/ui/skeleton";
import { useCreateEvent } from "@/features/events/api";
import { useCreateIdea } from "@/features/ideas/api";
import { useToday } from "@/features/meta/api";
import { useCreatePerson, usePeople } from "@/features/people/api";
import { useSpaceMap, useSpaces } from "@/features/spaces/api";
import { useCreateTask } from "@/features/tasks/api";
import { useIsDesktop } from "@/hooks/use-media-query";
import { describeDue } from "@/lib/dates";
import { rememberRecent, useRecent, type RecentItem } from "@/lib/recent";

import {
  FEW,
  MANY,
  useAddStepTo,
  useSearch,
  type SearchHit,
  type SearchOut,
} from "./api";
import { useDebounced } from "@/hooks/use-debounced";
import { useOpenPanel } from "@/lib/panel";

import { parseInput, parseQuickAdd, type AddKind } from "./parse";

const ICONS: Record<RecentItem["type"] | "step", typeof Search> = {
  task: SquareCheckBig,
  person: User,
  space: Layers,
  idea: Lightbulb,
  event: CalendarClock,
  step: ListChecks,
};

const ADD_KINDS: {
  kind: AddKind;
  prefix: string;
  label: string;
  hint: string;
}[] = [
  {
    kind: "task",
    prefix: "t",
    label: "Task",
    hint: "t Call the admin #horizon fri !high @sam",
  },
  {
    kind: "event",
    prefix: "e",
    label: "Event",
    hint: "e Club meeting tue 14:00-15:30 #horizon",
  },
  {
    kind: "idea",
    prefix: "i",
    label: "Idea",
    hint: "i Workshop on Docker #yacine",
  },
  { kind: "person", prefix: "p", label: "Person", hint: "p Full name" },
  { kind: "step", prefix: "s", label: "Step", hint: "s Buy paper ^poster" },
];

const GO = [
  { href: "/", label: "Home", icon: Home },
  { href: "/today", label: "Today", icon: Sun },
  { href: "/ideas", label: "Ideas", icon: Lightbulb },
  { href: "/people", label: "People", icon: Users },
  { href: "/spaces", label: "Spaces", icon: Layers },
];

/** Where a search hit opens. */
function toRecent(type: keyof SearchOut, hit: SearchHit): RecentItem {
  switch (type) {
    case "tasks":
      return {
        type: "task",
        id: hit.id,
        title: hit.title,
        href: `/spaces/${hit.space_id}?task=${hit.id}`,
      };
    case "people":
      return {
        type: "person",
        id: hit.id,
        title: hit.title,
        href: `/people/${hit.id}`,
      };
    case "spaces":
      return {
        type: "space",
        id: hit.id,
        title: hit.title,
        href: `/spaces/${hit.id}`,
      };
    case "ideas":
      return {
        type: "idea",
        id: hit.id,
        title: hit.title,
        href: `/ideas?space=${hit.space_id ?? "inbox"}`,
      };
    default:
      return {
        type: "event",
        id: hit.id,
        title: hit.title,
        href: `/today?date=${hit.subtitle}`,
      };
  }
}

const GROUPS: { key: keyof SearchOut; title: string }[] = [
  { key: "tasks", title: "Tasks" },
  { key: "people", title: "People" },
  { key: "spaces", title: "Spaces" },
  { key: "ideas", title: "Ideas" },
  { key: "events", title: "Events" },
];

const groupClass =
  "px-1 pb-1 [&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-micro [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:tracking-wide [&_[cmdk-group-heading]]:text-muted-text [&_[cmdk-group-heading]]:uppercase";

function Item({
  value,
  onSelect,
  icon: Icon,
  children,
  meta,
  action,
  disabled,
}: {
  value: string;
  onSelect: () => void;
  icon: typeof Search;
  children: React.ReactNode;
  meta?: React.ReactNode;
  /** e.g. an "Add" pill: shows the row is the button. */
  action?: React.ReactNode;
  disabled?: boolean;
}) {
  return (
    <Command.Item
      value={value}
      onSelect={onSelect}
      disabled={disabled}
      className="flex min-h-12 cursor-pointer items-center gap-3 rounded-lg px-3 text-body select-none data-[disabled=true]:cursor-default data-[disabled=true]:opacity-50 data-[selected=true]:bg-primary-soft lg:min-h-10"
    >
      <Icon className="size-4 shrink-0 text-muted-text" aria-hidden />
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {meta && (
        <span className="max-w-[45%] shrink-0 truncate text-meta text-muted-text">
          {meta}
        </span>
      )}
      {action}
    </Command.Item>
  );
}

/** The quick-add preview: on phone the details go under the title, so it stays whole. */
function PreviewItem({
  icon: Icon,
  children,
  meta,
  action,
  disabled,
  onSelect,
}: {
  icon: typeof Search;
  children: React.ReactNode;
  meta?: React.ReactNode;
  action: React.ReactNode;
  disabled?: boolean;
  onSelect: () => void;
}) {
  return (
    <Command.Item
      value="add"
      onSelect={onSelect}
      disabled={disabled}
      className="flex min-h-12 cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-body select-none data-[disabled=true]:cursor-default data-[disabled=true]:opacity-50 data-[selected=true]:bg-primary-soft lg:min-h-10 lg:py-0"
    >
      <Icon className="size-4 shrink-0 text-muted-text" aria-hidden />
      <span className="flex min-w-0 flex-1 flex-col lg:flex-row lg:items-center lg:gap-3">
        <span className="min-w-0 truncate lg:flex-1">{children}</span>
        {meta && (
          <span className="truncate text-meta text-muted-text lg:max-w-[45%] lg:shrink-0">
            {meta}
          </span>
        )}
      </span>
      {action}
    </Command.Item>
  );
}

function PaletteBody({
  initial,
  onDone,
}: {
  initial: string;
  onDone: () => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const { setHelpOpen, openPalette } = useShell();
  const isDesktop = useIsDesktop();
  const inputRef = useRef<HTMLInputElement>(null);
  const today = useToday();
  const spaces = useSpaces(false).data ?? [];
  const people = usePeople().data;
  const spaceMap = useSpaceMap();
  const recent = useRecent();
  const [value, setValue] = useState(initial);
  // A selection belongs to the rows it was made on: new rows (results
  // arrived, the text changed) start again at the first row.
  const [selected, setSelected] = useState({ rows: "", value: "" });
  const input = parseInput(value);
  const query = useDebounced(input.mode === "search" ? input.query : "", 150);
  // "Show more" belongs to the words it was asked for.
  const [moreFor, setMoreFor] = useState<string | null>(null);
  const more = moreFor === query;
  const search = useSearch(query, more ? MANY : FEW);

  const add =
    input.mode === "add" && today
      ? {
          kind: input.kind,
          ...parseQuickAdd(input.kind, input.rest, { spaces, today, people }),
        }
      : null;
  const stepSearch = useSearch(
    add?.kind === "step" ? (add.taskQuery ?? "") : "",
  );

  const createTask = useCreateTask();
  const createEvent = useCreateEvent();
  const createIdea = useCreateIdea();
  const createPerson = useCreatePerson();
  const addStep = useAddStepTo();
  const openPanel = useOpenPanel();

  // On a space page, new tasks go there unless #space says otherwise.
  const pageSpace = /^\/spaces\/([^/?]+)/.exec(pathname)?.[1];
  const taskSpace = add?.spaceId ?? pageSpace ?? spaces[0]?.id;

  const go = (item: RecentItem) => {
    rememberRecent(item);
    onDone();
    // A task opens over the current page, like everywhere else.
    if (item.type === "task") openPanel("task", item.id);
    else router.push(item.href);
  };
  // The global toast explains a failure; the palette comes back with the text.
  const retry = () => openPalette(value);
  const errors = add
    ? [
        ...add.errors,
        ...(add.kind === "task" && !taskSpace
          ? ["Create a space first: tasks live in spaces"]
          : []),
      ]
    : [];

  const saveIdea = (text: string, spaceId: string | null) =>
    createIdea
      .mutateAsync({ text, space_id: spaceId })
      .then(() => toast.success("Idea saved"), retry);

  const submit = (taskId?: string) => {
    if (!add || !add.title || errors.length > 0 || !today) return;
    if (add.kind === "step" && !taskId) return;
    const { title } = add;
    onDone();
    switch (add.kind) {
      case "task":
        if (!taskSpace) return;
        createTask
          .mutateAsync({
            title,
            space_id: taskSpace,
            due_date: add.due ?? null,
            ...(add.priority ? { priority: add.priority } : {}),
            ...(add.personIds ? { person_ids: add.personIds } : {}),
          })
          .then((task) => {
            const href = `/spaces/${task.space_id}?task=${task.id}`;
            rememberRecent({
              type: "task",
              id: task.id,
              title: task.title,
              href,
            });
            toast.success("Task added", {
              action: {
                label: "Open",
                onClick: () => openPanel("task", task.id),
              },
            });
          }, retry);
        return;
      case "event":
        createEvent
          .mutateAsync({
            title,
            date: add.due ?? today,
            start_time: add.start!,
            end_time: add.end ?? null,
            space_id: add.spaceId ?? null,
          })
          .then((event) => {
            toast.success("Event added", {
              action: {
                label: "Open",
                onClick: () => router.push(`/today?date=${event.date}`),
              },
            });
          }, retry);
        return;
      case "idea":
        saveIdea(title, add.spaceId ?? null);
        return;
      case "person":
        createPerson.mutateAsync({ full_name: title }).then((person) => {
          const href = `/people/${person.id}`;
          rememberRecent({
            type: "person",
            id: person.id,
            title: person.full_name,
            href,
          });
          toast.success(`${person.full_name} added`);
          router.push(href);
        }, retry);
        return;
      case "step":
        if (!taskId) return;
        addStep
          .mutateAsync({ taskId, title })
          .then(() => toast.success("Step added"), retry);
    }
  };

  const describe = () => {
    if (!add) return null;
    const bits: React.ReactNode[] = [];
    const space = spaceMap.get(
      (add.kind === "task" ? taskSpace : add.spaceId) ?? "",
    );
    if (space)
      bits.push(
        <span key="s" className="inline-flex items-center gap-1">
          <SpaceDot color={space.color} /> {space.name}
        </span>,
      );
    else if (add.kind === "idea") bits.push("Inbox");
    if (add.due && today)
      bits.push(
        add.kind === "event" && add.due === today
          ? "Today"
          : describeDue(add.due, today).label,
      );
    if (add.start) bits.push(add.end ? `${add.start}–${add.end}` : add.start);
    if (add.priority) bits.push(`${add.priority} priority`);
    for (const id of add.personIds ?? []) {
      const name = people?.find((p) => p.id === id)?.full_name;
      if (name) bits.push(`with ${name}`);
    }
    return bits.length ? (
      <span className="inline-flex items-center gap-2">
        {bits.map((b, i) => (
          <span key={i} className="inline-flex items-center gap-2">
            {i > 0 && <span aria-hidden>·</span>}
            {b}
          </span>
        ))}
      </span>
    ) : null;
  };

  const kindMeta = add ? ADD_KINDS.find((k) => k.kind === add.kind)! : null;
  const results = search.data;
  const hasResults = !!results && GROUPS.some((g) => results[g.key].length > 0);
  // A full group may have more behind it.
  const canShowMore =
    !more && !!results && GROUPS.some((g) => results[g.key].length >= FEW);
  const recentTasks = recent.filter((r) => r.type === "task");
  const stepTasks: { id: string; title: string; subtitle?: string | null }[] =
    add?.kind === "step" && add.taskQuery
      ? (stepSearch.data?.tasks ?? [])
      : recentTasks.map((r) => ({ id: r.id, title: r.title }));

  // Phone: the bottom nav already has Home, Today, People and Spaces.
  const goTo = isDesktop ? GO : GO.filter((g) => g.href === "/ideas");
  const typed = input.mode === "search" ? input.query : "";
  // Results for exactly what's typed (not the previous query, not mid-debounce).
  const fresh = typed === query && !search.isPlaceholderData;

  // Rows change as results arrive: keep the selection on a row that exists
  // (else Enter does nothing), defaulting to the first one. No selection
  // while results are stale, so Enter never opens the wrong thing.
  const rows: string[] =
    input.mode === "add"
      ? !add || !add.title
        ? []
        : add.kind === "step"
          ? stepTasks.map((t) => `step-${t.id}`)
          : ["add"]
      : typed.length === 0
        ? [
            ...recent.map((r) => `recent-${r.type}-${r.id}`),
            ...ADD_KINDS.map((k) => `new-${k.kind}`),
            ...goTo.map((g) => `go-${g.href}`),
            ...(isDesktop ? ["shortcuts"] : []),
          ]
        : typed.length >= 2 && fresh
          ? [
              ...GROUPS.flatMap(({ key }) =>
                (results?.[key] ?? []).map((h) => `${key}-${h.id}`),
              ),
              ...(canShowMore ? ["more"] : []),
              "as-task",
              "as-idea",
            ]
          : [];
  const rowsKey = rows.join("\n");
  const current =
    selected.rows === rowsKey && rows.includes(selected.value)
      ? selected.value
      : (rows[0] ?? "");
  const select = (v: string) => {
    if (rows.includes(v)) setSelected({ rows: rowsKey, value: v });
  };

  /** Phone: tap a token instead of finding #, ! or ^ on the symbol keyboard. */
  const tokens: string[] = !add
    ? []
    : add.kind === "task"
      ? ["#", "!", "today", "tomorrow"]
      : add.kind === "event"
        ? ["#", "today", "tomorrow"]
        : add.kind === "idea"
          ? ["#"]
          : add.kind === "step"
            ? ["^"]
            : [];
  const insert = (token: string) => {
    setValue(
      (v) => `${v.replace(/\s*$/, " ")}${token}${/^\w/.test(token) ? " " : ""}`,
    );
    inputRef.current?.focus();
  };

  return (
    <Command
      shouldFilter={false}
      loop
      // cmdk's Ctrl+J/K/N/P moves would swallow Ctrl+K (close the palette).
      vimBindings={false}
      label="Search or add"
      value={current}
      onValueChange={select}
      className="flex min-w-0 flex-col"
    >
      <div className="flex items-center gap-2 rounded-lg border border-input bg-surface px-3 focus-within:ring-2 focus-within:ring-ring">
        <Search className="size-4 shrink-0 text-muted-text" aria-hidden />
        <Command.Input
          ref={inputRef}
          value={value}
          onValueChange={setValue}
          autoFocus
          placeholder="Search or add…"
          className="h-12 min-w-0 flex-1 bg-transparent text-body text-text outline-none placeholder:text-muted-text lg:h-11"
        />
      </div>
      {kindMeta && (
        <p className="mt-2 px-1 text-meta text-muted-text">
          New {kindMeta.label.toLowerCase()} · e.g.{" "}
          <code className="font-mono text-micro">{kindMeta.hint}</code>
        </p>
      )}
      {!isDesktop && tokens.length > 0 && (
        <div className="mt-2 flex [scrollbar-width:none] gap-2 overflow-x-auto">
          {tokens.map((t) => (
            <button
              key={t}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => insert(t)}
              className="h-10 shrink-0 rounded-full border border-subtle px-3 text-meta font-medium text-muted-text focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              {t === "#"
                ? "# Space"
                : t === "!"
                  ? "! Priority"
                  : t === "^"
                    ? "^ Task"
                    : t}
            </button>
          ))}
        </div>
      )}
      <Command.List className="mt-2 max-h-[min(55dvh,26rem)] overflow-y-auto overscroll-contain">
        {add ? (
          <>
            <div aria-live="polite" className="px-3 text-meta text-muted-text">
              {errors.length > 0 && (
                <p className="py-2">{errors.join(" · ")}</p>
              )}
            </div>
            {add.kind === "step" ? (
              <Command.Group heading="Add the step to" className={groupClass}>
                {stepTasks.map((t) => (
                  <Item
                    key={t.id}
                    value={`step-${t.id}`}
                    icon={ListChecks}
                    disabled={!add.title}
                    onSelect={() => submit(t.id)}
                    meta={t.subtitle}
                  >
                    {add.title ? `“${add.title}” → ${t.title}` : t.title}
                  </Item>
                ))}
                {stepTasks.length === 0 && (
                  <p className="px-3 py-2 text-meta text-muted-text">
                    Add ^ and part of the task’s name, e.g. ^poster
                  </p>
                )}
              </Command.Group>
            ) : add.title ? (
              <Command.Group heading="Add" className={groupClass}>
                <PreviewItem
                  icon={ICONS[add.kind]}
                  disabled={errors.length > 0}
                  onSelect={() => submit()}
                  meta={describe()}
                  action={
                    <span className="flex h-8 shrink-0 items-center gap-1 rounded-full bg-primary px-3 text-meta font-medium text-primary-fg">
                      Add
                      <CornerDownLeft
                        className="hidden size-3.5 lg:block"
                        aria-hidden
                      />
                    </span>
                  }
                >
                  {kindMeta!.label}:{" "}
                  <strong className="font-semibold">{add.title}</strong>
                </PreviewItem>
              </Command.Group>
            ) : (
              <p className="px-3 py-3 text-meta text-muted-text">
                Type a title…
              </p>
            )}
          </>
        ) : typed.length >= 2 ? (
          <>
            {GROUPS.map(({ key, title }) =>
              results && results[key].length > 0 ? (
                <Command.Group key={key} heading={title} className={groupClass}>
                  {results[key].map((hit) => {
                    const item = toRecent(key, hit);
                    const space = spaceMap.get(hit.space_id ?? "");
                    return (
                      <Item
                        key={hit.id}
                        value={`${key}-${hit.id}`}
                        icon={ICONS[item.type]}
                        onSelect={() => go(item)}
                        meta={
                          hit.archived
                            ? "Archived"
                            : key === "people"
                              ? hit.subtitle
                              : key === "events" && hit.subtitle && today
                                ? describeDue(hit.subtitle, today, true).label
                                : key === "ideas"
                                  ? hit.subtitle === "converted"
                                    ? "Now a task"
                                    : hit.subtitle === "archived"
                                      ? "Archived"
                                      : (space?.name ?? "Inbox")
                                  : (space?.name ?? hit.subtitle)
                        }
                      >
                        {hit.title}
                      </Item>
                    );
                  })}
                </Command.Group>
              ) : null,
            )}
            {canShowMore && fresh && (
              <Item
                value="more"
                icon={ChevronDown}
                onSelect={() => setMoreFor(query)}
              >
                Show more results
              </Item>
            )}
            {!hasResults && (!fresh || search.isFetching) && (
              <div className="flex flex-col gap-1 p-1" aria-label="Searching">
                {[0, 1, 2].map((i) => (
                  <Skeleton key={i} className="h-12 rounded-lg lg:h-10" />
                ))}
              </div>
            )}
            {!hasResults && search.isError && !search.isFetching && (
              <InlineError
                what="Search"
                onRetry={() => search.refetch()}
                className="justify-center px-3 py-4"
              />
            )}
            {!hasResults && fresh && !search.isFetching && !search.isError && (
              <p className="px-3 py-4 text-center text-meta text-muted-text">
                Nothing matches “{typed}”.
              </p>
            )}
            <Command.Group heading="Add instead" className={groupClass}>
              <Item
                value="as-task"
                icon={Plus}
                onSelect={() => setValue(`t ${value.trim()} `)}
              >
                New task “{typed}”
              </Item>
              <Item
                value="as-idea"
                icon={Lightbulb}
                // Nothing else to fill in for an idea: save at once (one
                // Enter, user test 11). A task still opens its preview.
                // "#space" is read like in "i …"; an unclear one (or no
                // today yet) falls back to the "i …" preview with its error.
                onSelect={() => {
                  const text = value.trim();
                  const q = today
                    ? parseQuickAdd("idea", text, { spaces, today, people })
                    : null;
                  if (!q || !q.title || q.errors.length > 0)
                    return setValue(`i ${text} `);
                  onDone();
                  saveIdea(q.title, q.spaceId ?? null);
                }}
              >
                New idea “{typed}”
              </Item>
            </Command.Group>
          </>
        ) : (
          <>
            {recent.length > 0 && (
              <Command.Group heading="Recent" className={groupClass}>
                {recent.map((r) => (
                  <Item
                    key={`${r.type}-${r.id}`}
                    value={`recent-${r.type}-${r.id}`}
                    icon={ICONS[r.type]}
                    onSelect={() => go(r)}
                  >
                    {r.title}
                  </Item>
                ))}
              </Command.Group>
            )}
            <Command.Group heading="Add" className={groupClass}>
              {ADD_KINDS.map((k) => (
                <Item
                  key={k.kind}
                  value={`new-${k.kind}`}
                  icon={ICONS[k.kind]}
                  onSelect={() => setValue(`${k.prefix} `)}
                  meta={
                    isDesktop ? (
                      <Kbd>{k.prefix}</Kbd>
                    ) : (
                      <span className="font-mono">{k.prefix}…</span>
                    )
                  }
                >
                  New {k.label.toLowerCase()}
                </Item>
              ))}
            </Command.Group>
            <Command.Group heading="Go to" className={groupClass}>
              {goTo.map((g) => (
                <Item
                  key={g.href}
                  value={`go-${g.href}`}
                  icon={g.icon}
                  onSelect={() => {
                    onDone();
                    router.push(g.href);
                  }}
                  meta={<ArrowRight className="size-4" aria-hidden />}
                >
                  {g.label}
                </Item>
              ))}
              {isDesktop && (
                <Item
                  value="shortcuts"
                  icon={Keyboard}
                  onSelect={() => {
                    onDone();
                    setHelpOpen(true);
                  }}
                >
                  Keyboard shortcuts
                </Item>
              )}
            </Command.Group>
          </>
        )}
      </Command.List>
      <p className="mt-2 hidden items-center gap-1 px-1 text-micro text-muted-text lg:flex">
        <CornerDownLeft className="size-3" aria-hidden /> to choose · ↑↓ to move
        · Esc to close
      </p>
    </Command>
  );
}

/** Ctrl/Cmd+K, "/" or the search buttons: search everything or quick-add with a prefix. */
export function CommandPalette() {
  const { palette, closePalette } = useShell();
  return (
    <ResponsiveDialog
      open={palette.open}
      onOpenChange={(open) => !open && closePalette()}
      title="Search or add"
      className="sm:max-w-xl"
    >
      {palette.open && (
        <PaletteBody
          key={palette.text}
          initial={palette.text}
          onDone={closePalette}
        />
      )}
    </ResponsiveDialog>
  );
}
