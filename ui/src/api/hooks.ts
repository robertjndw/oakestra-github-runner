import { addonQueryKey, useAddonClient, useAddonMutation } from '@oakestra/dashboard-sdk';
import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { ADDON_ID } from 'virtual:oakestra-addon';

import type {
  AppManifest,
  Cluster,
  Connection,
  Installation,
  JobPage,
  OakestraStatus,
  Pool,
  PoolInput,
  Runner,
  Status,
} from './types';

/** Live views refetch on this interval. */
const POLL_MS = 5000;

const keys = {
  all: () => addonQueryKey(ADDON_ID),
  status: () => addonQueryKey(ADDON_ID, 'status'),
  runners: () => addonQueryKey(ADDON_ID, 'runners'),
  jobs: (poolId: string, result: string) => addonQueryKey(ADDON_ID, 'jobs', poolId, result),
  pools: () => addonQueryKey(ADDON_ID, 'pools'),
  connections: () => addonQueryKey(ADDON_ID, 'connections'),
  clusters: () => addonQueryKey(ADDON_ID, 'clusters'),
  installations: (id: string) => addonQueryKey(ADDON_ID, 'installations', id),
};

// Config changes are rare and touch status, pools and connections at once, so every write
// refreshes all of this addon's queries instead of tracking which ones depend on what.
const EVERYTHING = [keys.all()];

const segment = encodeURIComponent;

export function useStatus() {
  const client = useAddonClient();
  return useQuery({
    queryKey: keys.status(),
    queryFn: ({ signal }) => client.get<Status>('/status', { signal }),
    refetchInterval: POLL_MS,
  });
}

export function useRunners() {
  const client = useAddonClient();
  return useQuery({
    queryKey: keys.runners(),
    queryFn: ({ signal }) => client.get<Runner[]>('/runners', { signal }),
    refetchInterval: POLL_MS,
  });
}

const JOBS_PAGE_SIZE = 50;

export function useJobs(poolId: string, result: string) {
  const client = useAddonClient();
  return useInfiniteQuery({
    queryKey: keys.jobs(poolId, result),
    queryFn: ({ pageParam, signal }) =>
      client.get<JobPage>('/jobs', {
        signal,
        // The backend reads an empty parameter as a filter for the empty value, so leave them out.
        query: {
          limit: JOBS_PAGE_SIZE,
          pool_id: poolId || undefined,
          result: result || undefined,
          before: pageParam || undefined,
        },
      }),
    initialPageParam: '',
    getNextPageParam: (last) => last.next || undefined,
    placeholderData: keepPreviousData,
    // Refetching re-reads every loaded page, so the list stays consistent while jobs finish.
    refetchInterval: POLL_MS,
  });
}

export function usePools() {
  const client = useAddonClient();
  return useQuery({
    queryKey: keys.pools(),
    queryFn: ({ signal }) => client.get<Pool[]>('/pools', { signal }),
  });
}

export function useConnections() {
  const client = useAddonClient();
  return useQuery({
    queryKey: keys.connections(),
    queryFn: ({ signal }) => client.get<Connection[]>('/connections', { signal }),
  });
}

export function useClusters() {
  const client = useAddonClient();
  return useQuery({
    queryKey: keys.clusters(),
    queryFn: ({ signal }) => client.get<Cluster[]>('/clusters', { signal }),
    // Names are a nicety, so callers fall back to ids when this fails and a retry only delays that.
    retry: false,
    staleTime: 30_000,
  });
}

export function useInstallations(connectionId: string) {
  const client = useAddonClient();
  return useQuery({
    queryKey: keys.installations(connectionId),
    queryFn: ({ signal }) =>
      client.get<Installation[]>(`/connections/${segment(connectionId)}/installations`, { signal }),
    retry: false,
  });
}

/** For the pool dialog, which shows a failure itself. */
export function useSavePool() {
  const client = useAddonClient();
  return useAddonMutation({
    mutationFn: ({ id, input }: { id?: string; input: PoolInput }) =>
      id
        ? client.put<Pool>(`/pools/${segment(id)}`, { body: input })
        : client.post<Pool>('/pools', { body: input }),
    errorMessage: false,
    success: (_, { id }) => (id ? 'Pool saved' : 'Pool created'),
    invalidate: EVERYTHING,
  });
}

export function useDeletePool() {
  const client = useAddonClient();
  return useAddonMutation({
    mutationFn: (id: string) => client.delete(`/pools/${segment(id)}`),
    errorMessage: 'Could not delete the pool',
    success: 'Pool deleted',
    invalidate: EVERYTHING,
  });
}

/** For the confirm dialog, which keeps the reason on screen instead of toasting it. */
export function useDeleteConnection() {
  const client = useAddonClient();
  return useAddonMutation({
    mutationFn: (id: string) => client.delete(`/connections/${segment(id)}`),
    errorMessage: false,
    success: 'Connection deleted',
    invalidate: EVERYTHING,
  });
}

/** The writes of the settings form, which shows their failures itself. */
export function useCreateTokenConnection() {
  const client = useAddonClient();
  return useAddonMutation({
    mutationFn: (body: { name: string; config_url: string; token: string }) =>
      client.post<Connection>('/connections', { body }),
    errorMessage: false,
    success: 'Connection created',
    invalidate: EVERYTHING,
  });
}

export function useStartAppManifest() {
  const client = useAddonClient();
  return useAddonMutation({
    mutationFn: (body: { name: string; config_url: string; redirect_url: string }) =>
      client.post<AppManifest>('/github/app-manifest', { body }),
    errorMessage: false,
  });
}

export function useSaveOakestraCredentials() {
  const client = useAddonClient();
  return useAddonMutation({
    mutationFn: (body: { username: string; password: string; organization?: string }) =>
      client.put<OakestraStatus>('/oakestra-credentials', { body }),
    errorMessage: false,
    success: 'Oakestra credentials saved',
    invalidate: EVERYTHING,
  });
}

export function useCompleteAppManifest() {
  const client = useAddonClient();
  return useAddonMutation({
    mutationFn: (body: { state: string; code: string }) =>
      client.post<Connection>('/github/app-manifest/complete', { body }),
    errorMessage: 'Could not finish the GitHub App setup',
    success: 'GitHub App created',
    invalidate: EVERYTHING,
  });
}

export function useSelectInstallation() {
  const client = useAddonClient();
  return useAddonMutation({
    mutationFn: ({ connectionId, installationId }: { connectionId: string; installationId: number }) =>
      client.put<Connection>(`/connections/${segment(connectionId)}/installation`, {
        body: { installation_id: installationId },
      }),
    errorMessage: 'Could not use the installation',
    success: 'Installation selected',
    invalidate: EVERYTHING,
  });
}
