import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { useMemo } from "react";

import { api, unwrap, type Space, type SpaceColor } from "@/lib/api";
import { qk } from "@/lib/query";
import { forgetRecent } from "@/lib/recent";

export function useSpaces(includeArchived = false) {
  return useQuery({
    queryKey: qk.spaces(includeArchived),
    queryFn: () =>
      unwrap(
        api.GET("/api/spaces", {
          params: { query: { include_archived: includeArchived } },
        }),
      ),
  });
}

/** id -> space lookup for cards that only carry a space_id. */
export function useSpaceMap(): Map<string, Space> {
  const { data } = useSpaces(true);
  return useMemo(() => new Map((data ?? []).map((s) => [s.id, s])), [data]);
}

export function useSpace(id: string) {
  return useQuery({
    queryKey: qk.space(id),
    queryFn: () =>
      unwrap(
        api.GET("/api/spaces/{space_id}", {
          params: { path: { space_id: id } },
        }),
      ),
  });
}

/** Refresh every view that lists spaces or departments. */
export function invalidateSpaces(queryClient: QueryClient) {
  for (const key of [qk.spacesAll, qk.spaceAll, qk.dashboardAll, qk.tasksAll]) {
    void queryClient.invalidateQueries({ queryKey: key });
  }
}

/** Apply `patch` to a space everywhere it is cached: its page and every list (sidebar). */
function patchSpaceEverywhere(
  queryClient: QueryClient,
  id: string,
  patch: (s: Space) => Space,
) {
  queryClient.setQueryData<Space>(qk.space(id), (s) => (s ? patch(s) : s));
  queryClient.setQueriesData<Space[]>({ queryKey: qk.spacesAll }, (list) =>
    list?.map((s) => (s.id === id ? patch(s) : s)),
  );
}

/** Every cached copy of the spaces, for rollback. */
function snapshotSpaces(queryClient: QueryClient) {
  return [
    ...queryClient.getQueriesData({ queryKey: qk.spaceAll }),
    ...queryClient.getQueriesData({ queryKey: qk.spacesAll }),
  ];
}

function restoreSpaces(
  queryClient: QueryClient,
  snapshot?: ReturnType<typeof snapshotSpaces>,
) {
  for (const [key, data] of snapshot ?? []) queryClient.setQueryData(key, data);
}

async function cancelSpaces(queryClient: QueryClient) {
  await Promise.all([
    queryClient.cancelQueries({ queryKey: qk.spaceAll }),
    queryClient.cancelQueries({ queryKey: qk.spacesAll }),
  ]);
}

type SpaceInput = { name: string; color: SpaceColor; icon: string };

export function useCreateSpace() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: SpaceInput) => unwrap(api.POST("/api/spaces", { body })),
    onSettled: () => invalidateSpaces(queryClient),
  });
}

export function useUpdateSpace(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: Partial<SpaceInput>) =>
      unwrap(
        api.PATCH("/api/spaces/{space_id}", {
          params: { path: { space_id: id } },
          body,
        }),
      ),
    onMutate: async (body) => {
      // Optimistic: the header and the sidebar update at once.
      await cancelSpaces(queryClient);
      const snapshot = snapshotSpaces(queryClient);
      patchSpaceEverywhere(queryClient, id, (s) => ({ ...s, ...body }));
      return { snapshot };
    },
    onError: (_e, _v, ctx) => restoreSpaces(queryClient, ctx?.snapshot),
    onSettled: () => invalidateSpaces(queryClient),
  });
}

export function useArchiveSpace(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (archive: boolean) =>
      archive
        ? unwrap(
            api.POST("/api/spaces/{space_id}/archive", {
              params: { path: { space_id: id } },
            }),
          )
        : unwrap(
            api.POST("/api/spaces/{space_id}/unarchive", {
              params: { path: { space_id: id } },
            }),
          ),
    onMutate: async (archive) => {
      await cancelSpaces(queryClient);
      const snapshot = snapshotSpaces(queryClient);
      const archivedAt = archive ? new Date().toISOString() : null;
      patchSpaceEverywhere(queryClient, id, (s) => ({
        ...s,
        archived_at: archivedAt,
      }));
      // The active list (sidebar) drops an archived space at once.
      if (archive) {
        queryClient.setQueryData<Space[]>(qk.spaces(false), (list) =>
          list?.filter((s) => s.id !== id),
        );
      }
      return { snapshot };
    },
    onError: (_e, _v, ctx) => restoreSpaces(queryClient, ctx?.snapshot),
    onSettled: () => invalidateSpaces(queryClient),
  });
}

