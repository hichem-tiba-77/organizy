import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
  type QueryKey,
} from "@tanstack/react-query";
import { useMemo } from "react";

import { revertFields } from "@/features/tasks/logic";
import { api, ApiError, unwrap, type Space, type SpaceColor } from "@/lib/api";
import { newId } from "@/lib/new-id";
import { qk } from "@/lib/query";
import { forgetRecent } from "@/lib/recent";

import {
  localSpace,
  nameTaken,
  showActiveSpace,
  showNewSpace,
} from "./offline";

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

/**
 * Refresh every view that lists spaces or departments. Today and its day
 * chips too: an archived space's tasks leave them.
 */
export function invalidateSpaces(queryClient: QueryClient) {
  for (const key of [
    qk.spacesAll,
    qk.spaceAll,
    qk.dashboardAll,
    qk.tasksAll,
    qk.agendaAll,
    qk.overviewAll,
  ]) {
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

/**
 * Field-level optimistic write for ONE space (same idea as tasks/api.ts):
 * remember only the fields this write changes, in every cached copy, and on
 * error revert only those that still hold this write's values. A failed rename
 * then never undoes another write that is still in flight or already saved.
 */
type SpaceRollback = {
  id: string;
  changes: { key: QueryKey; before: Partial<Space>; after: Partial<Space> }[];
  removed: { key: QueryKey; index: number; row: Space }[];
};

function cachedSpace(data: unknown, id: string): Space | undefined {
  if (Array.isArray(data)) return (data as Space[]).find((s) => s.id === id);
  const one = data as Space | undefined;
  return one && one.id === id ? one : undefined;
}

function spaceKeys(queryClient: QueryClient): QueryKey[] {
  return [
    ...queryClient.getQueriesData({ queryKey: qk.spaceAll }),
    ...queryClient.getQueriesData({ queryKey: qk.spacesAll }),
  ].map(([key]) => key);
}

async function patchSpaceFields(
  queryClient: QueryClient,
  id: string,
  fields: Partial<Space>,
): Promise<SpaceRollback> {
  await cancelSpaces(queryClient);
  const fieldKeys = Object.keys(fields) as (keyof Space)[];
  const pick = (s: Space) =>
    Object.fromEntries(fieldKeys.map((k) => [k, s[k]])) as Partial<Space>;
  const keys = spaceKeys(queryClient);
  const before = keys.flatMap((key) => {
    const s = cachedSpace(queryClient.getQueryData(key), id);
    return s ? [{ key, before: pick(s) }] : [];
  });
  patchSpaceEverywhere(queryClient, id, (s) => ({ ...s, ...fields }));
  const changes = before.flatMap(({ key, before }) => {
    const s = cachedSpace(queryClient.getQueryData(key), id);
    return s ? [{ key, before, after: pick(s) }] : [];
  });
  return { id, changes, removed: [] };
}

function rollbackSpace(queryClient: QueryClient, rb?: SpaceRollback) {
  if (!rb) return;
  const revert = (s: Space, before: Partial<Space>, after: Partial<Space>) =>
    s.id === rb.id ? revertFields(s, before, after) : s;
  for (const { key, before, after } of rb.changes)
    queryClient.setQueryData<Space | Space[]>(key, (data) =>
      Array.isArray(data)
        ? data.map((s) => revert(s, before, after))
        : data && revert(data, before, after),
    );
  // Put a removed row back as it is NOW (the full list or the space page,
  // already reverted above), not as it was: an edit that succeeded meanwhile
  // (e.g. a rename) must survive. The saved row is only the fallback.
  const current =
    queryClient
      .getQueryData<Space[]>(qk.spaces(true))
      ?.find((s) => s.id === rb.id) ??
    queryClient.getQueryData<Space>(qk.space(rb.id));
  for (const { key, index, row } of rb.removed)
    queryClient.setQueryData<Space[]>(key, (list) =>
      !list || list.some((s) => s.id === rb.id)
        ? list
        : [...list.slice(0, index), current ?? row, ...list.slice(index)],
    );
}

async function cancelSpaces(queryClient: QueryClient) {
  await Promise.all([
    queryClient.cancelQueries({ queryKey: qk.spaceAll }),
    queryClient.cancelQueries({ queryKey: qk.spacesAll }),
  ]);
}

function checkSpaceName(queryClient: QueryClient, name: string, self?: string) {
  if (nameTaken(queryClient.getQueryData(qk.spaces(true)), name, self))
    throw new ApiError(409, "A space with this name already exists");
}

function checkDepartmentName(
  queryClient: QueryClient,
  spaceId: string,
  name: string,
  self?: string,
) {
  const space = queryClient.getQueryData<Space>(qk.space(spaceId));
  if (nameTaken(space?.departments, name, self))
    throw new ApiError(
      409,
      "A department with this name already exists in this space",
    );
}

type SpaceInput = { name: string; color: SpaceColor; icon: string };

export function useCreateSpace() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: SpaceInput) => {
      checkSpaceName(queryClient, body.name);
      const id = newId();
      return unwrap(api.POST("/api/spaces", { body: { ...body, id } }), () => {
        const local = localSpace(id, body);
        showNewSpace(queryClient, local);
        return local;
      });
    },
    onSettled: () => invalidateSpaces(queryClient),
  });
}

