import { readFileSync } from 'node:fs';
import {
  isRecord,
  parseLlmClassificationResponse,
  type LlmClassificationRequest,
  type LlmClassificationResponse,
  type LlmFallbackReason,
  type LlmHealthResponse,
} from '@zglosto/contracts';
import type { LlmGatewayEnvironment } from './environment.ts';
import {
  BASAL_LOGPROBS,
  BASAL_PROMPT_VERSION,
  basalCompletionPrompt,
  basalProbabilities,
  parseBasalClassification,
  type BasalVariant,
} from './basal.ts';

export interface ModelRuntime {
  readonly name: string;
  classify(request: LlmClassificationRequest): Promise<LlmClassificationResponse>;
  health(): Promise<LlmHealthResponse>;
}

function fallback(reason: LlmFallbackReason): LlmClassificationResponse {
  return {
    classification: 'unknown',
    serviceKey: null,
    confidence: null,
    reason,
    modelAvailable: false,
    source: 'fallback',
  };
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    // Keep the deadline through body consumption and never redirect report data.
    const response = await fetch(url, { ...init, redirect: 'error', signal: controller.signal });
    if (!response.ok) throw new Error('Model provider is unavailable');
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

function timeoutReason(error: unknown): LlmFallbackReason {
  return error instanceof Error && error.name === 'AbortError' ? 'timeout' : 'unavailable';
}

function readDockerModelRunnerContent(payload: unknown): string {
  if (!isRecord(payload) || !Array.isArray(payload.choices)) {
    throw new Error('Docker Model Runner response has no choices');
  }
  const first = payload.choices[0];
  if (!isRecord(first) || !isRecord(first.message) || typeof first.message.content !== 'string') {
    throw new Error('Docker Model Runner response has no message content');
  }
  return first.message.content;
}

function parseDockerModelRunnerClassification(content: string): LlmClassificationResponse {
  const trimmed = content.trim();
  const json =
    trimmed.startsWith('```json\n') && trimmed.endsWith('\n```')
      ? trimmed.slice('```json\n'.length, -'\n```'.length).trim()
      : trimmed;
  const payload: unknown = JSON.parse(json);
  if (!isRecord(payload)) throw new Error('Model output is not an object');
  return parseLlmClassificationResponse({
    classification: payload.classification,
    serviceKey: null,
    confidence: Object.hasOwn(payload, 'confidence') ? payload.confidence : null,
    modelAvailable: true,
    source: 'model',
    reason: null,
  });
}

function modelPrompt(request: LlmClassificationRequest): {
  messages: Array<{ role: 'system' | 'user'; content: string }>;
} {
  const systemPrompt = [
    'Odpowiedz wyłącznie poprawnym obiektem JSON z dokładnie dwoma polami: classification oraz confidence.',
    'classification ma mieć wartość municipal albo emergency.',
    'confidence ma być liczbą od 0 do 1.',
    'Emergency oznacza wyłącznie bezpośrednie zagrożenie życia, zdrowia, mienia lub bezpieczeństwa.',
    'W innych przypadkach wybierz municipal.',
  ].join(' ');
  return {
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: request.description },
    ],
  };
}

function dockerModelRunnerEndpoint(
  environment: LlmGatewayEnvironment,
  path: 'completions' | 'models',
): string {
  const baseUrl = environment.dockerModelRunnerUrl.replace(/\/+$/, '');
  if (baseUrl.endsWith('/v1')) return `${baseUrl}/${path}`;
  return `${baseUrl}/engines/${environment.dockerModelRunnerEngine}/v1/${path}`;
}

// Readiness probes and the public status endpoint share one upstream request per interval.
const HEALTH_CACHE_MS = 5_000;

