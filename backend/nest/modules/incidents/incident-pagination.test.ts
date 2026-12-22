import type { IncidentListQuery } from '@zglosto/contracts';
import { describe, expect, it, vi } from 'vitest';
import type { DatabaseService } from '../database/database.service.ts';
import type { IncidentClassifier } from '../llm-gateway/incident-classifier.ts';
import type { IncidentMediaService } from '../media/incident-media.service.ts';
import { incidentPageRequest } from './incident-pagination.ts';
import { PostgresIncidentAdapter } from './postgres-incident.adapter.ts';
import type { ServiceCatalogSynchronizer } from './service-catalog-synchronizer.ts';

/** Query strings decoded by lenient clients can carry explicit nulls past the schema's types. */
function queryWithNullFilters(limit?: number): IncidentListQuery {
  const query: Record<string, unknown> = { status: null, serviceKey: null };
  if (typeof limit === 'number') query.limit = limit;
  // SAFETY: the null filters are the case under test; every other field matches the schema.
  return query as IncidentListQuery;
}

function adapterWithRecordedQueries() {
  const query = vi.fn(async (_sql: string, _parameters?: readonly unknown[]) => ({ rows: [] }));
  // SAFETY: listPage only calls database.query and serviceCatalog.ensureSynchronized.
  const adapter = new PostgresIncidentAdapter(
    { query } as unknown as DatabaseService,
    {} as IncidentMediaService,
    {} as IncidentClassifier,
    { ensureSynchronized: async () => {} } as unknown as ServiceCatalogSynchronizer,
  );
  return { adapter, query };
}

describe('incidentPageRequest', () => {
  it('treats null status and service filters as absent', () => {
    expect(incidentPageRequest(queryWithNullFilters())).toBeNull();
  });

  it('drops null filters from a paged request', () => {
    const request = incidentPageRequest(queryWithNullFilters(10));
    expect(request).toEqual({ limit: 10, after: null });
    expect(request).not.toHaveProperty('status');
    expect(request).not.toHaveProperty('serviceKey');
  });
});

describe('PostgresIncidentAdapter.listPage', () => {
  it('adds no filter predicates for null status and service key', async () => {
    const { adapter, query } = adapterWithRecordedQueries();

    // SAFETY: mirrors a page request built before null filters were stripped.
    const page = { limit: 5, after: null, status: null, serviceKey: null } as unknown as Parameters<
      PostgresIncidentAdapter['pageAdminIncidents']
    >[0];
    await expect(adapter.pageAdminIncidents(page)).resolves.toEqual({
      items: [],
      nextCursor: null,
    });

    expect(query).toHaveBeenCalledOnce();
    const [sql, parameters] = query.mock.calls[0] ?? [];
    expect(sql).not.toMatch(/WHERE/);
    expect(sql).not.toMatch(/status_incydentu = \$/);
    expect(parameters).toEqual([6]);
  });

  it('keeps the service scope while ignoring a null status filter', async () => {
    const { adapter, query } = adapterWithRecordedQueries();

    // SAFETY: mirrors a page request built before null filters were stripped.
    const page = { limit: 5, after: null, status: null } as unknown as Parameters<
      PostgresIncidentAdapter['pageServiceIncidents']
    >[1];
    await adapter.pageServiceIncidents('roads', page);

    const [sql, parameters] = query.mock.calls[0] ?? [];
    expect(sql).toMatch(/WHERE i\.service_key = \$2\s/);
    expect(sql).not.toMatch(/status_incydentu = \$/);
    expect(parameters).toEqual([6, 'roads']);
  });
});

describe('PostgresIncidentAdapter lists without pagination', () => {
  const newestFirst =
    'i.data_zgloszenia DESC, i.godzina_zgloszenia DESC, i.id_zgloszenia DESC LIMIT 500';

  it.each([
    [
      'admin',
      (adapter: PostgresIncidentAdapter) => adapter.listAdminIncidents(),
      `ORDER BY ${newestFirst}`,
    ],
    [
      'resident',
      (adapter: PostgresIncidentAdapter) => adapter.listResidentIncidents('user-1'),
      `ORDER BY ${newestFirst}`,
    ],
    [
      'service',
      (adapter: PostgresIncidentAdapter) => adapter.listServiceIncidents('roads'),
      `ORDER BY i.status_incydentu, ${newestFirst}`,
    ],
  ])('keeps the newest reports within the %s limit', async (_list, load, expectedOrder) => {
    const { adapter, query } = adapterWithRecordedQueries();

    await load(adapter);

    expect(query.mock.calls.at(-1)?.[0].replaceAll(/\s+/g, ' ')).toContain(expectedOrder);
  });
});
