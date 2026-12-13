"use client";

import { useSingleFlight } from "@/lib/single-flight";
import { cn } from "@/lib/utils";
import {
  CalendarClock,
  Flag,
  Hourglass,
  Lightbulb,
  ListChecks,
  Repeat,
  SquareCheckBig,
  User,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { DateChips } from "@/components/date-chips";
import { PRIORITY_META } from "@/components/pills";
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
import { useDebounced } from "@/hooks/use-debounced";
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

const chip = (selected: boolean) =>
  cn(
    "inline-flex h-12 items-center gap-1.5 rounded-full border px-3 text-meta font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none lg:h-10",
    selected
      ? "border-transparent bg-primary-soft text-primary-soft-fg"
      : "border-subtle bg-surface text-muted-text hover:text-text",
  );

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

function QuickAddForm({
  initialKind,
  initialSpace,
}: {
  initialKind: QuickAddKind;
  initialSpace?: string;
}) {
  const { closeQuickAdd, openPalette } = useShell();
  const router = useRouter();
  const today = useToday();
  const { data: spaces = [] } = useSpaces();
  const { data: people, isPending: peopleLoading } = usePeople();
  const [kind, setKind] = useState(initialKind);
  const [text, setText] = useState("");
  const [spaceId, setSpaceId] = useState<string | null>(initialSpace ?? null);
  const [due, setDue] = useState<string | null>(null);
  const [priority, setPriority] = useState<Priority>("medium");
  const [waiting, setWaiting] = useState(false);
  const [waitingOn, setWaitingOn] = useState<Waiting>(NOT_WAITING);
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
  const title = parsed ? parsed.title : text.trim();
  const errors = parsed?.errors ?? [];
  // An @name can't be read before People loads: wait rather than save it as text.
  const waitForPeople =
    kind === "task" && peopleLoading && /(^|\s)@\S/.test(text);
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
    setText((t) => dropTokens(t, field, ctx));

  const added = (message: string, href?: string) => {
    const action = href
      ? {
          label: "Open",
          onClick: () => {
            closeQuickAdd();
            router.push(href);
          },
        }
      : undefined;
    if (!keep) {
      toast.success(message, { action });
      closeQuickAdd();
      return;
    }
    // Ready for the next one: same space, date and priority; new text.
    toast.success(message, { id: "quick-add", action });
    setText("");
    setWaiting(false);
    setWaitingOn(NOT_WAITING);
    setRound((r) => r + 1);
    input.current?.focus();
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title || pending || errors.length > 0 || waitForPeople) return;
    if (kind === "task") {
      if (!space) return;
      once(() =>
        createTask
          .mutateAsync({
            title,
            space_id: space,
            due_date: due,
            priority: level,
            ...(waiting ? { status: "waiting" as const, ...waitingOn } : {}),
            ...(parsed?.personIds ? { person_ids: parsed.personIds } : {}),
          })
          .then((task) => {
            rememberSpace(task.space_id);
            added(
              keep ? `Added “${task.title}”` : "Task added",
              `/spaces/${task.space_id}?task=${task.id}`,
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
            onClick={() => setKind(k)}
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
          <div className="flex flex-col gap-2">
            <span className="text-meta font-medium text-muted-text">
              Priority
            </span>
            <div role="radiogroup" aria-label="Priority" className="flex gap-2">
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
                  className={chip(level === p)}
                >
                  <Flag
                    className={cn("size-3.5", p === "high" && "fill-current")}
                    aria-hidden
                  />
                  {PRIORITY_META[p].label}
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <SwitchRow checked={waiting} onChange={setWaiting} icon={Hourglass}>
              Waiting on someone
            </SwitchRow>
            {waiting && (
              <WaitingBlock
                key={round}
                live
                task={waitingOn}
                today={today}
                onChange={(patch) => setWaitingOn((w) => ({ ...w, ...patch }))}
              />
            )}
          </div>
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
            (kind === "task" && !space)
          }
        >
          {kind === "task" ? "Add task" : "Save idea"}
        </Button>
      </div>
    </form>
  );
}

/** Quick add sheet, opened by the "+" button, the sidebar and the N shortcut. */
export function QuickAdd() {
  const { quickAdd, closeQuickAdd } = useShell();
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
        />
      )}
    </ResponsiveDialog>
  );
}
