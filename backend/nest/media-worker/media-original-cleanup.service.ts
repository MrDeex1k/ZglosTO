import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { DatabaseService } from '../modules/database/database.service.ts';
import { ObjectStorageService } from '../modules/storage/object-storage.service.ts';
import { StructuredLogger } from '../platform/structured-logger.ts';

const CLEANUP_BATCH_SIZE = 25;

const CleanupRowSchema = z.object({
  id: z.string().uuid(),
  object_key: z.string().min(1),
  revision: z.number().int().positive(),
});

const ExpiredUploadRowSchema = z.object({ id: z.string().uuid() });
const ClaimedUploadRowSchema = z.object({ object_key: z.string().min(1) });

@Injectable()
export class MediaOriginalCleanupService {
  constructor(
    private readonly database: DatabaseService,
    private readonly logger: StructuredLogger,
    private readonly storage: ObjectStorageService,
  ) {}

  async cleanupOne(imageId: string, revision: number, objectKey: string): Promise<boolean> {
    try {
      await this.storage.deleteObject(objectKey);
      await this.database.query(
        `UPDATE incident_images
         SET original_deleted_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
         WHERE id = $1 AND revision = $2 AND status = 'ready' AND original_object_key = $3`,
        [imageId, revision, objectKey],
      );
      return true;
    } catch (error: unknown) {
      this.logger.warn(
        {
          error: error instanceof Error ? error.message : 'unknown',
          event: 'media_worker.original.cleanup_failed',
          imageId,
        },
        MediaOriginalCleanupService.name,
      );
      return false;
    }
  }

  /**
   * Returns true when a full batch handled at least one item, so more work is likely waiting.
   * A batch that only failed returns false and waits for the regular interval.
   */
  async cleanupBatch(signal: AbortSignal): Promise<boolean> {
    const images = await this.database.query(
      `SELECT id::text, revision, original_object_key AS object_key
       FROM incident_images
       WHERE status = 'ready' AND original_deleted_at IS NULL
       ORDER BY updated_at
       LIMIT ${CLEANUP_BATCH_SIZE}`,
    );
    let cleanedImages = 0;
    for (const raw of images.rows) {
      if (signal.aborted) return false;
      const row = CleanupRowSchema.parse(raw);
      // Cleanup is deliberately sequential to cap pressure on small local Object Storage.
      // oxlint-disable-next-line no-await-in-loop
      if (await this.cleanupOne(row.id, row.revision, row.object_key)) cleanedImages += 1;
    }

    if (signal.aborted) return false;
    const expired = await this.database.query(
      `SELECT id::text
       FROM image_uploads
       WHERE status = 'pending' AND expires_at <= CURRENT_TIMESTAMP
       ORDER BY expires_at
       LIMIT ${CLEANUP_BATCH_SIZE}`,
    );
    let cleanedUploads = 0;
    for (const raw of expired.rows) {
      if (signal.aborted) return false;
      const row = ExpiredUploadRowSchema.parse(raw);
      try {
        // The conditional DELETE obtains the row lock before S3 cleanup. If attachment
        // wins the lock, PostgreSQL rechecks the status and returns no key to delete.
        // oxlint-disable-next-line no-await-in-loop
        await this.database.transaction(async (transaction) => {
          const removed = await transaction.query(
            `DELETE FROM image_uploads
             WHERE id = $1 AND status = 'pending' AND expires_at <= CURRENT_TIMESTAMP
             RETURNING object_key`,
            [row.id],
          );
          const upload = removed.rows[0];
          if (upload != null) {
            await this.storage.deleteObject(ClaimedUploadRowSchema.parse(upload).object_key);
          }
        });
        cleanedUploads += 1;
      } catch (error: unknown) {
        this.logger.warn(
          {
            error: error instanceof Error ? error.message : 'unknown',
            event: 'media_worker.staging.cleanup_failed',
            uploadId: row.id,
          },
          MediaOriginalCleanupService.name,
        );
      }
    }
    return (
      (images.rows.length === CLEANUP_BATCH_SIZE && cleanedImages > 0) ||
      (expired.rows.length === CLEANUP_BATCH_SIZE && cleanedUploads > 0)
    );
  }
}