function cachedHealth(probe: () => Promise<LlmHealthResponse>): () => Promise<LlmHealthResponse> {
  let cached: { expiresAt: number; value: LlmHealthResponse } | null = null;
  let inFlight: Promise<LlmHealthResponse> | null = null;
  return async () => {
    if (cached !== null && performance.now() < cached.expiresAt) return cached.value;
    inFlight ??= probe()
      .then((value) => {
        cached = { expiresAt: performance.now() + HEALTH_CACHE_MS, value };
        return value;
      })
      .finally(() => {
        inFlight = null;
      });
    return inFlight;
  };
}

function basalVariant(model: string): BasalVariant {
  return model.toLowerCase().includes('basal-omni') ? 'basal-omni-1.0-mini' : 'basal-2.0-mini';
}

function normalizedModelId(model: string): string {
  return model.startsWith('docker.io/') ? model.slice('docker.io/'.length) : model;
}

export class DockerModelRunnerRuntime implements ModelRuntime {
  readonly name = 'docker-model-runner';
  readonly health = cachedHealth(() => this.probeHealth());

  constructor(private readonly environment: LlmGatewayEnvironment) {}

  private withDiagnostics(
    result: LlmClassificationResponse,
    startedAt: number,
    payload?: unknown,
  ): LlmClassificationResponse {
    const probabilities = result.source === 'model' ? basalProbabilities(payload) : null;
    const servedModel = isRecord(payload) && typeof payload.model === 'string' ? payload.model : '';
    // Read the actually served immutable OCI bundle, never infer revision from a mutable tag.
    const bundle = /^\/models\/bundles\/sha256\/([0-9a-f]{64})\/model\/[^/]+\.gguf$/.exec(
      servedModel,
    );
    return {
      ...result,
      diagnostics: {
        confidenceRaw: probabilities
          ? Math.max(probabilities.municipal, probabilities.emergency)
          : null,
        pEmergencyRaw: probabilities?.emergency ?? null,
        modelId: this.environment.dockerModelRunnerModel,
        modelRevision: bundle ? `sha256:${bundle[1]}` : null,
        promptVersion: BASAL_PROMPT_VERSION,
        latencyMs: Math.min(2_147_483_647, Math.max(0, Math.round(performance.now() - startedAt))),
        calibrationVersion: null,
      },
    };
  }

  async classify(request: LlmClassificationRequest): Promise<LlmClassificationResponse> {
    const startedAt = performance.now();
    let payload: unknown;
    try {
      payload = await fetchWithTimeout(
        dockerModelRunnerEndpoint(this.environment, 'completions'),
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            model: this.environment.dockerModelRunnerModel,
            temperature: 1,
            top_k: 0,
            top_p: 1,
            min_p: 0,
            max_tokens: 1,
            stream: false,
            logprobs: BASAL_LOGPROBS,
            prompt: basalCompletionPrompt(
              request.description,
              basalVariant(this.environment.dockerModelRunnerModel),
            ),
          }),
        },
        this.environment.upstreamTimeoutMs,
      );
    } catch (error) {
      return this.withDiagnostics(
        fallback(error instanceof SyntaxError ? 'invalid_response' : timeoutReason(error)),
        startedAt,
      );
    }
    try {
      return this.withDiagnostics(parseBasalClassification(payload), startedAt, payload);
    } catch {
      return this.withDiagnostics(fallback('invalid_response'), startedAt, payload);
    }
  }

  private async probeHealth(): Promise<LlmHealthResponse> {
    try {
      const payload = await fetchWithTimeout(
        dockerModelRunnerEndpoint(this.environment, 'models'),
        {},
        this.environment.upstreamTimeoutMs,
      );
      if (!isRecord(payload) || !Array.isArray(payload.data)) {
        throw new Error('Docker Model Runner model list is invalid');
      }
      const modelAvailable = payload.data.some(
        (model) =>
          isRecord(model) &&
          typeof model.id === 'string' &&
          normalizedModelId(model.id) ===
            normalizedModelId(this.environment.dockerModelRunnerModel),
      );
      return {
        status: 'ok',
        service: 'llm_gateway',
        model: this.environment.dockerModelRunnerModel,
        enabled: true,
        loaded: modelAvailable,
        error: modelAvailable ? null : 'model_unavailable',
      };
    } catch {
      return unavailableHealth(this.environment.dockerModelRunnerModel);
    }
  }
}

