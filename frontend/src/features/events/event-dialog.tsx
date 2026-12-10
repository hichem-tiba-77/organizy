"use client";

import { CalendarDays, Clock, MapPin, Trash2, UserPlus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { AvatarStack } from "@/components/avatar";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DateField } from "@/components/date-field";
import { ResponsiveDialog } from "@/components/responsive-dialog";
import { SpacePicker } from "@/components/space-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import {
  useCreateEvent,
  useDeleteEvent,
  useUpdateEvent,
} from "@/features/events/api";
import { useToday } from "@/features/meta/api";
import { usePeopleMap } from "@/features/people/api";
import { PeopleList } from "@/features/tasks/panel/fields";
import type { EventItem } from "@/lib/api";
import { formatLongDate, formatTime } from "@/lib/dates";

type Draft = {
  title: string;
  date: string;
  start: string;
  end: string;
  location: string;
  notes: string;
  spaceId: string | null;
  personIds: string[];
};

function draftOf(event: EventItem | null, date: string): Draft {
  return {
    title: event?.title ?? "",
    date: event?.date ?? date,
    start: event ? formatTime(event.start_time) : "09:00",
    end: event?.end_time ? formatTime(event.end_time) : "",
    location: event?.location ?? "",
    notes: event?.notes ?? "",
    spaceId: event?.space_id ?? null,
    personIds: event?.person_ids ?? [],
  };
}

const label = "flex flex-col gap-1.5 text-meta font-medium text-muted-text";

