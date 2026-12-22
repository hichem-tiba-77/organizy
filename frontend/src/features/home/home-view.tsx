"use client";

import {
  AlertCircle,
  ArrowRightLeft,
  Cake,
  CalendarCheck,
  CalendarDays,
  CalendarPlus,
  Check,
  Hourglass,
  Plus,
  Shapes,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, useSyncExternalStore } from "react";

import { SectionHeader } from "@/components/card";
import { Page, PageHeader } from "@/components/shell/page-header";
import { SettingsButton } from "@/components/shell/settings-sheet";
import { useShell } from "@/components/shell/shell-context";
import { SpacePicker } from "@/components/space-picker";
import { SwipeActions } from "@/components/swipe-actions";
import { EmptyState, SkeletonCard, SkeletonList } from "@/components/states";
import { Button } from "@/components/ui/button";
import { useDashboard } from "@/features/dashboard/api";
import { useSpaceMap } from "@/features/spaces/api";
import {
  useDoneWithUndo,
  useOpenMove,
  usePinToday,
} from "@/features/tasks/card-actions";
import { useSamePage } from "@/lib/same-page";
import { ApiError, type DueItem } from "@/lib/api";
import { formatLongDate, greeting } from "@/lib/dates";
import { useOpenPanel } from "@/lib/panel";
import { cn } from "@/lib/utils";

import {
  ActiveTaskCard,
  BirthdayRow,
  DueItemCard,
  ImportantTaskCard,
  SpaceSummaryCard,
  TodayPreviewCard,
  WaitingCard,
} from "./cards";
import { nothingDue } from "./logic";
import { canQuickDone, useQuickDone } from "./use-quick-done";

const PREVIEW = 4; // items per section before "Show all"

type SectionId = "overdue" | "today" | "week" | "waiting" | "important";

function FocusCounter({
  label,
  count,
  icon: Icon,
  alert,
  onClick,
}: {
  label: string;
  count: number;
  icon: typeof AlertCircle;
  alert?: boolean;
  onClick: () => void;
}) {
  const hot = alert && count > 0;
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex min-h-[76px] flex-[1_1_5.5rem] flex-col items-start justify-between rounded-card bg-surface p-3 text-left shadow-card transition-shadow hover:shadow-panel focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:max-w-48",
        hot && "bg-danger-soft",
      )}
    >
      <Icon
        className={cn("size-4", hot ? "text-danger" : "text-muted-text")}
        aria-hidden
      />
      <span>
        <span
          className={cn(
            "block text-title font-semibold tabular-nums",
            hot && "text-danger-soft-fg",
          )}
        >
          {count}
        </span>
        <span
          className={cn(
            "block text-micro font-medium text-muted-text",
            hot && "text-danger-soft-fg",
          )}
        >
          {label}
        </span>
      </span>
    </button>
  );
}

const subscribeNoop = () => () => {};

function useGreeting() {
  // Greeting by the device's hour; rendered on the client only.
  const hour = useSyncExternalStore(
    subscribeNoop,
    () => new Date().getHours(),
    () => -1,
  );
  return hour < 0 ? "Hello" : greeting(hour);
}

/** Loading state (also the Suspense fallback): skeletons, never a blank page. */
export function HomeSkeleton() {
  return (
    <Page className="max-w-6xl">
      <PageHeader title="Hello" subtitle=" " />
      <div className="mb-6 flex gap-3">
        {[0, 1, 2].map((i) => (
          <SkeletonCard
            key={i}
            lines={2}
            className="h-[76px] flex-1 sm:max-w-48"
          />
        ))}
      </div>
      <SkeletonList count={4} />
    </Page>
  );
}

