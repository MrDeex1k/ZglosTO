import { NotFound, S3ServiceException } from '@aws-sdk/client-s3';
import { expect, it, vi } from 'vitest';
import type { ObjectStorage } from '../storage/object-storage.ts';
import type { DatabaseClient } from '../types.ts';
import { ImageUploadValidationError, verifyIncidentImageUpload } from './incident-images.ts';

function verifyWithStorageError(error: Error) {
  const database = {
    query: vi.fn(async () => ({
      rows: [
        {
          checksum_sha256: 'checksum',
          incident_id: null,
          kind: 'report',
          mime_type: 'image/png',
          object_key: 'staging/image.png',
          size_bytes: 1,
          status: 'pending',
        },
      ],
    })),
  } as unknown as DatabaseClient;
  const storage = { headObject: vi.fn().mockRejectedValue(error) } as unknown as ObjectStorage;
  return verifyIncidentImageUpload(database, storage, 'report', null, 'upload-id');
}

it('reports a missing uploaded object as a validation error', async () => {
  const missing = new NotFound({ $metadata: { httpStatusCode: 404 }, message: 'NotFound' });

  await expect(verifyWithStorageError(missing)).rejects.toEqual(
    new ImageUploadValidationError('Uploaded image object was not found'),
  );
});

it('keeps a missing bucket as an infrastructure failure', async () => {
  const missing = new S3ServiceException({
    $fault: 'client',
    $metadata: { httpStatusCode: 404 },
    message: 'No such bucket',
    name: 'NoSuchBucket',
  });
  await expect(verifyWithStorageError(missing)).rejects.toBe(missing);
});

it('preserves storage failures other than a missing object', async () => {
  const unavailable = new S3ServiceException({
    $fault: 'server',
    $metadata: { httpStatusCode: 503 },
    message: 'Slow down',
    name: 'SlowDown',
  });

  await expect(verifyWithStorageError(unavailable)).rejects.toBe(unavailable);
});
