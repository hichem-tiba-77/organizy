import {
  MutationCache,
  onlineManager,
  QueryCache,
  QueryClient,
} from "@tanstack/react-query";
import { toast } from "sonner";

import { ApiError } from "@/lib/api";
import { installHiding } from "@/lib/hidden";
import { KEEP_MS, saveNow } from "@/lib/persist";

/** Query keys in one place, so invalidation stays consistent. */
export const qk = {
  meta: ["meta"] as const,
  dashboard: (spaceId?: string | null) =>
    ["dashboard", spaceId ?? "all"] as const,
  dashboardAll: ["dashboard"] as const,
  spaces: (includeArchived = false) => ["spaces", { includeArchived }] as const,
  spacesAll: ["spaces"] as const,
  space: (id: string) => ["space", id] as const,
  spaceAll: ["space"] as const,
  spaceDeletePreview: (id: string) => ["space-delete-preview", id] as const,
  tasks: (filters: Record<string, unknown>) => ["tasks", filters] as const,
  tasksAll: ["tasks"] as const,
  task: (id: string) => ["task", id] as const,
  taskAll: ["task"] as const,
  agenda: (date: string) => ["agenda", date] as const,
  agendaAll: ["agenda"] as const,
  overview: (start: string) => ["agenda-overview", start] as const,
  overviewAll: ["agenda-overview"] as const,
  ideas: (filters: Record<string, unknown>) => ["ideas", filters] as const,
  ideasAll: ["ideas"] as const,
  people: (filters: Record<string, unknown>) => ["people", filters] as const,
  peopleAll: ["people"] as const,
  person: (id: string) => ["person", id] as const,
  personAll: ["person"] as const,
  tags: (kind?: string) => ["tags", kind ?? "all"] as const,
  tagsAll: ["tags"] as const,
  search: (q: string) => ["search", q] as const,
  events: (filters: Record<string, unknown>) => ["events", filters] as const,
  eventsAll: ["events"] as const,
};

export type MutationMeta = { silent?: boolean };

// Type-check `meta` on every useMutation call.
declare module "@tanstack/react-query" {
  interface Register {
    mutationMeta: MutationMeta;
  }
}

function messageOf(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return "Something went wrong";
}

export function makeQueryClient() {
  const client: QueryClient = new QueryClient({
    queryCache: new QueryCache({
      onError: (error, query) => {
        // 401 is handled by the shell (redirect to /login). A failed first load
        // shows an inline error; a failed background refresh gets a toast.
        if (error instanceof ApiError && error.status === 401) return;
        if (query.state.data !== undefined) {
          toast.error(`Couldn't refresh: ${messageOf(error)}`, {
            id: query.queryHash,
          });
        }
      },
    }),
    mutationCache: new MutationCache({
      onError: (error, _vars, _ctx, mutation) => {
        if (error instanceof ApiError && error.status === 401) return;
        if (mutation.meta?.silent) return;
        toast.error(messageOf(error));
      },
      // Awaited before the write counts as finished.
      onSettled: () => (onlineManager.isOnline() ? undefined : saveNow(client)),
    }),
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        // As long as the copy on the device. Never a timer on the server: it
        // would keep each request's client in memory for days.
        gcTime: typeof window === "undefined" ? Infinity : KEEP_MS,
        refetchOnWindowFocus: true,
        retry: (count, error) =>
          !(
            error instanceof ApiError &&
            error.status >= 400 &&
            error.status < 500
          ) && count < 2,
      },
      // Offline, a write must answer at once (fail and roll back) instead of
      // waiting in memory, where it is lost when Android closes the app.
      mutations: { networkMode: "always" },
    },
  });
  installHiding(client); // deletes waiting for Undo stay hidden
  return client;
}