export function useUpdateSpace(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: Partial<SpaceInput>) => {
      if (body.name) checkSpaceName(queryClient, body.name, id);
      return unwrap(
        api.PATCH("/api/spaces/{space_id}", {
          params: { path: { space_id: id } },
          body,
        }),
      );
    },
    // Optimistic: the header and the sidebar update at once.
    onMutate: async (body) => ({
      rollback: await patchSpaceFields(queryClient, id, body),
    }),
    onError: (_e, _v, ctx) => rollbackSpace(queryClient, ctx?.rollback),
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
            () => {
              showActiveSpace(queryClient, id);
              return queryClient.getQueryData<Space>(qk.space(id)) as Space;
            },
          ),
    onMutate: async (archive) => {
      const active = queryClient.getQueryData<Space[]>(qk.spaces(false));
      const index = active?.findIndex((s) => s.id === id) ?? -1;
      const row = index >= 0 ? active![index] : undefined;
      const rollback = await patchSpaceFields(queryClient, id, {
        archived_at: archive ? new Date().toISOString() : null,
      });
      // The active list (sidebar) drops an archived space at once.
      if (archive && row) {
        queryClient.setQueryData<Space[]>(qk.spaces(false), (list) =>
          list?.filter((s) => s.id !== id),
        );
        rollback.removed.push({ key: qk.spaces(false), index, row });
      }
      return { rollback };
    },
    onError: (_e, _v, ctx) => rollbackSpace(queryClient, ctx?.rollback),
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
      for (const key of [
        qk.spacesAll,
        qk.ideasAll,
        qk.agendaAll,
        qk.overviewAll,
      ]) {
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
    mutationFn: async (name: string) => {
      checkDepartmentName(queryClient, spaceId, name);
      const id = newId();
      return unwrap(
        api.POST("/api/spaces/{space_id}/departments", {
          params: { path: { space_id: spaceId } },
          body: { name, id },
        }),
        () => {
          const local = {
            id,
            space_id: spaceId,
            name,
            position: Number.MAX_SAFE_INTEGER,
          };
          patchSpaceEverywhere(queryClient, spaceId, (s) => ({
            ...s,
            departments: [...s.departments, local],
          }));
          return local;
        },
      );
    },
    onSettled: () => invalidateSpaces(queryClient),
  });
}

export function useRenameDepartment(spaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, name }: { id: string; name: string }) => {
      checkDepartmentName(queryClient, spaceId, name, id);
      return unwrap(
        api.PATCH("/api/departments/{department_id}", {
          params: { path: { department_id: id } },
          body: { name },
        }),
      );
    },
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
