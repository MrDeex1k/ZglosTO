import { readFileSync } from 'node:fs';
import { Injectable } from '@nestjs/common';
import { HYBRID_INTERNAL_TLS_GROUPS } from '@zglosto/contracts';
import { addCounter, recordHistogram } from '@zglosto/observability';
import { Pool, type PoolClient, type QueryResultRow } from 'pg';
import { validateDatabaseConnectionEnvironment } from '../../../config/env.ts';
import type {
  DatabaseClient,
  DatabaseParameter,
  DatabaseQueryResult,
  TransactionalDatabaseClient,
} from '../../../types.ts';
import { GracefulShutdownRegistry } from '../../platform/graceful-shutdown.registry.ts';
import { DatabaseReadinessProbe } from './database-readiness.probe.ts';

@Injectable()
export class DatabaseService extends DatabaseReadinessProbe implements TransactionalDatabaseClient {
  private poolInstance: Pool | null = null;
  private closed = false;

  constructor(shutdown: GracefulShutdownRegistry) {
    super();
    shutdown.register({ name: 'postgresql-pool', close: () => this.close() });
  }

  async check(): Promise<void> {
    await this.query('SELECT 1');
  }

  async query(
    text: string,
    parameters: readonly DatabaseParameter[] = [],
  ): Promise<DatabaseQueryResult> {
    return this.measured(this.pool(), text, parameters);
  }

  async transaction<Result>(
    operation: (client: DatabaseClient) => Promise<Result>,
  ): Promise<Result> {
    const poolClient = await this.pool().connect();
    const transactionClient: DatabaseClient = {
      query: (text, parameters: readonly DatabaseParameter[] = []) =>
        this.measured(poolClient, text, parameters),
    };

    let releaseError: Error | false = false;
    try {
      await poolClient.query('BEGIN');
      const result = await operation(transactionClient);
      await poolClient.query('COMMIT');
      return result;
    } catch (error: unknown) {
      try {
        await poolClient.query('ROLLBACK');
      } catch (rollbackError) {
        releaseError =
          rollbackError instanceof Error ? rollbackError : new Error('Rollback failed');
      }
      throw error;
    } finally {
      poolClient.release(releaseError);
    }
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    const pool = this.poolInstance;
    this.poolInstance = null;
    if (pool !== null) await pool.end();
  }

  private pool(): Pool {
    if (this.closed) throw new Error('PostgreSQL pool is closed');
    if (this.poolInstance === null) {
      const environment = validateDatabaseConnectionEnvironment();
      this.poolInstance = new Pool({
        connectionString: environment.url,
        connectionTimeoutMillis: environment.connectionTimeoutMs,
        idleTimeoutMillis: environment.idleTimeoutMs,
        max: environment.poolMax,
        // The server cancels first; the client limit covers an unresponsive connection.
        statement_timeout: 15_000,
        query_timeout: 20_000,
        ssl: {
          ca: readFileSync(environment.tlsCaPath, 'utf8'),
          minVersion: 'TLSv1.3',
          ecdhCurve: HYBRID_INTERNAL_TLS_GROUPS,
          rejectUnauthorized: true,
        },
      });
      this.poolInstance.on('error', () => {
        addCounter('zglosto_database_operations', 1, {
          operation: 'IDLE_CONNECTION',
          result: 'error',
        });
      });
    }
    return this.poolInstance;
  }

  private async measured(
    connection: Pool | PoolClient,
    text: string,
    parameters: readonly DatabaseParameter[],
  ): Promise<DatabaseQueryResult> {
    const operation = this.operation(text);
    const startedAt = performance.now();
    try {
      const result = await connection.query<QueryResultRow>(text, [...parameters]);
      addCounter('zglosto_database_operations', 1, { operation, result: 'success' });
      return { rows: result.rows, rowCount: result.rowCount ?? result.rows.length };
    } catch (error: unknown) {
      addCounter('zglosto_database_operations', 1, { operation, result: 'error' });
      throw error;
    } finally {
      recordHistogram(
        'zglosto_database_operation_duration_seconds',
        (performance.now() - startedAt) / 1_000,
        { operation },
      );
    }
  }

  private operation(text: string): string {
    return /^[A-Za-z]+/u.exec(text.trim())?.[0]?.toUpperCase() ?? 'UNKNOWN';
  }
}
