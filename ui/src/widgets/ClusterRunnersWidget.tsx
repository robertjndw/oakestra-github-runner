import type { ClusterContext } from '@oakestra/dashboard-sdk';
import { useAddonPath } from '@oakestra/dashboard-sdk';
import {
  Button,
  EmptyState,
  Item,
  ItemActions,
  ItemContent,
  ItemGroup,
  ItemTitle,
  QueryState,
  RelativeTime,
  Stack,
  captionClassName,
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
          return <EmptyState size="sm" title="No runners on this cluster" />;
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
                    <RelativeTime value={runner.created_at} className={captionClassName} />
                  </ItemActions>
                </Item>
              ))}
            </ItemGroup>
            <div>
              <Button asChild variant="outline" size="sm">
                <Link to={addonPath('runners')}>View runners</Link>
              </Button>
            </div>
          </Stack>
        );
      }}
    </QueryState>
  );
}
