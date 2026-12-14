"use client";

import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ChevronDown,
  ChevronRight,
  GripVertical,
  Lightbulb,
  Plus,
  Shapes,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Card } from "@/components/card";
import { ProgressRing } from "@/components/progress";
import { Page, PageHeader } from "@/components/shell/page-header";
import { SpaceFormDialog } from "@/components/space-form";
import { SpaceIcon } from "@/components/space";
import { EmptyState, SkeletonList } from "@/components/states";
import { Button } from "@/components/ui/button";
import { useDashboard } from "@/features/dashboard/api";
import { useIdeas } from "@/features/ideas/api";
import {
  useCreateSpace,
  useReorderSpaces,
  useSpaces,
} from "@/features/spaces/api";
import type { Space, SpaceSummary } from "@/lib/api";
import { haptic } from "@/lib/haptics";
import { spaceStyle } from "@/lib/spaces";
import { useSingleFlight } from "@/lib/single-flight";
import { cn } from "@/lib/utils";

function SpaceRow({
  space,
  summary,
  handle,
}: {
  space: Space;
  summary?: SpaceSummary;
  handle?: React.ReactNode;
}) {
  const archived = !!space.archived_at;
  return (
    <Card
      style={spaceStyle(space.color)}
      className={cn(
        "relative flex items-center gap-3 overflow-hidden p-3 pl-4 transition-shadow hover:shadow-panel",
      )}
    >
      <span className="absolute inset-y-0 left-0 w-1 bg-space" aria-hidden />
      {handle}
      <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-space/15 text-xl">
        <SpaceIcon icon={space.icon} className="size-5 text-space" />
      </span>
      <Link
        href={`/spaces/${space.id}`}
        className="min-w-0 flex-1 after:absolute after:inset-0 after:content-[''] focus-visible:outline-none [&:focus-visible]:after:rounded-card [&:focus-visible]:after:ring-2 [&:focus-visible]:after:ring-ring"
      >
        <span className="block truncate font-semibold">{space.name}</span>
        <span className="block text-meta text-muted-text">
          {archived
            ? "Archived"
            : summary
              ? `${summary.open_tasks} open · ${space.departments.length} department${space.departments.length === 1 ? "" : "s"}`
              : `${space.departments.length} department${space.departments.length === 1 ? "" : "s"}`}
        </span>
      </Link>
      {summary?.average_progress != null ? (
        <ProgressRing
          value={summary.average_progress}
          size={44}
          label={`${space.name} progress`}
        />
      ) : (
        // Same footprint as the ring, so the right edge lines up.
        <span
          className="grid size-11 shrink-0 place-items-center rounded-full border-[5px] border-subtle text-micro text-faint"
          aria-hidden
        >
          –
        </span>
      )}
    </Card>
  );
}

function SortableSpace({
  space,
  summary,
}: {
  space: Space;
  summary?: SpaceSummary;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: space.id });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn("relative", isDragging && "z-10 [&>*]:shadow-panel")}
    >
      <SpaceRow
        space={space}
        summary={summary}
        handle={
          <button
            type="button"
            ref={setActivatorNodeRef}
            {...attributes}
            {...listeners}
            aria-label={`Reorder ${space.name}`}
            className="relative z-10 -ml-2 grid size-12 shrink-0 cursor-grab touch-none place-items-center rounded-md text-faint hover:text-muted-text focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none active:cursor-grabbing lg:h-11 lg:w-8"
          >
            <GripVertical className="size-4" aria-hidden />
          </button>
        }
      />
    </div>
  );
}

/** Decision 28: on phone, Ideas lives at the top of the Spaces tab (2 taps from Home). */
function IdeasRow() {
  const count = useIdeas({ status: "open" }).data?.length;
  return (
    <Link
      href="/ideas"
      className="mb-6 flex min-h-16 items-center gap-3 rounded-card border border-subtle bg-surface px-4 shadow-card hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none lg:hidden"
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary-soft text-primary-soft-fg">
        <Lightbulb className="size-5" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-medium">Ideas</span>
        <span className="text-meta text-muted-text">
          {count === undefined
            ? "Your inbox"
            : count === 0
              ? "Nothing captured yet"
              : `${count} open ${count === 1 ? "idea" : "ideas"}`}
        </span>
      </span>
      <ChevronRight className="size-5 text-muted-text" aria-hidden />
    </Link>
  );
}

