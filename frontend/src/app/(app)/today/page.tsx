import type { Metadata } from "next";
import { CalendarCheck } from "lucide-react";

import { Page, PageHeader } from "@/components/shell/page-header";
import { EmptyState } from "@/components/states";

export const metadata: Metadata = { title: "Today" };

export default function Placeholder() {
  return (
    <Page>
      <PageHeader title="Today" />
      <EmptyState
        icon={CalendarCheck}
        title="Coming next"
        hint="The Today planner is built in Phase 2, step 7."
      />
    </Page>
  );
}
