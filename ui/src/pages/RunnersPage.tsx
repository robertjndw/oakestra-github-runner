import { useAddonPath } from '@oakestra/dashboard-sdk';
import {
  Button,
  EmptyState,
  Fact,
  FactList,
  Item,
  ItemActions,
  ItemContent,
  ItemTitle,
  Page,
  QueryState,
  RelativeTime,
} from '@oakestra/ui';
import { DataList } from '@oakestra/ui/data-table';
import { ContainerIcon } from 'lucide-react';
import { useMemo } from 'react';
import { Link } from 'react-router';

import { useRunners } from '../api/hooks';
import type { Runner } from '../api/types';
import { OakestraStatusBadge, RunnerStateBadge } from '../components/status';
import { useClusterNames, usePoolNames } from '../components/use-names';

type RunnerRow = Runner & { pool_name: string; cluster_name: string };

// Module scope: DataList rebuilds its rows when these change.
const searchValue = (runner: RunnerRow) =>
  `${runner.name} ${runner.pool_name} ${runner.cluster_name} ${runner.state}`;
const sortOptions = [
  { id: 'newest', label: 'Newest first', value: (runner: RunnerRow) => runner.created_at, desc: true },
  { id: 'pool', label: 'Pool', value: (runner: RunnerRow) => runner.pool_name },
] as const;

export default function RunnersPage() {
  const runners = useRunners();
  const poolName = usePoolNames();
  const clusterName = useClusterNames();
  const addonPath = useAddonPath();

  // Names go into the rows, see useNames.
  const rows = useMemo(
    () =>
      runners.data?.map((runner) => ({
        ...runner,
        pool_name: poolName(runner.pool_id),
        cluster_name: clusterName(runner.cluster_id),
      })),
    [runners.data, poolName, clusterName],
  );

  return (
    <Page
      title="Runners"
      description="Single-use runner containers that exist right now. The list refreshes every 5 seconds."
    >
      <QueryState query={runners} skeleton="list" errorTitle="Could not load the runners">
        {() => (
          <DataList
            label="Runners"
            noun="runner"
            data={rows}
            getRowId={(runner) => runner.name}
            searchValue={searchValue}
            searchPlaceholder="Search runners"
            sortOptions={sortOptions}
            emptyState={
              <EmptyState
                icon={<ContainerIcon aria-hidden />}
                title="No runners right now"
                description="Runners appear when jobs are queued for one of your pools. They are removed after the job ends."
                actions={
                  <Button asChild variant="outline">
                    <Link to={addonPath('pools')}>View pools</Link>
                  </Button>
                }
              />
            }
            renderItem={(runner) => (
              <Item>
                <ItemContent>
                  <ItemTitle className="ghr:font-mono">{runner.name}</ItemTitle>
                  <FactList layout="inline">
                    <Fact label="Pool">{runner.pool_name}</Fact>
                    <Fact label="Cluster">{runner.cluster_name}</Fact>
                    <Fact label="Worker">
                      {runner.worker_id ? <span className="ghr:font-mono">{runner.worker_id}</span> : undefined}
                    </Fact>
                    <Fact label="Job">{runner.job_request_id ? `#${runner.job_request_id}` : undefined}</Fact>
                    <Fact label="Created">
                      <RelativeTime value={runner.created_at} />
                    </Fact>
                  </FactList>
                </ItemContent>
                <ItemActions>
                  <OakestraStatusBadge status={runner.oakestra_status} />
                  <RunnerStateBadge state={runner.state} />
                </ItemActions>
              </Item>
            )}
          />
        )}
      </QueryState>
    </Page>
  );
}
