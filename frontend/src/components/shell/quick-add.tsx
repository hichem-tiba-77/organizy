"use client";

import { useSingleFlight } from "@/lib/single-flight";
import { cn } from "@/lib/utils";
import {
  CalendarClock,
  Lightbulb,
  ListChecks,
  SquareCheckBig,
  User,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { DateChips } from "@/components/date-chips";
import { ResponsiveDialog } from "@/components/responsive-dialog";
import { SpacePicker } from "@/components/space-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useCreateIdea } from "@/features/ideas/api";
import { useToday } from "@/features/meta/api";
import { useSpaces } from "@/features/spaces/api";
import { useCreateTask } from "@/features/tasks/api";

import { useShell, type QuickAddKind } from "./shell-context";

const KINDS: { kind: QuickAddKind; label: string; icon: typeof Lightbulb }[] = [
  { kind: "task", label: "Task", icon: SquareCheckBig },
  { kind: "idea", label: "Idea", icon: Lightbulb },
];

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
  const [kind, setKind] = useState(initialKind);
  const [text, setText] = useState("");
  const [spaceId, setSpaceId] = useState<string | null>(initialSpace ?? null);
  const [due, setDue] = useState<string | null>(null);
  const createTask = useCreateTask();
  const createIdea = useCreateIdea();
  // Tasks need a space; default to the first one.
  const taskSpace = spaceId ?? spaces[0]?.id ?? null;
  const [once, saving] = useSingleFlight();
  const pending = saving;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const value = text.trim();
    if (!value || pending) return;
    if (kind === "task") {
      if (!taskSpace) return;
      once(() =>
        createTask
          .mutateAsync({ title: value, space_id: taskSpace, due_date: due })
          .then((task) => {
            toast.success("Task added", {
              action: {
                label: "Open",
                onClick: () =>
                  router.push(`/spaces/${task.space_id}?task=${task.id}`),
              },
            });
            closeQuickAdd();
          }),
      );
    } else {
      once(() =>
        createIdea.mutateAsync({ text: value, space_id: spaceId }).then(() => {
          toast.success("Idea saved");
          closeQuickAdd();
        }),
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
      <Input
        autoFocus
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={kind === "task" ? "What needs doing?" : "Capture an idea…"}
        aria-label={kind === "task" ? "Task title" : "Idea"}
        maxLength={kind === "task" ? 200 : 2000}
      />
      <div className="flex flex-col gap-2">
        <span className="text-meta font-medium text-muted-text">Space</span>
        <SpacePicker
          value={kind === "task" ? taskSpace : spaceId}
          onChange={setSpaceId}
          allowNone={kind === "idea"}
          noneLabel="Inbox"
        />
      </div>
      {kind === "task" && (
        <div className="flex flex-col gap-2">
          <span className="text-meta font-medium text-muted-text">Due</span>
          <DateChips value={due} onChange={setDue} today={today} />
        </div>
      )}
      <Button
        type="submit"
        size="lg"
        disabled={!text.trim() || pending || (kind === "task" && !taskSpace)}
      >
        {kind === "task" ? "Add task" : "Save idea"}
      </Button>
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
