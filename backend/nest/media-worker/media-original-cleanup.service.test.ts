import { expect, it, vi } from 'vitest';
import type { DatabaseClient, DatabaseParameter } from '../../types.ts';
import { MediaOriginalCleanupService } from './media-original-cleanup.service.ts';

const uploadId = '9274cdd5-a76d-474f-8a61-bee6cd1a2116';
const objectKey = 'incidents/staging/test-image';

it.each([true, false])(
  'deletes the object only after claiming its upload (%s)',
  async (claimed) => {
    const order: string[] = [];
    const deleteUpload = vi.fn(async (_sql: string, _parameters?: readonly DatabaseParameter[]) => {
      order.push('claim');
      return claimed
        ? { rows: [{ object_key: objectKey }], rowCount: 1 }
        : { rows: [], rowCount: 0 };
    });
    const deleteObject = vi.fn(async (_key: string) => {
      order.push('storage');
    });
    const logWarning = vi.fn();
    const service = new MediaOriginalCleanupService(
      {
        query: vi
          .fn()
          .mockResolvedValueOnce({ rows: [] })
          .mockResolvedValueOnce({
            rows: [{ id: uploadId }],
          }),
        transaction: async (operation: (client: DatabaseClient) => Promise<void>) =>
          operation({ query: deleteUpload }),
      } as never,
      { warn: logWarning } as never,
      { deleteObject } as never,
    );

    await service.cleanupBatch(new AbortController().signal);

    expect(deleteUpload).toHaveBeenCalledWith(expect.stringContaining('RETURNING object_key'), [
      uploadId,
    ]);
    expect(order).toEqual(claimed ? ['claim', 'storage'] : ['claim']);
    if (claimed) expect(deleteObject).toHaveBeenCalledWith(objectKey);
    expect(logWarning).not.toHaveBeenCalled();
  },
);

it('stops between items once shutdown aborts the batch', async () => {
  const abort = new AbortController();
  const query = vi.fn().mockResolvedValueOnce({
    rows: [1, 2].map((revision) => ({ id: uploadId, object_key: objectKey, revision })),
  });
  const deleteObject = vi.fn(async () => abort.abort());
  const service = new MediaOriginalCleanupService(
    { query } as never,
    { warn: vi.fn() } as never,
    { deleteObject } as never,
  );

  await service.cleanupBatch(abort.signal);

  expect(deleteObject).toHaveBeenCalledOnce();
});

it.each([
  { queue: 'originals', size: 25, failures: 0, expected: true },
  { queue: 'originals', size: 25, failures: 24, expected: true },
  { queue: 'originals', size: 25, failures: 25, expected: false },
  { queue: 'originals', size: 24, failures: 0, expected: false },
  { queue: 'uploads', size: 25, failures: 0, expected: true },
  { queue: 'uploads', size: 25, failures: 25, expected: false },
])(
  'asks for a quick rerun only after progress on a full batch ($queue, $size rows, $failures failures)',
  async ({ queue, size, failures, expected }) => {
    const rows = Array.from({ length: size }, () => ({
      id: uploadId,
      object_key: objectKey,
      revision: 1,
    }));
    const query = vi.fn(async (sql: string) => {
      if (sql.includes('FROM incident_images')) return { rows: queue === 'originals' ? rows : [] };
      if (sql.includes('FROM image_uploads')) return { rows: queue === 'uploads' ? rows : [] };
      return { rows: [] };
    });
    let calls = 0;
    const deleteObject = vi.fn(async () => {
      calls += 1;
      if (calls <= failures) throw new Error('storage unavailable');
    });
    const warn = vi.fn();
    const service = new MediaOriginalCleanupService(
      {
        query,
        transaction: async (operation: (client: DatabaseClient) => Promise<void>) =>
          operation({ query: async () => ({ rows: [{ object_key: objectKey }], rowCount: 1 }) }),
      } as never,
      { warn } as never,
      { deleteObject } as never,
    );

    await expect(service.cleanupBatch(new AbortController().signal)).resolves.toBe(expected);

    expect(deleteObject).toHaveBeenCalledTimes(size);
    expect(warn).toHaveBeenCalledTimes(failures);
  },
);
