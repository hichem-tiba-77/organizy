"use client";

import { useSingleFlight } from "@/lib/single-flight";
import { cn } from "@/lib/utils";
import {
  CalendarClock,
  ChevronDown,
  Flag,
  Hourglass,
  Lightbulb,
  ListChecks,
  Repeat,
  SquareCheckBig,
  User,
} from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { DateChips } from "@/components/date-chips";
import { chipClass } from "@/components/chip";
import { PRIORITY_META, PriorityPill, StatusPill } from "@/components/pills";
import { ResponsiveDialog } from "@/components/responsive-dialog";
import { SpacePicker } from "@/components/space-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useCreateIdea } from "@/features/ideas/api";
import { useToday } from "@/features/meta/api";
import {
  dropTokens,
  parseQuickAdd,
  type Priority,
} from "@/features/palette/parse";
import { usePeople } from "@/features/people/api";
import { useSpaces } from "@/features/spaces/api";
import { useCreateTask } from "@/features/tasks/api";
import { useCreatePin } from "@/features/today/api";
import { formatShortDate, formatWeekdayShort } from "@/lib/dates";
import { useDebounced } from "@/hooks/use-debounced";
import { putDraft, useDraft } from "@/lib/drafts";
import { useOpenPanel } from "@/lib/panel";
import { DepartmentChips } from "@/features/tasks/panel/move";
import { WaitingBlock } from "@/features/tasks/panel/waiting";
import {
  keepOpen,
  lastSpace,
  rememberKeepOpen,
  rememberSpace,
} from "@/lib/quick-add-prefs";

import { useShell, type QuickAddKind } from "./shell-context";

const KINDS: { kind: QuickAddKind; label: string; icon: typeof Lightbulb }[] = [
  { kind: "task", label: "Task", icon: SquareCheckBig },
  { kind: "idea", label: "Idea", icon: Lightbulb },
];

type Waiting = {
  waiting_on_person_id: string | null;
  waiting_on_text: string | null;
  nudge_on: string | null;
};
const NOT_WAITING: Waiting = {
  waiting_on_person_id: null,
  waiting_on_text: null,
  nudge_on: null,
};
const PRIORITY_CHOICES: Priority[] = ["low", "medium", "high"];