export function useSpaceDeletePreview(id: string, enabled: boolean) {
  return useQuery({
    queryKey: qk.spaceDeletePreview(id),
    queryFn: () =>
      unwrap(
        api.GET("/api/spaces/{space_id}/delete-preview", {
          params: { path: { space_id: id } },
        }),
      ),
    enabled,
    staleTime: 0,
  });
}

export function useDeleteSpace(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      unwrap(
        api.DELETE("/api/spaces/{space_id}", {
          params: { path: { space_id: id } },
        }),
      ),
    onSuccess: () => forgetRecent("space", id),
    // The deleted space's page stays on screen until the caller navigates away:
    // refresh the lists now, but only mark its own queries stale (no refetch),
    // so it doesn't flash "Space not found" first.
    onSettled: () => {
      // Its own filtered dashboard would 404 (and toast) too: stale, not refetched.
      const own = qk.dashboard(id);
      for (const key of [qk.spacesAll, qk.ideasAll, qk.agendaAll]) {
        void queryClient.invalidateQueries({ queryKey: key });
      }
      void queryClient.invalidateQueries({
        queryKey: qk.dashboardAll,
        predicate: (q) => q.queryKey[1] !== own[1],
      });
      for (const key of [qk.spaceAll, qk.tasksAll, own]) {
        void queryClient.invalidateQueries({
          queryKey: key,
          refetchType: "none",
        });
      }
    },
  });
}

const SPACE_ORDER = "space-order";

/**
 * Reorder spaces. The list updates synchronously at the drop; requests share a
 * scope so they reach the server in order and it always ends on the last one.
 */
export function useReorderSpaces() {
  const queryClient = useQueryClient();
  const key = qk.spaces(false);
  const mutation = useMutation({
    scope: { id: SPACE_ORDER },
    mutationFn: (ids: string[]) =>
      unwrap(api.PUT("/api/spaces/order", { body: { ids } })),
    onError: () =>
      void queryClient.invalidateQueries({ queryKey: qk.spacesAll }),
    onSettled: () => {
      const pending = queryClient.isMutating({
        predicate: (m) => m.options.scope?.id === SPACE_ORDER,
      });
      if (pending <= 1) invalidateSpaces(queryClient);
    },
  });
  return (ids: string[]) => {
    void queryClient.cancelQueries({ queryKey: key });
    queryClient.setQueryData<Space[]>(key, (before) => {
      if (!before) return before;
      const byId = new Map(before.map((s) => [s.id, s]));
      return ids.map((id) => byId.get(id)).filter((s): s is Space => !!s);
    });
    mutation.mutate(ids);
  };
}

// --- Departments -------------------------------------------------------------

export function useCreateDepartment(spaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) =>
      unwrap(
        api.POST("/api/spaces/{space_id}/departments", {
          params: { path: { space_id: spaceId } },
          body: { name },
        }),
      ),
    onSettled: () => invalidateSpaces(queryClient),
  });
}

export function useRenameDepartment(spaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) =>
      unwrap(
        api.PATCH("/api/departments/{department_id}", {
          params: { path: { department_id: id } },
          body: { name },
        }),
      ),
    onMutate: async ({ id, name }) => {
      await queryClient.cancelQueries({ queryKey: qk.space(spaceId) });
      const before = queryClient.getQueryData<Space>(qk.space(spaceId));
      if (before) {
        queryClient.setQueryData(qk.space(spaceId), {
          ...before,
          departments: before.departments.map((d) =>
            d.id === id ? { ...d, name } : d,
          ),
        });
      }
      return { before };
    },
    onError: (_e, _v, ctx) =>
      ctx?.before && queryClient.setQueryData(qk.space(spaceId), ctx.before),
    onSettled: () => invalidateSpaces(queryClient),
  });
}

export function useDeleteDepartment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      unwrap(
        api.DELETE("/api/departments/{department_id}", {
          params: { path: { department_id: id } },
        }),
      ),
    onSettled: () => invalidateSpaces(queryClient),
  });
}

export function useReorderDepartments(spaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (ids: string[]) =>
      unwrap(
        api.PUT("/api/spaces/{space_id}/departments/order", {
          params: { path: { space_id: spaceId } },
          body: { ids },
        }),
      ),
    onMutate: async (ids) => {
      await queryClient.cancelQueries({ queryKey: qk.space(spaceId) });
      const before = queryClient.getQueryData<Space>(qk.space(spaceId));
      if (before) {
        const byId = new Map(before.departments.map((d) => [d.id, d]));
        queryClient.setQueryData(qk.space(spaceId), {
          ...before,
          departments: ids.map((id, position) => ({
            ...byId.get(id)!,
            position,
          })),
        });
      }
      return { before };
    },
    onError: (_e, _v, ctx) =>
      ctx?.before && queryClient.setQueryData(qk.space(spaceId), ctx.before),
    onSettled: () => invalidateSpaces(queryClient),
  });
}
