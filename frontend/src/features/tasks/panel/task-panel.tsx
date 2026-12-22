"use client";

import {
  ArrowRightLeft,
  CalendarCheck,
  CalendarPlus,
  CircleCheck,
  CloudOff,
  Repeat,
  RotateCcw,
  SearchX,
  Trash2,
  X,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { DetailPanel } from "@/components/detail-panel";
import { InlineText } from "@/components/inline-text";
import { ProgressBar } from "@/components/progress";
import { SpaceIcon } from "@/components/space";
import { EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useMeta, useToday } from "@/features/meta/api";
import { useAgenda, useSetOccurrence } from "@/features/today/api";
import { useForgetIfMissing, useRememberRecent } from "@/lib/recent";
import { useSpaceMap, useSpace } from "@/features/spaces/api";
import {
  useClearRecurrence,
  useCompleteTask,
  useDeleteTask,
  useMoveTask,
  useReopenTask,
  useSetRecurrence,
  useSetTaskPeople,
  useTask,
  useUpdateTask,
  type MoveTarget,
} from "@/features/tasks/api";
import { useTodayPin } from "@/features/tasks/card-actions";
import { isAutoDone, movedLabel } from "@/features/tasks/logic";
import { ApiError, type StepMutation, type TaskDetail } from "@/lib/api";
import { useOnline } from "@/lib/connection";
import { haptic } from "@/lib/haptics";
import {
  clearPanelView,
  forgetPanelPush,
  peekPanelView,
  useClosePanel,
  usePanelId,
} from "@/lib/panel";
import { describeRecurrence } from "@/lib/recurrence";
import { spaceStyle } from "@/lib/spaces";
import { cn } from "@/lib/utils";

import {
  DuePill,
  PeoplePill,
  PillButton,
  PlainPill,
  PriorityMenu,
  StatusMenu,
} from "./fields";
import { MoveView } from "./move";
import { RecurrenceEditor } from "./recurrence";
import { StepsSection } from "./steps";
import { WaitingBlock } from "./waiting";

/**
 * A short ring "pop" around the percentage when a step check completes the
 * task (~220 ms). Reduced motion: no ring, the bar just turns green.
 */
function Celebration({ burst }: { burst: number }) {
  const reduce = useReducedMotion();
  if (reduce || burst === 0) return null;
  return (
    <AnimatePresence>
      <motion.span
        key={burst}
        aria-hidden
        className="pointer-events-none absolute top-1/2 right-0 size-10 -translate-y-1/2 rounded-full border-2 border-success"
        initial={{ opacity: 0.9, scale: 0.4 }}
        animate={{ opacity: 0, scale: 1.6 }}
        transition={{ duration: 0.22, ease: "easeOut" }}
      />
    </AnimatePresence>
  );
}

function ProgressRow({ task, burst }: { task: TaskDetail; burst: number }) {
  const done = task.status === "done";
  return (
    <div className="relative flex items-center gap-3">
      <ProgressBar
        value={task.progress}
        done={done}
        label={`${task.title} progress`}
        className="h-2"
      />
      <span
        className={cn(
          "w-10 text-right text-meta font-semibold tabular-nums",
          done ? "text-success-soft-fg" : "text-muted-text",
        )}
      >
        {task.progress}%
      </span>
      <Celebration burst={burst} />
    </div>
  );
}

function PanelSkeleton() {
  return (
    <div
      className="flex flex-col gap-4 pt-2"
      role="status"
      aria-label="Loading task"
    >
      <Skeleton className="h-5 w-32 rounded-full" />
      <Skeleton className="h-8 w-3/4" />
      <Skeleton className="h-2 w-full" />
      <div className="flex gap-2">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-6 w-20 rounded-full" />
        ))}
      </div>
      {[0, 1, 2, 3].map((i) => (
        <Skeleton key={i} className="h-10 w-full" />
      ))}
    </div>
  );
}

function FooterButton({
  icon: Icon,
  label,
  className,
  ...props
}: React.ComponentProps<"button"> & { icon: typeof X; label: string }) {
  return (
    <button
      type="button"
      className={cn(
        "flex h-16 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-lg text-micro font-medium text-muted-text transition-colors hover:bg-surface-sunken hover:text-text focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50 lg:h-14",
        className,
      )}
      {...props}
    >
      <Icon className="size-5" aria-hidden />
      <span className="truncate">{label}</span>
    </button>
  );
}

