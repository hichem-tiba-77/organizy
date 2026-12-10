"use client";

import {
  Archive,
  ArchiveRestore,
  EllipsisVertical,
  Lightbulb,
  Palette,
  Plus,
  Shapes,
  Trash2,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Avatar } from "@/components/avatar";
import { Card, SectionHeader } from "@/components/card";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { InlineText } from "@/components/inline-text";
import { RepeatIcon } from "@/components/pills";
import { ProgressRing } from "@/components/progress";
import { Page } from "@/components/shell/page-header";
import { SearchButton } from "@/components/shell/search-button";
import { useShell } from "@/components/shell/shell-context";
import { SpaceFormDialog } from "@/components/space-form";
import { SpaceIcon } from "@/components/space";
import { EmptyState, SkeletonCard, SkeletonList } from "@/components/states";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { useDashboard } from "@/features/dashboard/api";
import { useToday } from "@/features/meta/api";
import { useCreateIdea, useIdeas } from "@/features/ideas/api";
import { usePeople } from "@/features/people/api";
import {
  useArchiveSpace,
  useDeleteSpace,
  useSpace,
  useSpaceDeletePreview,
  useUpdateSpace,
} from "@/features/spaces/api";
import { useTasks } from "@/features/tasks/api";
import { ApiError, type Space, type Task } from "@/lib/api";
import { useOpenPanel } from "@/lib/panel";
import { useForgetIfMissing, useRememberRecent } from "@/lib/recent";
import { describeRecurrence } from "@/lib/recurrence";
import { spaceStyle } from "@/lib/spaces";

import { Board } from "./board";

function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

