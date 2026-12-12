import { useListParams } from '@oakestra/dashboard-sdk';
import {
  Button,
  EmptyState,
  FilterChips,
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemTitle,
  MetaList,
  OptionSelect,
  Page,
  QueryState,
  RelativeTime,
  formatDuration,
  humanizeState,
} from '@oakestra/ui';
import { DataList } from '@oakestra/ui/data-table';
import { HistoryIcon } from 'lucide-react';
import { useMemo } from 'react';

import { useJobs, usePools } from '../api/hooks';
import type { Job } from '../api/types';
import { JobResultBadge } from '../components/status';
import { useClusterNames, usePoolNames } from '../components/use-names';

// Values GitHub reports in a scale set job completion. "running" is not a result: the backend
// stores an empty result for unfinished jobs, which the result filter cannot select.
const RESULT_OPTIONS = ['succeeded', 'failed', 'canceled', 'abandoned', 'skipped'].map((value) => ({
  value,
  label: humanizeState(value),
}));

type JobRow = Job & { pool_name: string; cluster_name: string };

// Module scope: DataList rebuilds its rows when these change.
const searchValue = (job: JobRow) =>
  `${job.repository} ${job.job_name} ${workflowName(job.workflow_ref)} ${job.runner_name ?? ''}`;
// The backend pages with a cursor ("Load more"), so the list must show every loaded job on one
// page. DataList has no switch for that; a page size no list reaches keeps its pager away.
const ALL_LOADED = [Number.MAX_SAFE_INTEGER];

function workflowName(ref: string | undefined): string {
  if (!ref) return '-';
  // owner/repo/.github/workflows/ci.yml@refs/heads/main -> ci.yml
  const path = ref.split('@')[0] ?? ref;
  return path.split('/').pop() ?? ref;
}

function durationOf(job: Job): number | undefined {
  if (!job.started_at || !job.finished_at) return undefined;
  const ms = new Date(job.finished_at).getTime() - new Date(job.started_at).getTime();
  return Number.isNaN(ms) || ms < 0 ? undefined : ms;
}

export default function JobsPage() {
  // Both filters go to the backend, which pages the filtered list.
  const list = useListParams({ filters: ['pool', 'result'] });
  const poolId = list.filters.pool.value ?? '';
  const result = list.filters.result.value ?? '';
  const jobs = useJobs(poolId, result);
  const pools = usePools();
  const poolName = usePoolNames();
  const clusterName = useClusterNames();

  // Names go into the rows, see useNames.
  const items = useMemo(
    () =>
      jobs.data?.pages.flatMap((page) =>
        page.items.map((job) => ({
          ...job,
          pool_name: poolName(job.pool_id),
          cluster_name: clusterName(job.cluster_id),
        })),
      ),
    [jobs.data, poolName, clusterName],
  );

  const filtered = poolId !== '' || result !== '';

  const toolbar = (
    <>
      <OptionSelect
        aria-label="Filter by pool"
        className="ghr:w-52"
        value={poolId}
        emptyOption={{ label: 'All pools' }}
        options={(pools.data ?? []).map((pool) => ({ value: pool.id, label: pool.name }))}
        onValueChange={(value) => list.filters.pool.onValueChange(value || null)}
      />
      <FilterChips label="Filter by result" options={RESULT_OPTIONS} {...list.filters.result} />
    </>
  );

  return (
    <Page title="Jobs" description="Jobs handled by your pools, newest first.">
      <QueryState query={jobs} skeleton="list" errorTitle="Could not load the jobs">
        {() => (
          <DataList
            label="Jobs"
            noun="job"
            data={items}
            getRowId={(job) => `${job.pool_id}:${job.request_id}`}
            searchValue={searchValue}
            searchPlaceholder="Search loaded jobs"
            globalFilter={list.search}
            onGlobalFilterChange={list.setSearch}
            pageSizeOptions={ALL_LOADED}
            toolbar={toolbar}
            emptyState={
              <EmptyState
                icon={<HistoryIcon aria-hidden />}
                title={filtered ? 'No jobs match these filters' : 'No jobs yet'}
                description={
                  filtered
                    ? 'Try another pool or result.'
                    : 'Jobs show up here once a workflow runs on one of your pools.'
                }
              />
            }
            renderItem={(job) => {
              const took = durationOf(job);
              return (
                <Item>
                  <ItemContent>
                    <ItemTitle>{job.repository}</ItemTitle>
                    <ItemDescription>
                      {job.job_name} in {workflowName(job.workflow_ref)}
                    </ItemDescription>
                    <MetaList size="xs">
                      <span>{job.pool_name}</span>
                      {job.queued_at ? (
                        <span>
                          Queued <RelativeTime value={job.queued_at} />
                        </span>
                      ) : null}
                      {job.finished_at ? (
                        <span>
                          Finished <RelativeTime value={job.finished_at} />
                        </span>
                      ) : null}
                      {took === undefined ? null : <span>Took {formatDuration(took)}</span>}
                      {job.runner_name ? (
                        <span>
                          Runner <span className="ghr:font-mono">{job.runner_name}</span>
                        </span>
                      ) : null}
                      {job.cluster_id ? <span>{job.cluster_name}</span> : null}
                      {job.worker_id ? (
                        <span>
                          Worker <span className="ghr:font-mono">{job.worker_id}</span>
                        </span>
                      ) : null}
                    </MetaList>
                  </ItemContent>
                  <ItemActions>
                    <JobResultBadge result={job.result} />
                  </ItemActions>
                </Item>
              );
            }}
          />
        )}
      </QueryState>
      {jobs.hasNextPage ? (
        <div className="ghr:flex ghr:justify-center">
          <Button variant="outline" loading={jobs.isFetchingNextPage} onClick={() => void jobs.fetchNextPage()}>
            {jobs.isFetchingNextPage ? 'Loading...' : 'Load more'}
          </Button>
        </div>
      ) : null}
    </Page>
  );
}
