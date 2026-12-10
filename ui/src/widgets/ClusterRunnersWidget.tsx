import type { ClusterContext } from '@oakestra/dashboard-sdk';
import { useAddonPath } from '@oakestra/dashboard-sdk';
import {
  Item,
  ItemActions,
  ItemContent,
  ItemGroup,
  ItemTitle,
  QueryState,
  RelativeTime,
  Stack,
} from '@oakestra/ui';
import { Link } from 'react-router';

import { useRunners } from '../api/hooks';
import { RunnerStateBadge } from '../components/status';

export function ClusterRunnersWidget({ clusterId }: ClusterContext) {
  const runners = useRunners();
  const addonPath = useAddonPath();

  return (
    <QueryState query={runners} scope="section" errorTitle="Could not load the runners">
      {(list) => {
        const here = list.filter((runner) => runner.cluster_id === clusterId);
        if (here.length === 0) {
          return <p className="ghr:text-sm ghr:text-muted-foreground">No runners on this cluster right now.</p>;
        }
        return (
          <Stack gap="sm">
            <ItemGroup>
              {here.map((runner) => (
                <Item key={runner.name} size="sm">
                  <ItemContent>
                    <ItemTitle className="ghr:font-mono">{runner.name}</ItemTitle>
                  </ItemContent>
                  <ItemActions>
                    <RunnerStateBadge state={runner.state} />
                    <RelativeTime value={runner.created_at} className="ghr:text-sm ghr:text-muted-foreground" />
                  </ItemActions>
                </Item>
              ))}
            </ItemGroup>
            <Link className="ghr:text-sm ghr:underline ghr:underline-offset-2" to={addonPath('runners')}>
              All runners
            </Link>
          </Stack>
        );
      }}
    </QueryState>
  );
}