function openAiCompatibleEndpoint(
  environment: LlmGatewayEnvironment,
  path: 'chat/completions' | 'models',
): string {
  return `${environment.openAiCompatibleUrl.replace(/\/+$/u, '')}/${path}`;
}

function externalAuthorizationHeader(environment: LlmGatewayEnvironment): string {
  const apiKey = readFileSync(environment.openAiCompatibleApiKeyFile, 'utf8').trim();
  if (apiKey.length === 0) throw new Error('OpenAI-compatible API key file is empty');
  return `Bearer ${apiKey}`;
}

export class OpenAiCompatibleRuntime implements ModelRuntime {
  readonly name = 'openai-compatible';
  readonly health = cachedHealth(() => this.probeHealth());
  private readonly authorizationHeader: string;

  constructor(private readonly environment: LlmGatewayEnvironment) {
    this.authorizationHeader = externalAuthorizationHeader(environment);
  }

  async classify(request: LlmClassificationRequest): Promise<LlmClassificationResponse> {
    let payload: unknown;
    try {
      payload = await fetchWithTimeout(
        openAiCompatibleEndpoint(this.environment, 'chat/completions'),
        {
          method: 'POST',
          headers: {
            authorization: this.authorizationHeader,
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            model: this.environment.openAiCompatibleModel,
            temperature: this.environment.openAiCompatibleTemperature,
            max_tokens: this.environment.openAiCompatibleMaxTokens,
            stream: false,
            response_format: { type: 'json_object' },
            ...modelPrompt(request),
          }),
        },
        this.environment.upstreamTimeoutMs,
      );
    } catch (error) {
      return fallback(error instanceof SyntaxError ? 'invalid_response' : timeoutReason(error));
    }
    try {
      return parseDockerModelRunnerClassification(readDockerModelRunnerContent(payload));
    } catch {
      return fallback('invalid_response');
    }
  }

  private async probeHealth(): Promise<LlmHealthResponse> {
    try {
      const payload = await fetchWithTimeout(
        openAiCompatibleEndpoint(this.environment, 'models'),
        {
          headers: {
            authorization: this.authorizationHeader,
          },
        },
        this.environment.upstreamTimeoutMs,
      );
      if (!isRecord(payload) || !Array.isArray(payload.data)) {
        throw new Error('OpenAI-compatible model list is invalid');
      }
      const modelAvailable = payload.data.some(
        (model) =>
          isRecord(model) &&
          typeof model.id === 'string' &&
          model.id === this.environment.openAiCompatibleModel,
      );
      return {
        status: 'ok',
        service: 'llm_gateway',
        model: this.environment.openAiCompatibleModel,
        enabled: true,
        loaded: modelAvailable,
        error: modelAvailable ? null : 'model_unavailable',
      };
    } catch {
      return unavailableHealth(this.environment.openAiCompatibleModel);
    }
  }
}

function unavailableHealth(model: string): LlmHealthResponse {
  return {
    status: 'ok',
    service: 'llm_gateway',
    model,
    enabled: false,
    loaded: false,
    error: 'model_unavailable',
  };
}

export class DisabledRuntime implements ModelRuntime {
  readonly name = 'disabled';

  async classify(): Promise<LlmClassificationResponse> {
    return fallback('disabled');
  }

  async health(): Promise<LlmHealthResponse> {
    return {
      status: 'ok',
      service: 'llm_gateway',
      model: 'disabled',
      enabled: false,
      loaded: false,
      error: 'model_disabled',
    };
  }
}

export function createRuntime(environment: LlmGatewayEnvironment): ModelRuntime {
  if (environment.runtime === 'docker-model-runner') {
    return new DockerModelRunnerRuntime(environment);
  }
  if (environment.runtime === 'openai-compatible') {
    return new OpenAiCompatibleRuntime(environment);
  }
  return new DisabledRuntime();
}