type View = "main" | "move";

function TaskBody({
  task,
  view,
  setView,
  burst,
  onChecked,
  celebrate,
}: {
  task: TaskDetail;
  view: View;
  setView: (view: View) => void;
  burst: number;
  onChecked: (res: StepMutation | null) => void;
  celebrate: () => void;
}) {
  const today = useToday();
  const weekStart = useMeta().data?.week_start;
  const update = useUpdateTask(task.id);
  const people = useSetTaskPeople(task.id);
  const setRule = useSetRecurrence(task.id);
  const clearRule = useClearRecurrence(task.id);
  const move = useMoveTask();
  const spaces = useSpaceMap();
  const department = useSpace(task.space_id).data?.departments.find(
    (d) => d.id === task.department_id,
  );
  const [repeating, setRepeating] = useState(false);
  const space = spaces.get(task.space_id);
  const done = task.status === "done";
  const canRepeat = !task.is_recurring && task.steps.length === 0;

  if (view === "move") {
    const from: MoveTarget = {
      spaceId: task.space_id,
      departmentId: task.department_id,
    };
    return (
      <MoveView
        current={from}
        onBack={() => setView("main")}
        onMove={(to, names) => {
          setView("main");
          move.mutate(
            { taskId: task.id, to },
            {
              onSuccess: () => {
                toast.success(movedLabel(names, to.spaceId === from.spaceId), {
                  action: {
                    label: "Undo",
                    onClick: () => move.mutate({ taskId: task.id, to: from }),
                  },
                });
              },
            },
          );
        }}
      />
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3">
        <h2 className="text-title font-semibold tracking-tight lg:text-title-lg">
          <InlineText
            value={task.title}
            label="Task title"
            maxLength={200}
            onSave={(title) => update.mutate({ title })}
            className={cn("w-full", done && "text-muted-text")}
          />
        </h2>
        {/* Like the cards: a 0% bar on a task with no steps only discourages. */}
        {!task.is_recurring && (task.steps.length > 0 || done) && (
          <ProgressRow task={task} burst={burst} />
        )}
        <div className="-my-2 flex flex-wrap items-center gap-x-1.5">
          <StatusMenu
            status={task.status}
            onChange={(status) => {
              if (status === "done") celebrate();
              update.mutate({ status });
            }}
          />
          <PriorityMenu
            priority={task.priority}
            onChange={(priority) => update.mutate({ priority })}
          />
          {!task.is_recurring && (
            <DuePill
              due={task.due_date}
              today={today}
              done={done}
              onChange={(due_date) => update.mutate({ due_date })}
            />
          )}
          <PillButton
            aria-label={`In ${space?.name ?? "space"}${department ? `, ${department.name}` : ""}. Move`}
            onClick={() => setView("move")}
          >
            <PlainPill className="max-w-56 bg-space/12 text-text">
              <SpaceIcon icon={space?.icon} className="text-xs" />
              <span className="truncate">
                {space?.name ?? "Space"}
                {department && ` · ${department.name}`}
              </span>
            </PlainPill>
          </PillButton>
          <PeoplePill
            personIds={task.person_ids}
            onChange={(ids) => people.mutate(ids)}
          />
          {task.is_recurring && task.recurrence ? (
            <PlainPill>
              <Repeat className="size-3.5" aria-hidden />
              {describeRecurrence(task.recurrence, weekStart)}
            </PlainPill>
          ) : (
            canRepeat &&
            !repeating && (
              <PillButton
                aria-label="Make it repeat"
                onClick={() => setRepeating(true)}
              >
                <PlainPill>
                  <Repeat className="size-3.5" aria-hidden /> Repeat
                </PlainPill>
              </PillButton>
            )
          )}
        </div>
      </div>

      {task.status === "waiting" && (
        <WaitingBlock
          key={task.id}
          task={task}
          today={today}
          onChange={(patch) => update.mutate(patch)}
        />
      )}

      {task.is_recurring ? (
        <RecurrenceEditor
          // weekStart: the draft's default days wait for /api/meta.
          key={`${JSON.stringify(task.recurrence)}-${weekStart}`}
          rule={task.recurrence}
          today={today}
          pending={setRule.isPending}
          onSave={(rule) =>
            setRule.mutate(rule, {
              onSuccess: () => toast.success("Repeat rule saved"),
            })
          }
          onStop={() =>
            clearRule.mutate(undefined, {
              onSuccess: () => toast.success("No longer repeats"),
            })
          }
        />
      ) : repeating && canRepeat ? (
        <RecurrenceEditor
          key={weekStart}
          rule={null}
          today={today}
          pending={setRule.isPending}
          onCancel={() => setRepeating(false)}
          onSave={(rule) =>
            setRule.mutate(rule, {
              onSuccess: () => {
                setRepeating(false);
                toast.success("Now repeats");
              },
            })
          }
        />
      ) : (
        <StepsSection
          taskId={task.id}
          steps={task.steps}
          today={today}
          onChecked={onChecked}
        />
      )}

      <section aria-labelledby="h-notes" className="flex flex-col gap-1">
        <h3 id="h-notes" className="text-section font-semibold">
          Notes
        </h3>
        <InlineText
          value={task.description ?? ""}
          label="Notes"
          placeholder="Add notes…"
          multiline
          allowEmpty
          maxLength={10_000}
          onSave={(description) =>
            update.mutate({ description: description || null })
          }
          className="w-full py-2 text-body"
        />
      </section>
    </div>
  );
}

function TaskFooter({
  task,
  onMove,
  onDelete,
  celebrate,
}: {
  task: TaskDetail;
  onMove: () => void;
  onDelete: () => void;
  celebrate: () => void;
}) {
  const complete = useCompleteTask();
  const reopen = useReopenTask();
  const pin = useTodayPin({ task_id: task.id });
  const today = useToday();
  const routine = useAgenda(today).data?.routine.find(
    (r) => r.task_id === task.id,
  );
  const setOccurrence = useSetOccurrence(today ?? "");
  const done = task.status === "done";

  return (
    <div className="flex gap-1 py-1">
      {done ? (
        <FooterButton
          icon={RotateCcw}
          label="Reopen"
          onClick={() =>
            reopen.mutate(task.id, {
              onSuccess: () => toast.success("Reopened"),
            })
          }
          disabled={reopen.isPending}
        />
      ) : task.is_recurring ? (
        // "Done" on a routine means today's one, not the end of the routine
        // (that is "Stop repeating", or the status menu).
        routine && (
          <FooterButton
            icon={routine.done ? RotateCcw : CircleCheck}
            label={routine.done ? "Undo today" : "Done today"}
            className="text-success-soft-fg hover:text-success-soft-fg"
            disabled={setOccurrence.isPending}
            onClick={() => {
              const next = !routine.done;
              if (next) celebrate();
              setOccurrence.mutate(
                { taskId: task.id, done: next },
                {
                  onSuccess: () =>
                    toast.success(next ? "Done for today" : "Not done today"),
                },
              );
            }}
          />
        )
      ) : (
        <FooterButton
          icon={CircleCheck}
          label="Done"
          className="text-success-soft-fg hover:text-success-soft-fg"
          onClick={() => {
            celebrate();
            complete.mutate(task.id, {
              onSuccess: () =>
                toast.success("Done", {
                  action: {
                    label: "Undo",
                    onClick: () => reopen.mutate(task.id),
                  },
                }),
            });
          }}
        />
      )}
      {!task.is_recurring && (
        <FooterButton
          icon={pin.pinned ? CalendarCheck : CalendarPlus}
          // The label carries the state (no aria-pressed: it would say it
          // twice); the spoken name adds what a tap does ("state. action").
          label={pin.pinned ? "On Today" : "Pin to today"}
          aria-label={pin.pinned ? "On Today. Remove from Today" : undefined}
          onClick={pin.toggle}
          disabled={!pin.ready || pin.pending}
          className={cn(pin.pinned && "text-primary hover:text-primary")}
        />
      )}
      <FooterButton icon={ArrowRightLeft} label="Move" onClick={onMove} />
      <FooterButton
        icon={Trash2}
        label="Delete"
        className="hover:text-danger"
        onClick={onDelete}
      />
    </div>
  );
}

/**
 * The task panel, mounted once in the app shell: it opens whenever the URL has
 * ?task=<id>, from any page (Home, a space board, Today), and the page behind
 * keeps its state. Back (or the Android gesture) closes it.
 */
export function TaskPanelHost() {
  const id = usePanelId("task");
  const close = useClosePanel();
  // Keep showing the last task while the sheet slides away.
  const [shownId, setShownId] = useState(id);
  if (id && id !== shownId) setShownId(id);
  useEffect(() => {
    if (!id) forgetPanelPush();
  }, [id]);

  // A deleted task stays on screen (from memory) while the sheet slides away,
  // without refetching it (that would 404).
  const [deleted, setDeleted] = useState<TaskDetail | null>(null);
  const [view, setView] = useState<View>("main");
  // Opening a panel again (even the same id, e.g. Forward) asks the server anew.
  const [urlId, setUrlId] = useState(id);
  if (id !== urlId) {
    setUrlId(id);
    if (id) {
      setDeleted(null);
      // Every open starts on the screen it asked for (a swipe's "Move"), else main.
      setView(peekPanelView() === "move" ? "move" : "main");
    }
  }
  const gone = !!deleted && deleted.id === shownId;
  const task = useTask(gone ? null : shownId);
  const spaces = useSpaceMap();
  const remove = useDeleteTask();
  const reopen = useReopenTask();
  const online = useOnline();
  const [burst, setBurst] = useState(0);
  const [prevId, setPrevId] = useState(shownId);
  if (shownId !== prevId) {
    setPrevId(shownId);
    setBurst(0);
  }
  useEffect(() => clearPanelView(), [id]);

  const data = gone ? deleted : task.data;
  useRememberRecent(
    task.data
      ? {
          type: "task",
          id: task.data.id,
          title: task.data.title,
          href: `/spaces/${task.data.space_id}?task=${task.data.id}`,
        }
      : null,
  );
  const color = data ? spaces.get(data.space_id)?.color : undefined;
  const notFound = task.error instanceof ApiError && task.error.status === 404;
  useForgetIfMissing("task", shownId, notFound);

  /** Task done: a short ring pop on the bar and a haptic (PROPOSAL §4 Motion). */
  const celebrate = () => {
    haptic([12, 50, 24]);
    setBurst((b) => b + 1);
  };

  const onChecked = (res: StepMutation | null) => {
    // `data` is from the render where the step was checked, so this is the
    // status before the check (the cache already holds the answer).
    const before = data?.status ?? "todo";
    if (res && isAutoDone(before, res.task.status)) {
      celebrate();
      toast.success("Task done");
    } else if (res && before === "done" && !res.step.done) {
      // Decision 8: unchecking never reopens a task by itself. Say so, with
      // the way to do it.
      const { id } = res.task;
      toast("The task is still marked done", {
        action: { label: "Reopen", onClick: () => reopen.mutate(id) },
      });
    }
  };

  return (
    <>
      <DetailPanel
        open={!!id}
        onOpenChange={(open) => !open && close("task")}
        title={data ? `Task: ${data.title}` : "Task"}
        description="Edit the task, its steps and people"
        style={spaceStyle(color)}
        header={
          <div className="flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate text-meta text-muted-text">
              {data?.completed_at && data.status === "done"
                ? "Completed"
                : data?.is_recurring
                  ? "Recurring task"
                  : "Task"}
            </span>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Close"
              onClick={() => close("task")}
              className="-mr-2"
            >
              <X />
            </Button>
          </div>
        }
        footer={
          data && view === "main" ? (
            <TaskFooter
              task={data}
              onMove={() => setView("move")}
              onDelete={() => {
                if (!data) return;
                // Decision 27: no confirm; the toast offers Undo for ~5 s.
                setDeleted(data);
                close("task");
                remove(data);
              }}
              celebrate={celebrate}
            />
          ) : null
        }
      >
        {data ? (
          <TaskBody
            task={data}
            view={view}
            setView={setView}
            burst={burst}
            onChecked={onChecked}
            celebrate={celebrate}
          />
        ) : task.isPending && !online ? (
          <EmptyState
            icon={CloudOff}
            title="Not on this phone yet"
            hint="This task loads when you’re back online."
          />
        ) : task.isError ? (
          <EmptyState
            icon={SearchX}
            title={notFound ? "Task not found" : "Couldn't load this task"}
            hint={
              notFound
                ? "It may have been deleted."
                : "Check that the backend is running."
            }
            action={
              notFound ? (
                <Button onClick={() => close("task")}>Close</Button>
              ) : (
                <Button onClick={() => task.refetch()}>Try again</Button>
              )
            }
            className="mt-4"
          />
        ) : (
          <PanelSkeleton />
        )}
      </DetailPanel>
    </>
  );
}
