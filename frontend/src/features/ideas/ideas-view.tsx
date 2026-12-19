"use client";

import {
  Archive,
  ArrowLeft,
  ArchiveRestore,
  ArrowRightLeft,
  Check,
  ChevronDown,
  Inbox,
  Lightbulb,
  MoreVertical,
  Pencil,
  Share2,
  SquareCheckBig,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { ResponsiveDialog } from "@/components/responsive-dialog";
import { Page, PageHeader } from "@/components/shell/page-header";
import { SpaceDot } from "@/components/space";
import { SpacePicker } from "@/components/space-picker";
import { EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useMeta } from "@/features/meta/api";
import { useSpaceMap, useSpaces } from "@/features/spaces/api";
import { DepartmentChips } from "@/features/tasks/panel/move";
import { useHydrated } from "@/hooks/use-hydrated";
import { useIsDesktop } from "@/hooks/use-media-query";
import type { Idea } from "@/lib/api";
import { formatAgo, localDate } from "@/lib/dates";
import { useOpenPanel } from "@/lib/panel";
import { spaceStyle } from "@/lib/spaces";
import { cn } from "@/lib/utils";
import { SHARE_PARAMS, sharedText } from "@/lib/share";

import {
  useConvertIdea,
  useCreateIdea,
  useDeleteIdea,
  useIdeas,
  useUpdateIdea,
} from "./api";
import { filterFromParams, snippet, toColumns, type IdeaFilter } from "./logic";

const MAX = 5000;

// --- Capture -------------------------------------------------------------------

/** One compact "Save to" chip: Inbox or a space (a row of chips would look like the filter). */
function SaveTo({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (id: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const spaces = useSpaces(false).data ?? [];
  const current = spaces.find((s) => s.id === value);
  const options = [
    { id: null, name: "Inbox", color: null },
    ...spaces.map((s) => ({ id: s.id, name: s.name, color: s.color })),
  ];
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="flex h-12 min-w-0 items-center gap-1.5 rounded-full border border-subtle px-3 text-meta font-medium text-muted-text hover:text-text focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none lg:h-9"
        >
          <span className="shrink-0">Save to</span>
          {current ? (
            <SpaceDot color={current.color} />
          ) : (
            <Inbox className="size-4 shrink-0" aria-hidden />
          )}
          <span className="truncate text-text">{current?.name ?? "Inbox"}</span>
          <ChevronDown className="size-4 shrink-0" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-1">
        <div role="radiogroup" aria-label="Save to">
          {options.map((o) => (
            <button
              key={o.id ?? "inbox"}
              type="button"
              role="radio"
              aria-checked={value === o.id}
              onClick={() => {
                onChange(o.id);
                setOpen(false);
              }}
              className="flex min-h-12 w-full items-center gap-2 rounded-md px-2 text-left hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none lg:min-h-9"
            >
              {o.id ? (
                <SpaceDot color={o.color} />
              ) : (
                <Inbox className="size-4 text-muted-text" aria-hidden />
              )}
              <span className="flex-1 truncate">{o.name}</span>
              {value === o.id && (
                <Check className="size-4 text-primary" aria-hidden />
              )}
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** Quick capture: Enter saves, Shift+Enter is a new line. Space optional. */
function Capture({
  defaultSpace,
  initial,
  focus,
  onArrived,
}: {
  defaultSpace: string | null;
  /** Text shared from another app (share target). */
  initial?: string | null;
  /** The "New idea" app shortcut: start typing at once. */
  focus?: boolean;
  onArrived?: () => void;
}) {
  const create = useCreateIdea();
  const [text, setText] = useState(initial ?? "");
  const [fromShare] = useState(!!initial);
  useEffect(() => {
    if (initial || focus) onArrived?.();
    // On mount only: the box has taken what arrived.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [spaceId, setSpaceId] = useState<string | null>(defaultSpace);
  const [spaceFor, setSpaceFor] = useState(defaultSpace);
  const ref = useRef<HTMLTextAreaElement>(null);
  // Switching the filter to a space makes it the default for new ideas.
  if (defaultSpace !== spaceFor) {
    setSpaceFor(defaultSpace);
    setSpaceId(defaultSpace);
  }

  const save = () => {
    const value = text.trim();
    if (!value) return;
    create
      .mutateAsync({ text: value, space_id: spaceId })
      .then(() => toast.success("Idea saved"))
      .catch(() => setText((t) => t || value)); // keep it to retry
    setText("");
    ref.current?.focus();
  };

  return (
    <form
      className="mb-6 rounded-card border border-subtle bg-surface p-3 shadow-card focus-within:ring-2 focus-within:ring-ring"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      {fromShare && text.trim() && (
        <p className="mb-1 flex items-center gap-1.5 px-1 text-meta text-muted-text">
          <Share2 className="size-4" aria-hidden />
          Shared from another app: pick a space, then Save
        </p>
      )}
      <Textarea
        ref={ref}
        autoFocus={focus || !!initial}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            save();
          }
        }}
        maxLength={MAX}
        rows={Math.min(6, Math.max(2, text.split("\n").length))}
        placeholder="Capture an idea…"
        aria-label="New idea"
        enterKeyHint="done"
        className="resize-none border-0 bg-transparent px-1 text-body shadow-none focus-visible:ring-0 dark:bg-transparent"
      />
      <div className="mt-2 flex items-center justify-between gap-2">
        <SaveTo value={spaceId} onChange={setSpaceId} />
        <Button type="submit" disabled={!text.trim()} className="shrink-0">
          Save
        </Button>
      </div>
    </form>
  );
}

// --- Filter --------------------------------------------------------------------

function FilterChips({ value }: { value: IdeaFilter }) {
  const router = useRouter();
  const pathname = usePathname();
  const fetched = useSpaces(false).data;
  // Space chips appear after hydration (see useHydrated).
  const hydrated = useHydrated();
  const spaces = (hydrated && fetched) || [];
  const go = (query: string) =>
    router.replace(query ? `${pathname}?${query}` : pathname, {
      scroll: false,
    });
  const chip = (
    key: string,
    label: React.ReactNode,
    pressed: boolean,
    query: string,
  ) => (
    <button
      key={key}
      type="button"
      aria-pressed={pressed}
      onClick={() => go(query)}
      className={cn(
        "flex h-12 min-w-12 shrink-0 items-center justify-center gap-1.5 rounded-full border px-3 text-meta font-medium whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none lg:h-9",
        pressed
          ? "border-transparent bg-primary-soft text-primary-soft-fg"
          : "border-subtle bg-surface text-muted-text hover:text-text",
      )}
    >
      {label}
    </button>
  );
  const isAll = value.status === "open" && !value.space_id && !value.inbox;
  return (
    <div
      role="group"
      aria-label="Show"
      className="-mx-4 mb-4 flex snap-x [scrollbar-width:none] gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:flex-wrap lg:px-0"
    >
      {chip("all", "All", isAll, "")}
      {chip(
        "inbox",
        <>
          <Inbox className="size-4" aria-hidden /> Inbox
        </>,
        !!value.inbox,
        "space=inbox",
      )}
      {spaces.map((s) =>
        chip(
          s.id,
          <>
            <SpaceDot color={s.color} /> {s.name}
          </>,
          value.space_id === s.id,
          `space=${s.id}`,
        ),
      )}
      {chip(
        "archived",
        <>
          <Archive className="size-4" aria-hidden /> Archived
        </>,
        value.status === "archived",
        "view=archived",
      )}
    </div>
  );
}

// --- Cards ---------------------------------------------------------------------

type CardActions = {
  onEdit: (idea: Idea) => void;
  onConvert: (idea: Idea) => void;
  onArchive: (idea: Idea, archived: boolean) => void;
  onDelete: (idea: Idea) => void;
};

function IdeaCard({ idea, actions }: { idea: Idea; actions: CardActions }) {
  const meta = useMeta().data;
  const space = useSpaceMap().get(idea.space_id ?? "");
  const archived = idea.status === "archived";
  const day = meta ? localDate(idea.created_at, meta.timezone) : null;
  const name = snippet(idea.text);
  return (
    <li
      style={space ? spaceStyle(space.color) : undefined}
      className={cn(
        "relative rounded-card border shadow-card",
        // A space-colour edge (like the Spaces list) keeps close tints apart.
        space
          ? "border-l-4 border-space/30 border-l-space bg-space/10"
          : "border-subtle bg-surface",
      )}
    >
      <button
        type="button"
        onClick={() => actions.onEdit(idea)}
        aria-label={`Edit idea: ${name}`}
        className="block w-full rounded-card p-3 pr-12 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <span
          className={cn(
            "line-clamp-[12] text-body break-words whitespace-pre-line",
            archived && "text-muted-text",
          )}
        >
          {idea.text}
        </span>
        <span className="mt-3 flex min-w-0 items-center gap-1.5 text-micro text-muted-text">
          {space ? (
            <>
              <SpaceDot color={space.color} />
              <span className="truncate">{space.name}</span>
            </>
          ) : (
            <>
              <Inbox className="size-3.5 shrink-0" aria-hidden />
              <span>Inbox</span>
            </>
          )}
          {day && meta && (
            <span className="ml-auto shrink-0">
              {formatAgo(day, meta.today)}
            </span>
          )}
        </span>
      </button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-lg"
            aria-label={`More for “${name}”`}
            className="absolute top-0 right-0 size-12 rounded-card lg:size-10"
          >
            <MoreVertical />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            className="min-h-12 lg:min-h-8"
            onSelect={() => actions.onEdit(idea)}
          >
            <Pencil /> Edit
          </DropdownMenuItem>
          <DropdownMenuItem
            className="min-h-12 lg:min-h-8"
            onSelect={() => actions.onConvert(idea)}
          >
            <SquareCheckBig /> Make it a task…
          </DropdownMenuItem>
          <DropdownMenuItem
            className="min-h-12 lg:min-h-8"
            onSelect={() => actions.onArchive(idea, !archived)}
          >
            {archived ? <ArchiveRestore /> : <Archive />}
            {archived ? "Back to ideas" : "Archive"}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            className="min-h-12 lg:min-h-8"
            onSelect={() => actions.onDelete(idea)}
          >
            <Trash2 /> Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}

/** Masonry that reads left to right: item i goes to column i % n. */
function Masonry({ ideas, actions }: { ideas: Idea[]; actions: CardActions }) {
  const columns = toColumns(ideas, useIsDesktop() ? 3 : 2);
  return (
    <div className="flex items-start gap-3">
      {columns.map((column, i) => (
        <ul key={i} className="flex min-w-0 flex-1 flex-col gap-3">
          {column.map((idea) => (
            <IdeaCard key={idea.id} idea={idea} actions={actions} />
          ))}
        </ul>
      ))}
    </div>
  );
}

function MasonrySkeleton() {
  const heights = ["h-28", "h-20", "h-36", "h-24"];
  return (
    <div className="flex gap-3" role="status" aria-label="Loading">
      {[0, 1].map((c) => (
        <div key={c} className="flex flex-1 flex-col gap-3">
          {heights.map((_, i) => (
            <Skeleton
              key={i}
              className={cn("rounded-card", heights[(i + c) % heights.length])}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

// --- Dialogs -------------------------------------------------------------------

const label = "flex flex-col gap-1.5 text-meta font-medium text-muted-text";

/** Phone: the actions stay above the fold while the form scrolls. */
const stickyActions =
  "sticky bottom-0 flex gap-2 bg-surface pt-2 max-lg:-bottom-4 max-lg:-mx-4 max-lg:-mb-4 max-lg:border-t max-lg:border-subtle max-lg:px-4 max-lg:pb-4";

function EditForm({
  idea,
  onDone,
  onConvert,
}: {
  idea: Idea;
  onDone: () => void;
  onConvert: () => void;
}) {
  const update = useUpdateIdea();
  const [text, setText] = useState(idea.text);
  const [spaceId, setSpaceId] = useState(idea.space_id);
  const changed = text.trim() !== idea.text || spaceId !== idea.space_id;
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!text.trim()) return;
        if (changed) {
          update.mutate({
            idea,
            patch: { text: text.trim(), space_id: spaceId },
          });
          toast.success(
            spaceId !== idea.space_id ? "Idea moved" : "Idea saved",
          );
        }
        onDone();
      }}
    >
      <label className={label}>
        Idea
        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={MAX}
          rows={Math.min(12, Math.max(4, text.split("\n").length + 1))}
          className="text-body text-text"
        />
      </label>
      <div className="flex flex-col gap-1.5">
        <span className="flex items-center gap-1.5 text-meta font-medium text-muted-text">
          <ArrowRightLeft className="size-3.5" aria-hidden /> Space
        </span>
        <SpacePicker
          value={spaceId}
          onChange={setSpaceId}
          allowNone
          noneLabel="Inbox"
        />
      </div>
      <div className={stickyActions}>
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="flex-1"
          onClick={onConvert}
        >
          <SquareCheckBig /> Make it a task
        </Button>
        <Button
          type="submit"
          size="lg"
          className="flex-1"
          disabled={!text.trim()}
        >
          {changed ? "Save" : "Done"}
        </Button>
      </div>
    </form>
  );
}

function ConvertForm({ idea, onDone }: { idea: Idea; onDone: () => void }) {
  const openPanel = useOpenPanel();
  const convert = useConvertIdea();
  // An inbox idea has no space yet: pick one on purpose.
  const [spaceId, setSpaceId] = useState<string | null>(idea.space_id);
  const [departmentId, setDepartmentId] = useState<string | null>(null);
  // Filled in with the first line (as a placeholder it looked empty). The
  // title shown is the title saved; emptied, the server derives one.
  const [title, setTitle] = useState(() =>
    idea.text.trim().split(/\r?\n/)[0].trim().slice(0, 200),
  );
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!spaceId) return;
        convert
          .mutateAsync({
            idea,
            body: {
              space_id: spaceId,
              department_id: departmentId,
              ...(title.trim() ? { title: title.trim() } : {}),
            },
          })
          .then(({ task }) =>
            toast.success("Task created", {
              action: {
                label: "Open",
                onClick: () => openPanel("task", task.id),
              },
            }),
          )
          .catch(() => {}); // the global error toast explains it
        onDone();
      }}
    >
      <p className="line-clamp-3 rounded-lg bg-muted px-3 py-2 text-meta whitespace-pre-line text-muted-text">
        {idea.text}
      </p>
      <label className={label}>
        Task title
        <Input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={200}
          placeholder="The idea’s first line"
          className="text-text"
        />
      </label>
      <div className="flex flex-col gap-1.5">
        <span className="text-meta font-medium text-muted-text">Space</span>
        <SpacePicker
          value={spaceId}
          onChange={(id) => {
            setSpaceId(id);
            setDepartmentId(null);
          }}
        />
      </div>
      {spaceId && (
        <div className="flex flex-col gap-1.5">
          <span className="text-meta font-medium text-muted-text">
            Department
          </span>
          <DepartmentChips
            spaceId={spaceId}
            value={departmentId}
            onChange={setDepartmentId}
          />
        </div>
      )}
      <div className={stickyActions}>
        <Button type="submit" size="lg" className="flex-1" disabled={!spaceId}>
          {spaceId ? "Create task" : "Pick a space"}
        </Button>
      </div>
    </form>
  );
}

type DialogState = { mode: "edit" | "convert"; idea: Idea } | null;

// --- Page ----------------------------------------------------------------------

export function IdeasSkeleton() {
  return (
    <Page className="max-w-4xl">
      <PageHeader title="Ideas" />
      <MasonrySkeleton />
    </Page>
  );
}

/**
 * Arriving from the share sheet or the "New idea" shortcut: read the URL once,
 * then tidy it (Back or a reload shouldn't bring the text back).
 */
function useArrival(params: URLSearchParams, loaded: boolean) {
  const router = useRouter();
  const pathname = usePathname();
  const [arrival, setArrival] = useState(() => ({
    shared: sharedText(params, MAX),
    focus: params.get("add") === "idea",
  }));
  const tidied = useRef(false);
  // Tidy only once the page has loaded: if the session expired, the redirect
  // to login keeps the shared text in its `next` URL.
  useEffect(() => {
    if (tidied.current || !loaded) return;
    tidied.current = true;
    const next = new URLSearchParams(params.toString());
    if (![...SHARE_PARAMS, "add"].some((k) => next.has(k))) return;
    for (const k of [...SHARE_PARAMS, "add"]) next.delete(k);
    const query = next.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, {
      scroll: false,
    });
  }, [loaded, params, pathname, router]);
  /** The capture box took it: switching filters later won't fill it again. */
  const consume = () => setArrival({ shared: null, focus: false });
  return { ...arrival, consume };
}

export function IdeasView() {
  const params = useSearchParams();
  const filter = filterFromParams(params);
  const ideas = useIdeas(filter);
  const arrival = useArrival(params, ideas.isSuccess);
  const spaces = useSpaceMap();
  const update = useUpdateIdea();
  const remove = useDeleteIdea();
  const [dialog, setDialog] = useState<DialogState>(null);
  const [open, setOpen] = useState(false);

  const show = (next: NonNullable<DialogState>) => {
    setDialog(next);
    setOpen(true);
  };

  const actions: CardActions = {
    onEdit: (idea) => show({ mode: "edit", idea }),
    onConvert: (idea) => show({ mode: "convert", idea }),
    onArchive: (idea, archive) => {
      const before = archive ? "open" : "archived";
      const after = archive ? "archived" : "open";
      update.mutate({ idea, patch: { status: after } });
      toast.success(archive ? "Idea archived" : "Back in your ideas", {
        action: {
          label: "Undo",
          // Same scope as the first write, so it runs after it.
          onClick: () =>
            update.mutate({
              idea: { ...idea, status: after },
              patch: { status: before },
            }),
        },
      });
    },
    onDelete: (idea) => {
      const toastId = `idea-deleted-${idea.id}`;
      // The toast closes when the delete is sent (e.g. the app went to the background).
      const undo = remove(idea, () => toast.dismiss(toastId));
      toast.success("Idea deleted", {
        id: toastId,
        action: {
          label: "Undo",
          onClick: () => {
            if (!undo()) toast.error("Already deleted");
          },
        },
      });
    },
  };

  const spaceName = filter.space_id
    ? (spaces.get(filter.space_id)?.name ?? "this space")
    : null;
  const count = ideas.data?.length;
  const isAll = filter.status === "open" && !filter.space_id && !filter.inbox;

  return (
    <Page className="max-w-4xl">
      {/* Phone: Ideas opens from the Spaces tab (which stays highlighted), so
          the way back says so (user test polish). Desktop has the sidebar. */}
      <Button
        variant="ghost"
        asChild
        className="-mt-2 mb-1 -ml-3 text-muted-text lg:hidden"
      >
        <Link href="/spaces">
          <ArrowLeft /> Spaces
        </Link>
      </Button>
      <PageHeader
        title="Ideas"
        subtitle={
          count === undefined
            ? undefined
            : `${count} ${filter.status === "archived" ? "archived" : count === 1 ? "idea" : "ideas"}`
        }
      />
      {filter.status === "open" && (
        <Capture
          defaultSpace={filter.space_id ?? null}
          initial={arrival.shared}
          focus={arrival.focus}
          onArrived={arrival.consume}
        />
      )}
      <FilterChips value={filter} />

      {ideas.isPending ? (
        <MasonrySkeleton />
      ) : ideas.isError ? (
        <EmptyState
          icon={Lightbulb}
          title="Ideas didn’t load"
          hint={ideas.error.message}
          action={<Button onClick={() => ideas.refetch()}>Try again</Button>}
        />
      ) : ideas.data.length === 0 ? (
        <EmptyState
          icon={filter.status === "archived" ? Archive : Lightbulb}
          title={
            filter.status === "archived"
              ? "Nothing archived"
              : spaceName
                ? `No ideas for ${spaceName} yet`
                : filter.inbox
                  ? "Inbox zero"
                  : "No ideas yet"
          }
          hint={
            filter.status === "archived"
              ? "Archived ideas wait here until you need them again."
              : "Write anything in the box above. Enter saves it."
          }
          action={
            !isAll && (
              <Button variant="outline" asChild>
                <Link href="/ideas">Show all ideas</Link>
              </Button>
            )
          }
        />
      ) : (
        <Masonry ideas={ideas.data} actions={actions} />
      )}

      <ResponsiveDialog
        open={open}
        onOpenChange={setOpen}
        title={dialog?.mode === "convert" ? "Make it a task" : "Edit idea"}
      >
        {open && dialog?.mode === "edit" && (
          <EditForm
            key={dialog.idea.id}
            idea={dialog.idea}
            onDone={() => setOpen(false)}
            onConvert={() => setDialog({ mode: "convert", idea: dialog.idea })}
          />
        )}
        {open && dialog?.mode === "convert" && (
          <ConvertForm
            key={dialog.idea.id}
            idea={dialog.idea}
            onDone={() => setOpen(false)}
          />
        )}
      </ResponsiveDialog>
    </Page>
  );
}
