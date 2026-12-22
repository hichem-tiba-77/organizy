"use client";

import { CalendarCheck, Plus } from "lucide-react";
import { useState } from "react";
import { Page, PageHeader } from "@/components/shell/page-header";
import { EmptyState, SkeletonCard, SkeletonList } from "@/components/states";
import { Button } from "@/components/ui/button";
import { EventDialog } from "@/features/events/event-dialog";
import { useToday } from "@/features/meta/api";
import { type EventItem } from "@/lib/api";
import { useOnline } from "@/lib/connection";
import { useAgenda } from "./api";
import { dayHeading } from "./logic";

import { DayBody } from "./day-body";
import { DayStrip, useViewedDate } from "./day-strip";

// --- Page ----------------------------------------------------------------------

export function TodaySkeleton() {
  return (
    <Page className="max-w-2xl">
      <PageHeader title="Today" />
      <div className="mb-6 flex gap-2" aria-hidden>
        {Array.from({ length: 5 }, (_, i) => (
          <SkeletonCard key={i} lines={1} className="h-16 w-16 shrink-0" />
        ))}
      </div>
      <SkeletonList count={3} />
    </Page>
  );
}

export function TodayView() {
  const today = useToday();
  const [date, setDate] = useViewedDate(today);
  const agenda = useAgenda(date);
  const online = useOnline();
  const [dialog, setDialog] = useState<{
    open: boolean;
    event: EventItem | null;
  }>({ open: false, event: null });

  if (!today || !date) return <TodaySkeleton />;

  const { title, subtitle } = dayHeading(date, today);

  return (
    <Page className="max-w-2xl">
      <PageHeader
        title={title}
        subtitle={subtitle}
        actions={
          <Button
            variant="outline"
            className="h-12 lg:h-9"
            onClick={() => setDialog({ open: true, event: null })}
          >
            <Plus /> Event
          </Button>
        }
      />
      <DayStrip today={today} value={date} onChange={setDate} />

      {agenda.isPending ? (
        <SkeletonList count={2} />
      ) : agenda.isPlaceholderData && !online ? (
        // Never show another day's list under this day's name.
        <EmptyState
          icon={CalendarCheck}
          title="This day isn’t saved on this device"
          hint="It loads when you’re back online. What you add to it is kept."
        />
      ) : agenda.isError ? (
        <EmptyState
          icon={CalendarCheck}
          title="This day didn’t load"
          hint={agenda.error.message}
          action={<Button onClick={() => agenda.refetch()}>Try again</Button>}
        />
      ) : (
        <DayBody
          // A new day starts fresh (e.g. a hidden banner comes back).
          key={agenda.data.date}
          agenda={agenda.data}
          stale={agenda.isPlaceholderData}
          onAddEvent={() => setDialog({ open: true, event: null })}
          onEditEvent={(event) => setDialog({ open: true, event })}
        />
      )}

      <EventDialog
        open={dialog.open}
        onOpenChange={(open) => setDialog((d) => ({ ...d, open }))}
        event={dialog.event}
        date={date}
      />
    </Page>
  );
}
