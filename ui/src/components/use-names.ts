import { useMemo } from 'react';

import { useClusters, useConnections, usePools } from '../api/hooks';

type NameLookup = (id: string | undefined) => string;

/**
 * Resolves ids to names, falling back to the id while the list is unavailable and to '-' for no
 * id. The function only changes when the list does.
 *
 * DataTable caches what an accessor returns per row and only rebuilds its rows when `data`
 * changes, so a name looked up inside an accessor stays stuck on the id when the list loads
 * after the table. Resolve names into the rows instead, with this function as a dependency.
 */
function useNames(items: { id: string; name: string }[] | undefined): NameLookup {
  return useMemo(() => {
    const byId = new Map((items ?? []).map((item) => [item.id, item.name]));
    return (id) => (id ? (byId.get(id) ?? id) : '-');
  }, [items]);
}

export function useClusterNames(): NameLookup {
  return useNames(useClusters().data);
}

export function usePoolNames(): NameLookup {
  return useNames(usePools().data);
}

export function useConnectionNames(): NameLookup {
  return useNames(useConnections().data);
}
