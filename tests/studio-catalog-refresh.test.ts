import assert from 'node:assert/strict';
import { test } from 'node:test';
import { migrateStudio } from '../domain/studio';

test('storefront shares recent reads and refreshes revised products after the cache expires', async t => {
  process.env.NEXT_PUBLIC_COMMUNITY_MODE = 'cloud';
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://catalog-test.example';
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'test-key';

  let now = 0;
  let revision = 1;
  const checks: string[] = [];
  const catalog = migrateStudio(null);
  const item = catalog.items.find(product => product.isPublished && !product.isArchived)!;
  t.mock.method(performance, 'now', () => now);
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL) => {
    const url = new URL(input instanceof Request ? input.url : input);
    assert.equal(url.pathname, '/rest/v1/studio_catalog_state');
    const fields = url.searchParams.get('select');
    checks.push(fields ?? '');
    return Response.json(fields === 'revision' ? { revision } : { revision, payload: catalog });
  });

  const { catalogRefreshMs, fetchStudioCatalog } = await import('../lib/studio-catalog');
  const { loadCloudCatalog } = await import('../lib/community-repository');
  const [first, concurrent] = await Promise.all([loadCloudCatalog(), loadCloudCatalog()]);
  assert.strictEqual(concurrent, first);
  assert.deepEqual(checks, ['revision,payload']);

  now += catalogRefreshMs - 1;
  assert.strictEqual(await loadCloudCatalog(), first);
  assert.equal(checks.length, 1);

  now += 1;
  assert.strictEqual(await loadCloudCatalog(), first);
  assert.deepEqual(checks, ['revision,payload', 'revision']);

  revision++;
  item.name = 'Обновлённое название';
  now += catalogRefreshMs;
  const updated = await loadCloudCatalog();
  assert.notStrictEqual(updated, first);
  assert.equal(updated.find(product => product.id === item.id)?.name, item.name);
  assert.deepEqual(checks.slice(-2), ['revision', 'revision,payload']);

  await fetchStudioCatalog(true);
  await fetchStudioCatalog(true);
  assert.deepEqual(checks.slice(-2), ['revision,payload', 'revision']);
});