/** A whole-row switch: the label is the 48dp target. */
function SwitchRow({
  checked,
  onChange,
  icon: Icon,
  children,
  className,
}: {
  checked: boolean;
  onChange: (on: boolean) => void;
  icon: typeof Lightbulb;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label
      className={cn(
        "flex min-h-12 cursor-pointer items-center gap-2 text-meta font-medium text-muted-text lg:min-h-10",
        className,
      )}
    >
      <Icon className="size-4 shrink-0" aria-hidden />
      <span className="flex-1">{children}</span>
      <Switch checked={checked} onCheckedChange={onChange} />
    </label>
  );
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** What the page Quick add is opened from suggests: a space page gives the
 * space, a person's page the person, Today (and its ?date=) the day to pin
 * the new task to ("today" when no date is in the address). */
type PageContext = { spaceId?: string; personId?: string; pinDate?: string };

function usePageContext(): PageContext {
  const pathname = usePathname() ?? "";
  const params = useSearchParams();
  const [, section, id] = pathname.split("/");
  if (section === "spaces" && id) return { spaceId: id };
  if (section === "people" && id) return { personId: id };
  if (section === "today") {
    const date = params?.get("date");
    return { pinDate: date && ISO_DATE.test(date) ? date : "today" };
  }
  return {};
}

function QuickAddForm({
  initialKind,
  initialSpace,
  page,
}: {
  initialKind: QuickAddKind;
  initialSpace?: string;
  page: PageContext;
}) {
  const { closeQuickAdd, openPalette } = useShell();
  const openPanel = useOpenPanel();
  const today = useToday();
  const { data: spaces = [] } = useSpaces();
  const { data: people, isPending: peopleLoading } = usePeople();
  const [kind, setKind] = useState(initialKind);
  // Closed by accident (a tap outside): the text is still there next time.
  const [text, setText] = useDraft(`quick-add:${kind}`);
  const [spaceId, setSpaceId] = useState<string | null>(
    initialSpace ?? page.spaceId ?? null,
  );
  // From a person's page, the task is linked to that person (can be removed).
  const [pagePerson, setPagePerson] = useState(page.personId);
  const pagePersonName = people?.find((p) => p.id === pagePerson)?.full_name;
  // From Today, the task is pinned to the day being viewed (switch, on).
  const pinDate = page.pinDate === "today" ? today : page.pinDate;
  const [pinOn, setPinOn] = useState(true);
  const pinLabel =
    pinDate && today
      ? pinDate === today
        ? "today"
        : `${formatWeekdayShort(pinDate)} ${formatShortDate(pinDate, today)}`
      : "";
  const createPin = useCreatePin();
  const waitingRef = useRef<HTMLDivElement>(null);
  const [due, setDue] = useState<string | null>(null);
  const [priority, setPriority] = useState<Priority>("medium");
  const [waiting, setWaiting] = useState(false);
  // Folded: most tasks only need a title, a space and a date.
  const [more, setMore] = useState(false);
  const [department, setDepartment] = useState<{
    space: string;
    id: string | null;
  } | null>(null);
  const [waitingOn, setWaitingOn] = useState<Waiting>(NOT_WAITING);
  // Turning "Waiting on someone" on opens fields below the fold on a phone:
  // bring them into view so the switch visibly did something.
  useEffect(() => {
    if (!waiting) return;
    const reduce = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    waitingRef.current?.scrollIntoView?.({
      block: "nearest",
      behavior: reduce ? "auto" : "smooth",
    });
  }, [waiting]);
  // A new key empties the waiting block after an add that keeps the sheet open.
  const [round, setRound] = useState(0);
  const [keep, setKeep] = useState(keepOpen);
  const input = useRef<HTMLInputElement>(null);
  const createTask = useCreateTask();
  const createIdea = useCreateIdea();
  const [once, pending] = useSingleFlight();

  // Tasks need a space: the one picked, else the last one used, else the first.
  const taskSpace = spaceId ?? lastSpace(spaces) ?? spaces[0]?.id ?? null;
  // In a task title, #space, !priority and @person win over the chips. Date
  // words stay in the title: the Due chips set the date here.
  const ctx = { spaces, today: today ?? "", people, dates: false };
  const parsed = kind === "task" ? parseQuickAdd("task", text, ctx) : null;
  const space = parsed?.spaceId ?? taskSpace;
  const level = parsed?.priority ?? priority;
  // A department belongs to the space it was picked in.
  const departments = spaces.find((s) => s.id === space)?.departments ?? [];
  const departmentId =
    department && department.space === space ? department.id : null;
  const title = parsed ? parsed.title : text.trim();
  const errors = parsed?.errors ?? [];
  // An @name can't be read before People loads: wait rather than save it as text.
  const waitForPeople =
    kind === "task" &&
    peopleLoading &&
    (/(^|\s)@\S/.test(text) || !!page.personId);
  // On Today, the day to pin to is the server's today: wait for it rather
  // than silently skip the pin.
  const waitForDay = kind === "task" && !!page.pinDate && !pinDate;
  // Errors show once typing pauses, so "@sa matches…" isn't flashed (and
  // read aloud) halfway through "@samira".
  const errorText = errors.join(" · ");
  const settled = useDebounced(errorText, 600);
  const shownError = errorText && settled === errorText ? errorText : "";
  const linked = (parsed?.personIds ?? [])
    .map((id) => people?.find((p) => p.id === id)?.full_name)
    .filter(Boolean);
  const read = [
    parsed?.spaceId && spaces.find((s) => s.id === parsed.spaceId)?.name,
    parsed?.priority && `${PRIORITY_META[parsed.priority].label} priority`,
    ...linked.map((name) => `with ${name}`),
  ].filter(Boolean);

  // Picking a chip drops the matching word from the text, so the chip wins.
  const pick = (field: "spaceId" | "priority") =>
    setText(dropTokens(text, field, ctx));

  // `problem`: saved, but something after it failed (shown as an error).
  const added = (message: string, taskId?: string, problem = false) => {
    const notify = problem ? toast.error : toast.success;
    const action = taskId
      ? {
          label: "Open",
          onClick: () => {
            closeQuickAdd();
            openPanel("task", taskId);
          },
        }
      : undefined;
    if (!keep) {
      setText("");
      notify(message, { action });
      closeQuickAdd();
      return;
    }
    // Ready for the next one: same space, date and priority; new text.
    notify(message, { id: "quick-add", action });
    setText("");
    setWaiting(false);
    setWaitingOn(NOT_WAITING);
    setRound((r) => r + 1);
    input.current?.focus();
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title || pending || errors.length > 0 || waitForPeople || waitForDay)
      return;
    if (kind === "task") {
      if (!space) return;
      const personIds = [
        ...new Set([
          // Only a person the sheet shows (People loaded) is linked.
          ...(pagePerson && pagePersonName ? [pagePerson] : []),
          ...(parsed?.personIds ?? []),
        ]),
      ];
      const pinTo = pinDate && pinOn ? pinDate : null;
      once(() =>
        createTask
          .mutateAsync({
            title,
            space_id: space,
            ...(departmentId ? { department_id: departmentId } : {}),
            due_date: due,
            priority: level,
            ...(waiting ? { status: "waiting" as const, ...waitingOn } : {}),
            ...(personIds.length > 0 ? { person_ids: personIds } : {}),
          })
          .then(async (task) => {
            rememberSpace(task.space_id);
            // The task is saved either way: a failed pin is only reported.
            const pin =
              pinTo === null
                ? "none"
                : await createPin
                    .mutateAsync({ date: pinTo, task_id: task.id })
                    .then(() => "pinned" as const)
                    .catch(() => "failed" as const);
            if (pin === "failed") {
              added("Task added, but it couldn’t be pinned", task.id, true);
              return;
            }
            added(
              keep
                ? `Added “${task.title}”`
                : pin === "pinned"
                  ? `Task added to ${pinLabel === "today" ? "Today" : pinLabel}`
                  : "Task added",
              task.id,
            );
          }),
      );
    } else {
      once(() =>
        createIdea
          .mutateAsync({ text: title, space_id: spaceId })
          .then(() => added("Idea saved")),
      );
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <div
        role="radiogroup"
        aria-label="What to add"
        className="grid grid-cols-2 gap-1 rounded-lg bg-surface-sunken p-1"
      >
        {KINDS.map(({ kind: k, label, icon: Icon }) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={kind === k}
            onClick={() => {
              // What is typed comes along to the other kind.
              if (k !== kind && text) {
                putDraft(`quick-add:${k}`, text);
                setText("");
              }
              setKind(k);
              input.current?.focus();
            }}
            className={cn(
              "flex h-12 items-center justify-center gap-2 rounded-md text-meta font-medium text-muted-text focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none lg:h-10",
              kind === k &&
                "bg-surface text-text shadow-card dark:bg-surface-raised dark:ring-1 dark:ring-strong",
            )}
          >
            <Icon className="size-4" aria-hidden />
            {label}
          </button>
        ))}
      </div>
      {/* The other three kinds have their own quick syntax in the palette. */}
      <div className="-mt-2 flex items-center gap-1 text-meta text-muted-text">
        <span className="mr-1">Or add</span>
        {(
          [
            ["e ", "an event", CalendarClock],
            ["p ", "a person", User],
            ["s ", "a step", ListChecks],
          ] as const
        ).map(([prefix, label, Icon]) => (
          <button
            key={prefix}
            type="button"
            onClick={() => {
              closeQuickAdd();
              openPalette(prefix);
            }}
            className="flex h-12 items-center gap-1.5 rounded-full px-2.5 font-medium text-primary hover:bg-primary-soft focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none lg:h-9"
          >
            <Icon className="size-4" aria-hidden />
            {label}
          </button>
        ))}
      </div>
      <div className="flex flex-col gap-1.5">
        <Input
          ref={input}
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={
            kind === "task" ? "What needs doing?" : "Capture an idea…"
          }
          aria-label={kind === "task" ? "Task title" : "Idea"}
          aria-describedby="quick-add-read"
          maxLength={kind === "task" ? 200 : 2000}
        />
        <p
          id="quick-add-read"
          aria-live="polite"
          className="text-micro text-muted-text"
        >
          {shownError
            ? shownError
            : errors.length > 0
              ? null
              : read.length > 0
                ? `From your text: ${read.join(" · ")}`
                : kind === "task"
                  ? "Tip: #space, !high and @name work here too"
                  : null}
        </p>
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-meta font-medium text-muted-text">Space</span>
        <SpacePicker
          value={kind === "task" ? space : spaceId}
          onChange={(id) => {
            if (kind === "task") pick("spaceId");
            setSpaceId(id);
          }}
          allowNone={kind === "idea"}
          noneLabel="Inbox"
        />
      </div>
      {kind === "task" && (
        <>
          <div className="flex flex-col gap-2">
            <span className="text-meta font-medium text-muted-text">Due</span>
            <DateChips value={due} onChange={setDue} today={today} />
          </div>
          {pinDate && (
            <SwitchRow checked={pinOn} onChange={setPinOn} icon={CalendarClock}>
              Pin to {pinLabel}
            </SwitchRow>
          )}
          {pagePerson && pagePersonName && (
            <div className="flex min-h-12 items-center gap-2 text-meta text-muted-text lg:min-h-10">
              <User className="size-4 shrink-0" aria-hidden />
              <span className="flex-1">Linked with {pagePersonName}</span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setPagePerson(undefined)}
              >
                Remove
              </Button>
            </div>
          )}
          <button
            type="button"
            aria-expanded={more}
            onClick={() => setMore((v) => !v)}
            className="-mx-2 flex min-h-12 items-center gap-2 rounded-lg px-2 text-left text-meta font-medium text-muted-text hover:text-text focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none lg:min-h-10"
          >
            <ChevronDown
              className={cn(
                "size-4 shrink-0 transition-transform",
                !more && "-rotate-90",
              )}
              aria-hidden
            />
            More options
            {/* Folded, what is set in there still shows. */}
            {!more && level !== "medium" && <PriorityPill priority={level} />}
            {!more && departmentId && (
              <span className="max-w-32 truncate rounded-full bg-surface-sunken px-2 py-1 text-micro">
                {departments.find((d) => d.id === departmentId)?.name}
              </span>
            )}
            {!more && waiting && <StatusPill status="waiting" />}
          </button>
          {more && (
            <>
              {space && departments.length > 0 && (
                <div className="flex flex-col gap-2">
                  <span className="text-meta font-medium text-muted-text">
                    Department
                  </span>
                  <DepartmentChips
                    spaceId={space}
                    value={departmentId}
                    onChange={(id) => setDepartment({ space, id })}
                  />
                </div>
              )}
              <div className="flex flex-col gap-2">
                <span className="text-meta font-medium text-muted-text">
                  Priority
                </span>
                <div
                  role="radiogroup"
                  aria-label="Priority"
                  className="flex gap-2"
                >
                  {PRIORITY_CHOICES.map((p) => (
                    <button
                      key={p}
                      type="button"
                      role="radio"
                      aria-checked={level === p}
                      onClick={() => {
                        pick("priority");
                        setPriority(p);
                      }}
                      className={chipClass(level === p)}
                    >
                      <Flag
                        className={cn(
                          "size-3.5",
                          p === "high" && "fill-current",
                        )}
                        aria-hidden
                      />
                      {PRIORITY_META[p].label}
                    </button>
                  ))}
                </div>
              </div>
              <div ref={waitingRef} className="flex flex-col gap-2">
                <SwitchRow
                  checked={waiting}
                  onChange={setWaiting}
                  icon={Hourglass}
                >
                  Waiting on someone
                </SwitchRow>
                {waiting && (
                  <WaitingBlock
                    key={round}
                    live
                    task={waitingOn}
                    today={today}
                    onChange={(patch) =>
                      setWaitingOn((w) => ({ ...w, ...patch }))
                    }
                  />
                )}
              </div>
            </>
          )}
        </>
      )}
      <div className="sticky -bottom-4 -mx-4 -mb-4 flex flex-col gap-1 border-t border-subtle bg-popover px-4 pt-1 pb-4 lg:static lg:mx-0 lg:mb-0 lg:border-0 lg:bg-transparent lg:px-0 lg:pb-0">
        <SwitchRow
          checked={keep}
          onChange={(on) => {
            setKeep(on);
            rememberKeepOpen(on);
          }}
          icon={Repeat}
        >
          Keep open to add another
        </SwitchRow>
        <Button
          type="submit"
          size="lg"
          disabled={
            !title ||
            pending ||
            errors.length > 0 ||
            waitForPeople ||
            waitForDay ||
            (kind === "task" && !space)
          }
        >
          {kind === "task" ? "Add task" : "Save idea"}
        </Button>
      </div>
    </form>
  );
}