export function SpacesView() {
  const router = useRouter();
  const all = useSpaces(true);
  const live = useSpaces(false);
  const summaries = useDashboard(null).data?.spaces;
  const create = useCreateSpace();
  const [once, saving] = useSingleFlight();
  const reorder = useReorderSpaces();
  const [creating, setCreating] = useState(false);
  const [showArchived, setShowArchived] = useState(false);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 180, tolerance: 8 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const active = live.data ?? [];
  const archived = (all.data ?? []).filter((s) => s.archived_at);
  const summaryOf = (id: string) => summaries?.find((s) => s.id === id);
  const nameOf = (id: string | number) =>
    active.find((s) => s.id === id)?.name ?? "space";

  const onDragEnd = ({ active: a, over }: DragEndEvent) => {
    if (!over || a.id === over.id) return;
    const ids = active.map((s) => s.id);
    reorder(
      arrayMove(ids, ids.indexOf(String(a.id)), ids.indexOf(String(over.id))),
    );
  };

  return (
    <Page className="max-w-2xl">
      <PageHeader
        title="Spaces"
        subtitle="Drag the handle to reorder"
        actions={
          <Button onClick={() => setCreating(true)}>
            <Plus /> New space
          </Button>
        }
      />
      <IdeasRow />

      {live.isPending ? (
        <SkeletonList count={3} lines={1} />
      ) : live.isLoadingError ? (
        <EmptyState
          icon={Shapes}
          title="Spaces didn’t load"
          hint={live.error.message}
          action={<Button onClick={() => live.refetch()}>Try again</Button>}
        />
      ) : active.length === 0 ? (
        <EmptyState
          icon={Shapes}
          title="No spaces yet"
          hint="A space groups your tasks: a club, your studies, your career…"
          action={
            <Button onClick={() => setCreating(true)}>Create a space</Button>
          }
        />
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragStart={() => haptic(8)}
          onDragEnd={onDragEnd}
          accessibility={{
            announcements: {
              onDragStart: ({ active }) => `Picked up ${nameOf(active.id)}.`,
              onDragOver: ({ active, over }) =>
                over
                  ? `${nameOf(active.id)} is at the place of ${nameOf(over.id)}.`
                  : undefined,
              onDragEnd: ({ active, over }) =>
                over
                  ? `${nameOf(active.id)} moved to the place of ${nameOf(over.id)}.`
                  : `${nameOf(active.id)} put back.`,
              onDragCancel: ({ active }) =>
                `Moving ${nameOf(active.id)} cancelled.`,
            },
          }}
        >
          <SortableContext
            items={active.map((s) => s.id)}
            strategy={verticalListSortingStrategy}
          >
            <div className="flex flex-col gap-2">
              {active.map((s) => (
                <SortableSpace key={s.id} space={s} summary={summaryOf(s.id)} />
              ))}
            </div>
          </SortableContext>
        </DndContext>
      )}

      {archived.length > 0 && (
        <section className="mt-8">
          <Button
            variant="ghost"
            className="-ml-3 text-muted-text"
            aria-expanded={showArchived}
            onClick={() => setShowArchived((v) => !v)}
          >
            <ChevronDown
              className={cn(
                "transition-transform",
                !showArchived && "-rotate-90",
              )}
            />
            Archived · {archived.length}
          </Button>
          {showArchived && (
            <div className="mt-2 flex flex-col gap-2">
              {archived.map((s) => (
                <SpaceRow key={s.id} space={s} />
              ))}
            </div>
          )}
        </section>
      )}

      <SpaceFormDialog
        open={creating}
        onOpenChange={setCreating}
        title="New space"
        submitLabel="Create space"
        pending={saving}
        onSubmit={(draft) =>
          once(() =>
            create.mutateAsync(draft).then((space) => {
              setCreating(false);
              router.push(`/spaces/${space.id}`);
            }),
          )
        }
      />
    </Page>
  );
}