function SpaceMenu({ space, onEdit }: { space: Space; onEdit: () => void }) {
  const router = useRouter();
  const archive = useArchiveSpace(space.id);
  const remove = useDeleteSpace(space.id);
  const [confirming, setConfirming] = useState(false);
  const preview = useSpaceDeletePreview(space.id, confirming);
  const archived = !!space.archived_at;
  const p = preview.data;

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label="Space options">
            <EllipsisVertical />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={onEdit}>
            <Palette /> Edit name, colour, icon
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() =>
              archive.mutate(!archived, {
                onSuccess: () =>
                  toast.success(
                    archived ? "Space restored" : "Space archived",
                    {
                      action: archived
                        ? undefined
                        : {
                            label: "Undo",
                            onClick: () => archive.mutate(false),
                          },
                    },
                  ),
              })
            }
          >
            {archived ? <ArchiveRestore /> : <Archive />}
            {archived ? "Unarchive" : "Archive"}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            onSelect={() => setConfirming(true)}
          >
            <Trash2 /> Delete forever
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Delete “${space.name}” forever?`}
        description={
          <div className="flex flex-col gap-2">
            <p>
              This can&apos;t be undone. Archive keeps everything and just hides
              the space.
            </p>
            {p ? (
              <ul className="list-disc pl-5">
                <li>
                  {plural(p.tasks, "task")} and {plural(p.steps, "step")}{" "}
                  deleted
                </li>
                <li>{plural(p.ideas, "idea")} deleted</li>
                <li>{plural(p.departments, "department")} deleted</li>
                {p.events_unlinked > 0 && (
                  <li>{plural(p.events_unlinked, "event")} kept, unlinked</li>
                )}
                {p.people_unlinked > 0 && (
                  <li>{plural(p.people_unlinked, "person")} kept, unlinked</li>
                )}
              </ul>
            ) : (
              <p>Counting what will be removed…</p>
            )}
          </div>
        }
        confirmLabel="Delete forever"
        pending={remove.isPending || !p}
        onConfirm={() =>
          remove.mutate(undefined, {
            onSuccess: () => {
              toast.success(`“${space.name}” deleted`);
              router.replace("/spaces");
            },
          })
        }
      />
    </>
  );
}

function RecurringStrip({
  tasks,
  onOpen,
}: {
  tasks: Task[];
  onOpen: (id: string) => void;
}) {
  const recurring = tasks.filter((t) => t.is_recurring);
  if (recurring.length === 0) return null;
  return (
    <section aria-labelledby="h-recurring" className="mb-6">
      <SectionHeader
        id="h-recurring"
        title="Recurring"
        count={recurring.length}
      />
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:flex-wrap lg:px-0">
        {recurring.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => onOpen(t.id)}
            className="flex min-h-12 shrink-0 items-center gap-2 rounded-card bg-surface px-3 py-2 text-left shadow-card transition-shadow hover:shadow-panel focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <RepeatIcon className="text-muted-text" />
            <span className="flex flex-col">
              <span className="text-meta font-medium">{t.title}</span>
              {t.recurrence && (
                <span className="text-micro text-muted-text">
                  {describeRecurrence(t.recurrence)}
                </span>
              )}
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

function SpaceIdeas({ spaceId }: { spaceId: string }) {
  const ideas = useIdeas({ space_id: spaceId, status: "open" });
  const create = useCreateIdea();
  const [text, setText] = useState("");
  return (
    <section aria-labelledby="h-ideas">
      <SectionHeader
        id="h-ideas"
        title="Ideas"
        count={ideas.data?.length}
        action={
          <Button asChild variant="ghost" className="text-muted-text">
            <Link href={`/ideas?space=${spaceId}`}>All ideas</Link>
          </Button>
        }
      />
      <form
        className="mb-3"
        onSubmit={(e) => {
          e.preventDefault();
          const value = text.trim();
          if (!value) return;
          create.mutate(
            { text: value, space_id: spaceId },
            { onSuccess: () => toast.success("Idea saved") },
          );
          setText("");
        }}
      >
        <Input
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={2000}
          placeholder="Capture an idea for this space…"
          aria-label="New idea for this space"
        />
      </form>
      {ideas.isPending ? (
        <SkeletonList count={2} lines={1} />
      ) : ideas.data?.length === 0 ? (
        <p className="flex items-center gap-2 text-meta text-muted-text">
          <Lightbulb className="size-4" aria-hidden /> No ideas here yet.
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          {ideas.data?.slice(0, 6).map((idea) => (
            <Card key={idea.id} className="p-3 text-meta whitespace-pre-line">
              {idea.text}
            </Card>
          ))}
        </div>
      )}
    </section>
  );
}

function SpacePeople({ spaceId }: { spaceId: string }) {
  const people = usePeople({ space_id: spaceId });
  return (
    <section aria-labelledby="h-people">
      <SectionHeader id="h-people" title="People" count={people.data?.length} />
      {people.isPending ? (
        <SkeletonList count={2} lines={1} />
      ) : people.data?.length === 0 ? (
        <p className="flex items-center gap-2 text-meta text-muted-text">
          <Users className="size-4" aria-hidden /> Nobody linked to this space
          yet.
        </p>
      ) : (
        <div className="-mx-2 flex flex-col">
          {people.data?.map((p) => (
            <Link
              key={p.id}
              href={`/people/${p.id}`}
              className="flex min-h-12 items-center gap-3 rounded-lg px-2 py-1.5 transition-colors hover:bg-surface-sunken focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <Avatar name={p.full_name} photoUrl={p.photo_url} size="sm" />
              <span className="min-w-0 flex-1 truncate">{p.full_name}</span>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}

export function SpaceSkeleton() {
  return (
    <Page className="max-w-none">
      <div className="mb-6 flex items-center gap-3">
        <SkeletonCard lines={1} className="size-14 shrink-0 p-0" />
        <SkeletonCard lines={2} className="flex-1" />
      </div>
      <SkeletonList count={4} />
    </Page>
  );
}

export function SpaceView({ id }: { id: string }) {
  const space = useSpace(id);
  const tasks = useTasks({ space_id: id });
  const summary = useDashboard(id).data?.spaces.find((s) => s.id === id);
  const today = useToday();
  const update = useUpdateSpace(id);
  const openPanel = useOpenPanel();
  const { openQuickAdd } = useShell();
  const [editing, setEditing] = useState(false);
  useRememberRecent(
    space.data
      ? { type: "space", id, title: space.data.name, href: `/spaces/${id}` }
      : null,
  );

  const missing = space.error instanceof ApiError && space.error.status === 404;
  useForgetIfMissing("space", id, missing);

  if (space.isPending) return <SpaceSkeleton />;
  if (space.isError || !space.data) {
    return (
      <Page>
        <EmptyState
          icon={Shapes}
          title={missing ? "Space not found" : "Couldn't load this space"}
          hint={
            missing
              ? "It may have been deleted."
              : "Check that the backend is running."
          }
          action={
            missing ? (
              <Button asChild>
                <Link href="/spaces">All spaces</Link>
              </Button>
            ) : (
              <Button onClick={() => space.refetch()}>Try again</Button>
            )
          }
        />
      </Page>
    );
  }

  const s = space.data;
  const archived = !!s.archived_at;
  const open = (taskId: string) => openPanel("task", taskId);
  // A ring at 0% next to open tasks that have no steps only discourages: show it
  // once some task has steps or is done.
  const measurable = (tasks.data ?? []).some(
    (t) => t.steps_total > 0 || t.status === "done",
  );
  const progress = measurable ? (summary?.average_progress ?? null) : null;

  return (
    <div style={spaceStyle(s.color)}>
      <Page className="max-w-none">
        <header className="mb-6 flex items-center gap-3 rounded-card bg-space/10 p-3 lg:p-4">
          <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-surface text-2xl shadow-card">
            <SpaceIcon icon={s.icon} className="size-7 text-space" />
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="text-title font-semibold tracking-tight lg:text-title-lg">
              <InlineText
                value={s.name}
                label="Space name"
                maxLength={60}
                onSave={(name) => update.mutate({ name })}
              />
            </h1>
            <p className="text-meta text-muted-text">
              {archived
                ? "Archived · hidden from Home and Today"
                : summary
                  ? `${plural(summary.open_tasks, "open task")} · ${plural(summary.total_tasks, "task")}`
                  : " "}
            </p>
          </div>
          {progress !== null && (
            <ProgressRing
              value={progress}
              size={52}
              label={`${s.name} progress`}
            />
          )}
          <SpaceMenu space={s} onEdit={() => setEditing(true)} />
        </header>

        <div className="mb-6 flex flex-wrap gap-2">
          <Button onClick={() => openQuickAdd("task", id)}>
            <Plus /> Task
          </Button>
          <Button variant="secondary" onClick={() => openQuickAdd("idea", id)}>
            <Lightbulb /> Idea
          </Button>
          <span className="ml-auto">
            <SearchButton />
          </span>
        </div>

        {tasks.isPending ? (
          <SkeletonList count={4} />
        ) : tasks.isError ? (
          <EmptyState
            icon={Shapes}
            title="Couldn't load the tasks"
            action={<Button onClick={() => tasks.refetch()}>Try again</Button>}
          />
        ) : (
          <>
            <RecurringStrip tasks={tasks.data ?? []} onOpen={open} />
            <Board
              spaceId={id}
              departments={s.departments}
              tasks={tasks.data ?? []}
              today={today}
              onOpen={open}
            />
          </>
        )}

        <div className="mt-10 grid gap-8 lg:max-w-4xl lg:grid-cols-2">
          <SpaceIdeas spaceId={id} />
          <SpacePeople spaceId={id} />
        </div>
      </Page>

      <SpaceFormDialog
        open={editing}
        onOpenChange={setEditing}
        title="Edit space"
        submitLabel="Save"
        initial={{ name: s.name, color: s.color, icon: s.icon }}
        onSubmit={(draft) => {
          update.mutate(draft);
          setEditing(false);
        }}
      />
    </div>
  );
}