/** Quick add sheet, opened by the "+" button, the sidebar and the N shortcut.
 * It reads the page address (useSearchParams), which Next.js only allows
 * inside a Suspense boundary on prerendered pages. */
export function QuickAdd() {
  return (
    <Suspense fallback={null}>
      <QuickAddSheet />
    </Suspense>
  );
}

function QuickAddSheet() {
  const { quickAdd, closeQuickAdd } = useShell();
  const page = usePageContext();
  // Leaving the page (a link, the browser's Back on desktop) closes the sheet,
  // so it never floats over a page it wasn't opened from.
  const pathname = usePathname();
  const openedOn = useRef<string | null>(null);
  useEffect(() => {
    if (!quickAdd.open) openedOn.current = null;
    else if (openedOn.current === null) openedOn.current = pathname;
    else if (openedOn.current !== pathname) closeQuickAdd();
  }, [pathname, quickAdd.open, closeQuickAdd]);
  return (
    <ResponsiveDialog
      open={quickAdd.open}
      onOpenChange={(open) => !open && closeQuickAdd()}
      title="Quick add"
    >
      {quickAdd.open && (
        <QuickAddForm
          key={`${quickAdd.kind}-${quickAdd.spaceId}`}
          initialKind={quickAdd.kind}
          initialSpace={quickAdd.spaceId}
          page={page}
        />
      )}
    </ResponsiveDialog>
  );
}