export function HomeView() {
  const router = useRouter();
  const samePage = useSamePage();
  const pathname = usePathname();
  const params = useSearchParams();
  const spaceId = params.get("space");
  const { data, isPending, isError, error, refetch } = useDashboard(spaceId);
  const spaces = useSpaceMap();
  const openPanel = useOpenPanel();
  const quickDone = useQuickDone(spaceId);
  const pin = usePinToday();
  const done = useDoneWithUndo();
  const move = useOpenMove();
  const { openQuickAdd } = useShell();
  const reduceMotion = useReducedMotion();
  const [expanded, setExpanded] = useState<Set<SectionId>>(new Set());
  const hello = useGreeting();

  const setSpace = (id: string | null) => {
    const next = new URLSearchParams(params.toString());
    if (id) next.set("space", id);
    else next.delete("space");
    const qs = next.toString();
    samePage.replace(qs ? `${pathname}?${qs}` : pathname);
  };

  const focus = (id: SectionId) => {
    setExpanded((s) => new Set(s).add(id));
    // An empty date section isn't shown: go to the "Nothing due" line instead.
    (
      document.getElementById(`section-${id}`) ??
      document.getElementById("section-clear")
    )?.scrollIntoView({
      behavior: reduceMotion ? "auto" : "smooth",
      block: "start",
    });
  };

  if (isPending) return <HomeSkeleton />;

  if (isError || !data) {
    const missingSpace =
      error instanceof ApiError && error.status === 404 && spaceId;
    return (
      <Page>
        <PageHeader title={hello} />
        {missingSpace ? (
          <EmptyState
            icon={Shapes}
            title="Space not found"
            hint="It may have been deleted. Show all spaces instead."
            action={
              <Button onClick={() => setSpace(null)}>Show all spaces</Button>
            }
          />
        ) : (
          <EmptyState
            icon={AlertCircle}
            title="Couldn’t load your dashboard"
            hint="Check that the backend is running, then try again."
            action={<Button onClick={() => refetch()}>Try again</Button>}
          />
        )}
      </Page>
    );
  }

  const today = data.today;
  const open = (taskId: string) => openPanel("task", taskId);

  const dueSection = (id: SectionId, title: string, items: DueItem[]) => {
    // Empty sections fold into one line (nothingDue) above the others.
    if (items.length === 0) return null;
    const all = expanded.has(id);
    const shown = all ? items : items.slice(0, PREVIEW);
    return (
      <section
        id={`section-${id}`}
        aria-labelledby={`h-${id}`}
        className="scroll-mt-4"
      >
        <SectionHeader id={`h-${id}`} title={title} count={items.length} />
        <div className="flex flex-col gap-2">
          <AnimatePresence initial={false}>
            {shown.map((item) => (
              <motion.div
                key={`${item.kind}-${item.step_id ?? item.task_id}`}
                layout={!reduceMotion}
                exit={
                  reduceMotion
                    ? { opacity: 0 }
                    : {
                        opacity: 0,
                        height: 0,
                        marginTop: -8,
                        transition: { duration: 0.2 },
                      }
                }
              >
                <SwipeActions
                  right={
                    canQuickDone(item)
                      ? {
                          label: item.kind === "step" ? "Check" : "Done",
                          icon: Check,
                          onAction: () => quickDone(item),
                        }
                      : undefined
                  }
                  left={[
                    ...(pin.ready
                      ? [
                          {
                            label: "Pin to today",
                            icon: CalendarPlus,
                            onAction: () =>
                              pin.pinToday(
                                item.kind === "step" && item.step_id
                                  ? { step_id: item.step_id }
                                  : { task_id: item.task_id },
                              ),
                          },
                        ]
                      : []),
                    ...(item.kind === "task"
                      ? [
                          {
                            label: "Move",
                            icon: ArrowRightLeft,
                            onAction: () => move(item.task_id),
                          },
                        ]
                      : []),
                  ]}
                >
                  <DueItemCard
                    item={item}
                    space={spaces.get(item.space_id)}
                    today={today}
                    canDone={canQuickDone(item)}
                    onOpen={() => open(item.task_id)}
                    onDone={() => quickDone(item)}
                  />
                </SwipeActions>
              </motion.div>
            ))}
          </AnimatePresence>
          {items.length > PREVIEW && (
            <Button
              variant="ghost"
              className="self-start text-muted-text"
              onClick={() => showAll(id, all)}
            >
              {all ? "Show less" : `Show all ${items.length}`}
            </Button>
          )}
        </div>
      </section>
    );
  };

  function showAll(id: SectionId, all: boolean) {
    setExpanded((s) => {
      const n = new Set(s);
      if (all) n.delete(id);
      else n.add(id);
      return n;
    });
  }
  const clear = nothingDue({
    overdue: data.overdue.length,
    today: data.due_today.length,
    week: data.this_week.length,
  });
  const importantAll = expanded.has("important");

  return (
    <Page className="max-w-6xl">
      <PageHeader
        title={hello}
        subtitle={formatLongDate(today)}
        actions={<SettingsButton />}
      />

      <div className="mb-4 flex flex-wrap gap-3">
        <FocusCounter
          label="Overdue"
          count={data.focus.overdue}
          icon={AlertCircle}
          alert
          onClick={() => focus("overdue")}
        />
        <FocusCounter
          label="Due today"
          count={data.focus.today}
          icon={CalendarDays}
          onClick={() => focus("today")}
        />
        <FocusCounter
          label="Late nudges"
          count={data.focus.waiting_late}
          icon={Hourglass}
          alert
          onClick={() => focus("waiting")}
        />
      </div>

      <div className="mb-8">
        <SpacePicker
          value={spaceId}
          onChange={setSpace}
          allowNone
          noneLabel="All spaces"
          label="Filter by space"
        />
      </div>

      {/* Phone order: due → waiting/today/birthdays → high priority → active.
          Desktop: two columns. */}
      {/* Desktop: the aside spans the left column's rows; the last row (1fr)
          takes any extra height, so no gap opens between left-column sections. */}
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px] lg:grid-rows-[auto_auto_1fr]">
        <div className="flex min-w-0 flex-col gap-8 lg:col-start-1">
          {clear && (
            <p
              id="section-clear"
              className="flex scroll-mt-4 items-center gap-2 text-meta text-muted-text"
            >
              <CalendarCheck className="size-4 shrink-0" aria-hidden />
              {clear}
            </p>
          )}
          {dueSection("overdue", "Overdue", data.overdue)}
          {dueSection("today", "Today", data.due_today)}
          {dueSection("week", "This week", data.this_week)}
          {data.overdue.length +
            data.due_today.length +
            data.this_week.length ===
            0 && (
            <Button
              variant="secondary"
              className="self-start"
              onClick={() => openQuickAdd("task")}
            >
              <Plus /> Add a task
            </Button>
          )}
        </div>

        <aside className="flex min-w-0 flex-col gap-8 lg:col-start-2 lg:row-span-3 lg:row-start-1">
          {/* Waiting first: a late nudge needs action; the full day is one tap away (Today). */}
          <section
            id="section-waiting"
            aria-labelledby="h-waiting"
            className="scroll-mt-4"
          >
            <SectionHeader
              id="h-waiting"
              title="Waiting"
              count={data.waiting.length}
            />
            {data.waiting.length === 0 ? (
              <p className="text-meta text-muted-text">
                Not waiting on anyone.
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                {data.waiting.map((w) => (
                  <WaitingCard
                    key={w.task_id}
                    item={w}
                    space={spaces.get(w.space_id)}
                    today={today}
                    onOpen={() => open(w.task_id)}
                  />
                ))}
              </div>
            )}
          </section>

          <section aria-labelledby="h-preview">
            <SectionHeader id="h-preview" title="Today’s list" />
            <TodayPreviewCard preview={data.today_preview} />
          </section>

          <section aria-labelledby="h-birthdays">
            <SectionHeader
              id="h-birthdays"
              title="Birthdays"
              count={data.birthdays.length}
            />
            {data.birthdays.length === 0 ? (
              <p className="flex items-center gap-2 text-meta text-muted-text">
                <Cake className="size-4" aria-hidden /> No birthdays in the next
                7 days.
              </p>
            ) : (
              <div className="-mx-2 flex flex-col">
                {data.birthdays.map((b) => (
                  <BirthdayRow key={b.person_id} b={b} today={today} />
                ))}
              </div>
            )}
          </section>
        </aside>

        {data.important.length > 0 && (
          <section
            id="section-important"
            aria-labelledby="h-important"
            className="min-w-0 scroll-mt-4 lg:col-start-1"
          >
            <SectionHeader
              id="h-important"
              title="High priority, no date"
              count={data.important.length}
            />
            <div className="flex flex-col gap-2">
              {(importantAll
                ? data.important
                : data.important.slice(0, PREVIEW)
              ).map((t) => (
                <SwipeActions
                  key={t.id}
                  right={{
                    label: "Done",
                    icon: Check,
                    onAction: () => done(t.id),
                  }}
                  left={[
                    ...(pin.ready
                      ? [
                          {
                            label: "Pin to today",
                            icon: CalendarPlus,
                            onAction: () => pin.pinToday({ task_id: t.id }),
                          },
                        ]
                      : []),
                    {
                      label: "Move",
                      icon: ArrowRightLeft,
                      onAction: () => move(t.id),
                    },
                  ]}
                >
                  <ImportantTaskCard
                    task={t}
                    space={spaces.get(t.space_id)}
                    onOpen={() => open(t.id)}
                  />
                </SwipeActions>
              ))}
              {data.important.length > PREVIEW && (
                <Button
                  variant="ghost"
                  className="self-start text-muted-text"
                  onClick={() => showAll("important", importantAll)}
                >
                  {importantAll
                    ? "Show less"
                    : `Show all ${data.important.length}`}
                </Button>
              )}
            </div>
          </section>
        )}

        <section aria-labelledby="h-active" className="min-w-0 lg:col-start-1">
          <SectionHeader
            id="h-active"
            title="Active tasks"
            count={data.active.length}
          />
          {data.active.length === 0 ? (
            <p className="text-meta text-muted-text">
              No tasks in progress. Check a step to get one going.
            </p>
          ) : (
            <div className="flex flex-col gap-2">
              {data.active.map((t) => (
                <SwipeActions
                  key={t.id}
                  right={
                    t.status === "waiting"
                      ? undefined
                      : {
                          label: "Done",
                          icon: Check,
                          onAction: () => done(t.id),
                        }
                  }
                  left={[
                    ...(pin.ready
                      ? [
                          {
                            label: "Pin to today",
                            icon: CalendarPlus,
                            onAction: () => pin.pinToday({ task_id: t.id }),
                          },
                        ]
                      : []),
                    {
                      label: "Move",
                      icon: ArrowRightLeft,
                      onAction: () => move(t.id),
                    },
                  ]}
                >
                  <ActiveTaskCard
                    task={t}
                    space={spaces.get(t.space_id)}
                    today={today}
                    onOpen={() => open(t.id)}
                  />
                </SwipeActions>
              ))}
            </div>
          )}
        </section>
      </div>

      <section aria-labelledby="h-spaces" className="mt-10">
        <SectionHeader
          id="h-spaces"
          title="Spaces"
          count={data.spaces.length}
        />
        {data.spaces.length === 0 ? (
          <EmptyState
            icon={Shapes}
            title="No spaces yet"
            hint="Create a space to group your tasks."
            action={
              <Button onClick={() => router.push("/spaces")}>
                Add a space
              </Button>
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {data.spaces.map((s) => (
              <SpaceSummaryCard key={s.id} s={s} />
            ))}
          </div>
        )}
      </section>
    </Page>
  );
}