function EventForm({
  event,
  date,
  onDone,
}: {
  event: EventItem | null;
  date: string;
  onDone: () => void;
}) {
  const today = useToday();
  const people = usePeopleMap();
  const create = useCreateEvent();
  const update = useUpdateEvent();
  const remove = useDeleteEvent();
  const [d, setD] = useState<Draft>(() => draftOf(event, date));
  const [confirming, setConfirming] = useState(false);
  const set = (patch: Partial<Draft>) => setD((x) => ({ ...x, ...patch }));
  const badTimes = !!d.end && d.end < d.start;
  const canSave = d.title.trim() && d.start && !badTimes;
  const linked = d.personIds.map((id) => ({
    id,
    name: people.get(id)?.full_name ?? "Person",
    photoUrl: people.get(id)?.photo_url,
  }));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSave) return;
    const body = {
      title: d.title.trim(),
      date: d.date,
      start_time: d.start,
      end_time: d.end || null,
      location: d.location.trim() || null,
      notes: d.notes.trim() || null,
      space_id: d.spaceId,
    };
    if (event) {
      const samePeople =
        [...d.personIds].sort().join() === [...event.person_ids].sort().join();
      update.mutate({
        event,
        body,
        personIds: samePeople ? undefined : d.personIds,
      });
      toast.success("Event saved");
    } else {
      // A promise settles even after the form unmounts (mutate callbacks don't).
      create
        .mutateAsync({ ...body, person_ids: d.personIds })
        .then(() => toast.success("Event added"))
        .catch(() => {}); // the global error toast explains it
    }
    onDone();
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <label className={label}>
        Title
        <Input
          autoFocus={!event}
          value={d.title}
          onChange={(e) => set({ title: e.target.value })}
          maxLength={200}
          placeholder="Meeting, workshop, call…"
          className="text-text"
        />
      </label>

      <div className="flex flex-col gap-1.5">
        <span className="text-meta font-medium text-muted-text">Day</span>
        <DateField
          value={d.date}
          onChange={(v) => v && set({ date: v })}
          today={today}
          label="Event day"
        >
          <button
            type="button"
            className="flex h-12 items-center gap-2 rounded-lg border border-input px-3 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none lg:h-9"
          >
            <CalendarDays className="size-4 text-muted-text" aria-hidden />
            {formatLongDate(d.date)}
          </button>
        </DateField>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <label className={label}>
          <span className="flex items-center gap-1.5">
            <Clock className="size-3.5" aria-hidden /> Starts
          </span>
          <Input
            type="time"
            required
            value={d.start}
            onChange={(e) => set({ start: e.target.value })}
            className="text-text tabular-nums"
          />
        </label>
        <label className={label}>
          Ends (optional)
          <Input
            type="time"
            value={d.end}
            onChange={(e) => set({ end: e.target.value })}
            aria-invalid={badTimes || undefined}
            className="text-text tabular-nums"
          />
        </label>
      </div>
      {badTimes && (
        <p role="alert" className="-mt-2 text-meta text-danger-soft-fg">
          The end is before the start.
        </p>
      )}

      <label className={label}>
        <span className="flex items-center gap-1.5">
          <MapPin className="size-3.5" aria-hidden /> Location
        </span>
        <Input
          value={d.location}
          onChange={(e) => set({ location: e.target.value })}
          maxLength={200}
          placeholder="Room, address or link"
          className="text-text"
        />
      </label>

      <div className="flex flex-col gap-1.5">
        <span className="text-meta font-medium text-muted-text">Space</span>
        <SpacePicker
          value={d.spaceId}
          onChange={(spaceId) => set({ spaceId })}
          allowNone
          noneLabel="None"
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="text-meta font-medium text-muted-text">People</span>
        <Popover>
          <PopoverTrigger asChild>
            <button
              type="button"
              className="flex min-h-12 items-center gap-2 rounded-lg border border-input px-3 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none lg:min-h-9"
            >
              {linked.length ? (
                <>
                  <AvatarStack people={linked} size="sm" />
                  <span className="truncate">
                    {linked.map((p) => p.name).join(", ")}
                  </span>
                </>
              ) : (
                <>
                  <UserPlus className="size-4 text-muted-text" aria-hidden />
                  <span className="text-muted-text">Add people</span>
                </>
              )}
            </button>
          </PopoverTrigger>
          <PopoverContent
            align="start"
            className="w-80 max-w-[calc(100vw-2rem)]"
          >
            <PeopleList
              selected={d.personIds}
              onToggle={(p) =>
                set({
                  personIds: d.personIds.includes(p.id)
                    ? d.personIds.filter((id) => id !== p.id)
                    : [...d.personIds, p.id],
                })
              }
            />
          </PopoverContent>
        </Popover>
      </div>

      <label className={label}>
        Notes
        <Textarea
          value={d.notes}
          onChange={(e) => set({ notes: e.target.value })}
          maxLength={10_000}
          rows={3}
          className="text-text"
        />
      </label>

      {/* Phone: the actions stay above the fold while the form scrolls. */}
      <div className="sticky bottom-0 flex gap-2 bg-surface pt-2 max-lg:-mx-4 max-lg:-mb-4 max-lg:border-t max-lg:border-subtle max-lg:px-4 max-lg:pb-[max(1rem,env(safe-area-inset-bottom))]">
        {event && (
          <Button
            type="button"
            variant="destructive"
            size="icon"
            aria-label="Delete event"
            onClick={() => setConfirming(true)}
          >
            <Trash2 />
          </Button>
        )}
        <Button type="submit" size="lg" className="flex-1" disabled={!canSave}>
          {event ? "Save" : "Add event"}
        </Button>
      </div>

      {event && (
        <ConfirmDialog
          open={confirming}
          onOpenChange={setConfirming}
          title={`Delete “${event.title}”?`}
          description="The event is removed for good. Linked people stay."
          confirmLabel="Delete"
          onConfirm={() => {
            remove
              .mutateAsync(event)
              .then(() => toast.success("Event deleted"))
              .catch(() => {});
            setConfirming(false);
            onDone();
          }}
        />
      )}
    </form>
  );
}

/** Add or edit a timed event (one-off in v1). Bottom sheet on phone. */
export function EventDialog({
  open,
  onOpenChange,
  event,
  date,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  event: EventItem | null;
  date: string;
}) {
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title={event ? "Edit event" : "New event"}
    >
      {open && (
        <EventForm
          key={event?.id ?? "new"}
          event={event}
          date={date}
          onDone={() => onOpenChange(false)}
        />
      )}
    </ResponsiveDialog>
  );
}
