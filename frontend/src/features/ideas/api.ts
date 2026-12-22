import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { toast } from "sonner";

import { invalidateTaskViews } from "@/features/tasks/api";
import { localTask, showNewTask } from "@/features/tasks/offline";
import { api, unwrap, type Idea } from "@/lib/api";
import type { operations } from "@/lib/api/schema";
import { deferredDeletes } from "@/lib/deferred";
import { newId } from "@/lib/new-id";
import { qk } from "@/lib/query";

import { placeIdea, removeIdea, type IdeaFilter } from "./logic";

export type IdeaFilters = NonNullable<
  operations["list_ideas_api_ideas_get"]["parameters"]["query"]
>;

export function useIdeas(filters: IdeaFilters = {}) {
  return useQuery({
    queryKey: qk.ideas(filters),
    queryFn: () =>
      unwrap(api.GET("/api/ideas", { params: { query: filters } })),
  });
}

/** Ideas show in the inbox, on space pages and in their counts. */
function invalidateIdeas(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: qk.ideasAll });
  void queryClient.invalidateQueries({ queryKey: qk.spaceAll });
}

/**
 * Change every cached idea list (each key holds its own filter) for ONE idea.
 * No whole-list snapshots: rolling back one write must never undo another.
 */
function eachList(
  queryClient: QueryClient,
  change: (list: Idea[], filter: IdeaFilter) => Idea[],
) {
  for (const [key, list] of queryClient.getQueriesData<Idea[]>({
    queryKey: qk.ideasAll,
  })) {
    if (!list) continue;
    const filter = { status: "open", ...(key[1] as object) } as IdeaFilter;
    queryClient.setQueryData(key, change(list, filter));
  }
}

const show = (queryClient: QueryClient, idea: Idea) =>
  eachList(queryClient, (list, filter) => placeIdea(list, filter, idea));
const hide = (queryClient: QueryClient, id: string) =>
  eachList(queryClient, (list) => removeIdea(list, id));

// Writes to ideas run one after another (an Undo can't overtake its archive).
const IDEA_SCOPE = { id: "ideas" };

export function useCreateIdea() {
  const queryClient = useQueryClient();
  return useMutation({
    scope: IDEA_SCOPE,
    mutationFn: (body: { text: string; space_id?: string | null }) => {
      const id = newId();
      return unwrap(api.POST("/api/ideas", { body: { ...body, id } }), () => {
        const now = new Date().toISOString();
        return {
          id,
          text: body.text,
          space_id: body.space_id ?? null,
          status: "open" as const,
          converted_task_id: null,
          created_at: now,
          updated_at: now,
        };
      });
    },
    // Shown as soon as the server answers, before the refetch.
    onSuccess: (idea) => show(queryClient, idea),
    onSettled: () => invalidateIdeas(queryClient),
  });
}

export type IdeaPatch = {
  text?: string;
  space_id?: string | null;
  status?: "open" | "archived";
};

/** Edit, move to another space, archive or unarchive (optimistic). */
export function useUpdateIdea() {
  const queryClient = useQueryClient();
  return useMutation({
    scope: IDEA_SCOPE,
    mutationFn: ({ idea, patch }: { idea: Idea; patch: IdeaPatch }) =>
      unwrap(
        api.PATCH("/api/ideas/{idea_id}", {
          params: { path: { idea_id: idea.id } },
          body: patch,
        }),
        () => ({ ...idea, ...patch }),
      ),
    onMutate: async ({ idea, patch }) => {
      await queryClient.cancelQueries({ queryKey: qk.ideasAll });
      show(queryClient, { ...idea, ...patch });
    },
    onError: (_e, { idea }) => show(queryClient, idea),
    onSuccess: (saved) => show(queryClient, saved),
    onSettled: () => invalidateIdeas(queryClient),
  });
}

/**
 * Delete with Undo (decision 27): the idea leaves the lists at once and the
 * DELETE is sent after the Undo window, or sooner when the tab is hidden.
 * `onSent` runs when the job starts (close the Undo toast then).
 * Returns `undo`: true when it was in time, false when already sent.
 */
export function useDeleteIdea() {
  const queryClient = useQueryClient();
  return (idea: Idea, onSent?: () => void) => {
    const key = `idea:${idea.id}`;
    hide(queryClient, idea.id);
    deferredDeletes.schedule(key, () => {
      onSent?.();
      unwrap(
        api.DELETE("/api/ideas/{idea_id}", {
          params: { path: { idea_id: idea.id } },
          // Still sent if this runs while the tab is closing.
          keepalive: true,
        }),
      )
        .catch((e: Error) => {
          show(queryClient, idea);
          toast.error(`Couldn’t delete the idea: ${e.message}`);
        })
        .finally(() => invalidateIdeas(queryClient));
    });
    return () => {
      if (!deferredDeletes.cancel(key)) return false;
      show(queryClient, idea);
      return true;
    };
  };
}

/** Turn an idea into a task (decision 26: the idea is marked converted and leaves the inbox). */
export function useConvertIdea() {
  const queryClient = useQueryClient();
  return useMutation({
    scope: IDEA_SCOPE,
    mutationFn: ({
      idea,
      body,
    }: {
      idea: Idea;
      body: { space_id: string; department_id?: string | null; title?: string };
    }) => {
      const id = newId(); // of the new task
      return unwrap(
        api.POST("/api/ideas/{idea_id}/convert", {
          params: { path: { idea_id: idea.id } },
          body: { ...body, id },
        }),
        () => {
          const title =
            body.title ??
            idea.text.trim().split(/\r?\n/)[0].trim().slice(0, 200);
          const task = localTask(id, {
            ...body,
            title,
            description: idea.text === title ? null : idea.text,
          });
          showNewTask(queryClient, task);
          return {
            idea: {
              ...idea,
              status: "converted" as const,
              converted_task_id: id,
            },
            task,
          };
        },
      );
    },
    onMutate: async ({ idea }) => {
      await queryClient.cancelQueries({ queryKey: qk.ideasAll });
      hide(queryClient, idea.id);
    },
    onError: (_e, { idea }) => show(queryClient, idea),
    onSettled: () => {
      invalidateIdeas(queryClient);
      invalidateTaskViews(queryClient);
    },
  });
}
