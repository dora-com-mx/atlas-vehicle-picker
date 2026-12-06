import type {
  CanonicalVehicle,
  VehicleCatalogAdapter,
  VehicleIdentity,
  VehiclePickerErrorCode,
  VehiclePickerFailureClass,
  VehiclePickerInstrumentation,
  VehiclePickerOperationHandle,
  VehiclePickerStatusClass,
  VehicleSearchResult,
} from '../../core/index.js';
import {
  NOOP_VEHICLE_PICKER_INSTRUMENTATION,
  VehiclePickerError,
  safeVehiclePickerInstrumentation,
  statusClassOf,
} from '../../core/index.js';
import {
  isCatalogDotSegment,
  normalizeDoraVehicleRow,
  parseDoraResolveEnvelope,
  parseDoraSearchEnvelope,
} from './schemas.js';

export interface DoraVehicleCatalogAdapterOptions {
  readonly basePath?: string;
  readonly fetch?: typeof globalThis.fetch;
  readonly timeoutMs?: number;
  readonly maxResponseBytes?: number;
  readonly instrumentation?: VehiclePickerInstrumentation;
}

type SafeErrorDetails = {
  readonly status?: number;
  readonly correlationId?: string;
};

type TransportResponse = {
  readonly body: unknown;
  readonly statusClass: VehiclePickerStatusClass;
  readonly correlationId?: string;
};

class TransportTelemetryError extends Error {
  constructor(
    readonly publicError: VehiclePickerError,
    readonly failureClass: VehiclePickerFailureClass,
    readonly statusClass: VehiclePickerStatusClass,
  ) {
    super('Dora transport failed.');
    this.name = 'TransportTelemetryError';
  }
}

const DEFAULT_BASE_PATH = '/api/vehicle-catalog';
const DEFAULT_TIMEOUT_MS = 10_000;
const MAX_TIMEOUT_MS = 60_000;
const DEFAULT_MAX_RESPONSE_BYTES = 1_000_000;
const MAX_RESPONSE_BYTES = 5_000_000;
const SAFE_CORRELATION_ID = /^[A-Za-z0-9._:-]{1,80}$/u;
const JSON_CONTENT_TYPE = /^application\/(?:[A-Za-z0-9!#$&^_.+-]+\+)?json(?:\s*;|\s*$)/iu;

function vehicleError(
  code: VehiclePickerErrorCode,
  message: string,
  retryable: boolean,
  details: SafeErrorDetails = {},
): VehiclePickerError {
  return new VehiclePickerError(message, {
    code,
    retryable,
    ...(details.status === undefined ? {} : { status: details.status }),
    ...(details.correlationId === undefined ? {} : { correlationId: details.correlationId }),
  });
}

function normalizeBasePath(basePath = DEFAULT_BASE_PATH): string {
  if (typeof basePath !== 'string' || basePath.length === 0) {
    throw vehicleError('invalid_configuration', 'Invalid Dora catalog configuration.', false);
  }
  if (!basePath.startsWith('/') || basePath.startsWith('//') || /[\\?#\u0000-\u001f\u007f]/u.test(basePath)) {
    throw vehicleError('invalid_configuration', 'Dora catalog base path must be same-origin.', false);
  }
  // Use the page origin, not document.baseURI (which a <base> can change).
  // Without a browser location, preserve root-relative URLs for injected fetch.
  const origin = globalThis.location?.origin;
  const reference = origin ?? 'https://catalog.invalid';
  let resolved: URL;
  try {
    resolved = new URL(basePath, reference);
  } catch {
    throw vehicleError('invalid_configuration', 'Invalid Dora catalog configuration.', false);
  }
  if (resolved.origin !== reference || !/^https?:$/u.test(resolved.protocol) || resolved.pathname.startsWith('//')) {
    throw vehicleError('invalid_configuration', 'Dora catalog base path must be same-origin.', false);
  }
  return (origin ?? '') + resolved.pathname.replace(/\/+$/u, '');
}

function validateFetch(fetcher: typeof globalThis.fetch | undefined): typeof globalThis.fetch {
  const selected = fetcher ?? globalThis.fetch;
  if (typeof selected !== 'function') {
    throw vehicleError('invalid_configuration', 'Fetch is unavailable for the Dora catalog adapter.', false);
  }
  return selected.bind(globalThis) as typeof globalThis.fetch;
}

function validateBoundedInteger(value: number | undefined, fallback: number, maximum: number, label: string): number {
  if (value === undefined) return fallback;
  if (!Number.isInteger(value) || value < 1 || value > maximum) {
    throw vehicleError('invalid_configuration', `Invalid Dora catalog ${label}.`, false);
  }
  return value;
}

function readInstrumentationOption(options: DoraVehicleCatalogAdapterOptions): VehiclePickerInstrumentation {
  try {
    return safeVehiclePickerInstrumentation(
      options.instrumentation ?? NOOP_VEHICLE_PICKER_INSTRUMENTATION,
    );
  } catch {
    return NOOP_VEHICLE_PICKER_INSTRUMENTATION;
  }
}

function validateQuery(query: string): string {
  if (typeof query !== 'string') throw vehicleError('invalid_query', 'Enter at least two characters.', false);
  const trimmed = query.trim();
  if (trimmed.length < 2 || trimmed.length > 120) {
    throw vehicleError('invalid_query', 'Enter between 2 and 120 characters.', false);
  }
  return trimmed;
}

function validateLimit(limit: number): number {
  if (!Number.isInteger(limit) || limit < 1 || limit > 20) {
    throw vehicleError('invalid_query', 'Search limit must be between 1 and 20.', false);
  }
  return limit;
}

function validateIdentity(identity: VehicleIdentity): VehicleIdentity {
  if (!identity || typeof identity !== 'object') {
    throw vehicleError('invalid_query', 'Vehicle identity is required.', false);
  }
  const { id, year, make, model } = identity;
  if (typeof id !== 'string' || id.trim().length === 0) {
    throw vehicleError('invalid_query', 'Vehicle id is required.', false);
  }
  if (isCatalogDotSegment(id.trim())) {
    throw vehicleError('invalid_query', 'Vehicle id cannot be a dot segment.', false);
  }
  if (!Number.isInteger(year)) {
    throw vehicleError('invalid_query', 'Vehicle year is required.', false);
  }
  if (typeof make !== 'string' || make.trim().length === 0) {
    throw vehicleError('invalid_query', 'Vehicle make is required.', false);
  }
  if (typeof model !== 'string' || model.trim().length === 0) {
    throw vehicleError('invalid_query', 'Vehicle model is required.', false);
  }
  return { id, year, make, model };
}

function appendQuery(path: string, params: Record<string, string | number>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) search.set(key, String(value));
  return `${path}?${search.toString()}`;
}

function searchUrl(basePath: string, query: string, limit: number): string {
  const prefix = basePath === '/' ? '' : basePath;
  return appendQuery(`${prefix}/search`, { q: query, limit });
}

function resolveUrl(basePath: string, identity: VehicleIdentity): string {
  const prefix = basePath === '/' ? '' : basePath;
  return appendQuery(`${prefix}/vehicles/${encodeURIComponent(identity.id)}`, {
    year: identity.year,
    make: identity.make,
    model: identity.model,
  });
}

function safeStatus(status: number): number | undefined {
  return Number.isInteger(status) && status >= 100 && status <= 599 ? status : undefined;
}

function safeCorrelationId(value: unknown, sensitiveValues: ReadonlySet<string>): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return SAFE_CORRELATION_ID.test(trimmed) && !sensitiveValues.has(trimmed) ? trimmed : undefined;
}

function sensitiveStringsFrom(value: unknown, initial: readonly unknown[] = []): ReadonlySet<string> {
  const strings = new Set<string>();
  for (const candidate of initial) if (typeof candidate === 'string') strings.add(candidate);
  const pending: unknown[] = [value];
  const seen = new WeakSet<object>();
  while (pending.length > 0) {
    const candidate = pending.pop();
    if (typeof candidate === 'string') {
      strings.add(candidate);
      continue;
    }
    if (!candidate || typeof candidate !== 'object' || seen.has(candidate)) continue;
    seen.add(candidate);
    try {
      if (Array.isArray(candidate)) {
        pending.push(...candidate);
        continue;
      }
      for (const [key, nested] of Object.entries(candidate)) {
        if (key === 'trace_id' || key === 'correlation_id') continue;
        pending.push(nested);
      }
    } catch {
      // Correlation is optional; hostile traversal simply omits it.
      return strings;
    }
  }
  return strings;
}

function extractCorrelationFromUnknown(value: unknown, requestSensitiveValues: readonly unknown[] = []): string | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const record = value as { readonly trace_id?: unknown; readonly correlation_id?: unknown };
  const sensitiveValues = sensitiveStringsFrom(value, requestSensitiveValues);
  return safeCorrelationId(record.trace_id, sensitiveValues) ?? safeCorrelationId(record.correlation_id, sensitiveValues);
}

function cancelResponseBody(response: Response): void {
  try {
    void response.body?.cancel().catch(() => undefined);
  } catch {
    // Preserve the intended public error when cancellation itself fails.
  }
}

function assertJsonContentType(response: Response): void {
  const contentType = response.headers.get('content-type');
  if (contentType === null || !JSON_CONTENT_TYPE.test(contentType)) {
    cancelResponseBody(response);
    throw vehicleError(
      'invalid_response',
      'Dora catalog returned an invalid response.',
      false,
      safeStatus(response.status) === undefined ? {} : { status: response.status },
    );
  }
}

function declaredContentLength(response: Response): number | undefined {
  const raw = response.headers.get('content-length');
  if (raw === null) return undefined;
  if (!/^\d+$/u.test(raw)) throw vehicleError('invalid_response', 'Dora catalog returned an invalid response.', false);
  const parsed = Number(raw);
  if (!Number.isSafeInteger(parsed)) throw vehicleError('invalid_response', 'Dora catalog returned an invalid response.', false);
  return parsed;
}

async function readBoundedText(response: Response, maxResponseBytes: number): Promise<string> {
  let declared: number | undefined;
  try {
    declared = declaredContentLength(response);
  } catch (error) {
    cancelResponseBody(response);
    throw error;
  }
  if (declared !== undefined && declared > maxResponseBytes) {
    cancelResponseBody(response);
    throw vehicleError('invalid_response', 'Dora catalog returned an invalid response.', false, { status: response.status });
  }
  if (!response.body) return '';
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = '';
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > maxResponseBytes) {
        try {
          void reader.cancel().catch(() => undefined);
        } catch {
          // Preserve the response-size error when cancellation itself fails.
        }
        throw vehicleError('invalid_response', 'Dora catalog returned an invalid response.', false, { status: response.status });
      }
      text += decoder.decode(chunk.value, { stream: true });
    }
    return text + decoder.decode();
  } finally {
    reader.releaseLock();
  }
}

async function readJsonStrict(response: Response, maxResponseBytes: number): Promise<unknown> {
  assertJsonContentType(response);
  try {
    return JSON.parse(await readBoundedText(response, maxResponseBytes)) as unknown;
  } catch (error) {
    if (error instanceof VehiclePickerError || isAbortError(error)) throw error;
    const status = safeStatus(response.status);
    throw vehicleError(
      'invalid_response',
      'Dora catalog returned an invalid response.',
      false,
      status === undefined ? {} : { status },
    );
  }
}

async function readErrorDetails(
  response: Response,
  maxResponseBytes: number,
  requestSensitiveValues: readonly unknown[],
): Promise<SafeErrorDetails> {
  const details: SafeErrorDetails = { ...(safeStatus(response.status) === undefined ? {} : { status: response.status }) };
  try {
    const body = JSON.parse(await readBoundedText(response, maxResponseBytes)) as unknown;
    const correlationId = extractCorrelationFromUnknown(body, requestSensitiveValues);
    return { ...details, ...(correlationId === undefined ? {} : { correlationId }) };
  } catch {
    return details;
  }
}

function mapHttpError(status: number, details: SafeErrorDetails, operation: 'search' | 'resolve'): VehiclePickerError {
  if (operation === 'resolve' && status === 404) {
    return vehicleError('selection_stale', 'Selected vehicle is no longer available.', false, details);
  }
  if (status === 429 || status >= 500) {
    return vehicleError('search_unavailable', 'Dora catalog is temporarily unavailable.', true, details);
  }
  return vehicleError('invalid_response', 'Dora catalog returned an invalid response.', false, details);
}

function isAbortError(error: unknown): boolean {
  return (error instanceof DOMException || error instanceof Error) && error.name === 'AbortError';
}

function toPublicError(error: unknown, operation: 'search' | 'resolve'): VehiclePickerError {
  if (error instanceof VehiclePickerError) return error;
  if (isAbortError(error)) return vehicleError('aborted', 'Dora catalog request was cancelled.', false);
  return vehicleError('search_unavailable', 'Dora catalog is temporarily unavailable.', operation === 'search' || operation === 'resolve');
}

function assertNotAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw vehicleError('aborted', 'Dora catalog request was cancelled.', false);
}

function validateSearchEnvelope(body: unknown, expectedQuery: string, limit: number): { rows: readonly unknown[]; correlationId?: string } {
  const correlationId = extractCorrelationFromUnknown(body, [expectedQuery]);
  const parsed = parseDoraSearchEnvelope(body);
  const envelope = 'ok' in parsed ? parsed.data : parsed;
  if (envelope.query !== expectedQuery || envelope.count !== envelope.rows.length || envelope.count > limit) {
    throw vehicleError('invalid_response', 'Dora catalog returned an invalid response.', false, { ...(correlationId === undefined ? {} : { correlationId }) });
  }
  return { rows: envelope.rows, ...(correlationId === undefined ? {} : { correlationId }) };
}

function normalizeSearchResult(body: unknown, query: string, limit: number): VehicleSearchResult {
  const { rows } = validateSearchEnvelope(body, query, limit);
  const items = rows.map((candidate) => normalizeDoraVehicleRow(candidate));
  const ids = new Set<string>();
  for (const item of items) {
    if (ids.has(item.id)) {
      throw vehicleError('invalid_response', 'Dora catalog returned an invalid response.', false);
    }
    ids.add(item.id);
  }
  return Object.freeze({
    query,
    items: Object.freeze(items),
    limit,
    bounded: items.length === limit,
  });
}

function normalizeResolvedVehicle(body: unknown, identity: VehicleIdentity): CanonicalVehicle {
  const vehicle = normalizeDoraVehicleRow(parseDoraResolveEnvelope(body));
  if (
    vehicle.id !== identity.id
    || vehicle.year !== identity.year
    || vehicle.make !== identity.make
    || vehicle.model !== identity.model
  ) {
    throw vehicleError('selection_mismatch', 'Dora catalog returned a different vehicle.', false);
  }
  return vehicle;
}

export function createDoraVehicleCatalogAdapter(options: DoraVehicleCatalogAdapterOptions = {}): VehicleCatalogAdapter {
  const basePath = normalizeBasePath(options.basePath);
  const fetcher = validateFetch(options.fetch);
  const timeoutMs = validateBoundedInteger(options.timeoutMs, DEFAULT_TIMEOUT_MS, MAX_TIMEOUT_MS, 'timeout');
  const maxResponseBytes = validateBoundedInteger(
    options.maxResponseBytes,
    DEFAULT_MAX_RESPONSE_BYTES,
    MAX_RESPONSE_BYTES,
    'response-size limit',
  );
  const instrumentation = readInstrumentationOption(options);
  const controllers = new Set<AbortController>();

  async function request(
    url: string,
    operation: 'search' | 'resolve',
    callerSignal: AbortSignal | undefined,
    requestSensitiveValues: readonly unknown[],
  ): Promise<TransportResponse> {
    assertNotAborted(callerSignal);
    const controller = new AbortController();
    controllers.add(controller);
    const abortFromCaller = () => controller.abort();
    callerSignal?.addEventListener('abort', abortFromCaller, { once: true });
    let timedOut = false;
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    try {
      const transport = (async (): Promise<TransportResponse> => {
        const response = await fetcher(url, {
          method: 'GET',
          mode: 'same-origin',
          redirect: 'error',
          credentials: 'omit',
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        });
        const responseStatusClass = statusClassOf(response.status);
        if (!response.ok) {
          const details = await readErrorDetails(response, maxResponseBytes, requestSensitiveValues);
          throw new TransportTelemetryError(
            mapHttpError(response.status, details, operation),
            'http',
            responseStatusClass,
          );
        }
        const body = await readJsonStrict(response, maxResponseBytes);
        const correlationId = extractCorrelationFromUnknown(body, requestSensitiveValues);
        return {
          body,
          statusClass: responseStatusClass,
          ...(correlationId === undefined ? {} : { correlationId }),
        };
      })();
      const timeout = new Promise<TransportResponse>((_resolve, reject) => {
        timeoutId = setTimeout(() => {
          timedOut = true;
          controller.abort();
          reject(new TransportTelemetryError(
            vehicleError('search_unavailable', 'Dora catalog request timed out.', true),
            'timeout',
            'unknown',
          ));
        }, timeoutMs);
      });
      return await Promise.race([transport, timeout]);
    } catch (error) {
      if (error instanceof TransportTelemetryError) throw error;
      if (timedOut) {
        throw new TransportTelemetryError(
          vehicleError('search_unavailable', 'Dora catalog request timed out.', true),
          'timeout',
          'unknown',
        );
      }
      if (controller.signal.aborted) {
        throw new TransportTelemetryError(
          vehicleError('aborted', 'Dora catalog request was cancelled.', false),
          'unknown',
          'unknown',
        );
      }
      const publicError = toPublicError(error, operation);
      throw new TransportTelemetryError(
        publicError,
        publicError.code === 'invalid_response' ? 'invalid_response' : 'network',
        statusClassOf(publicError.status),
      );
    } finally {
      if (timeoutId !== undefined) clearTimeout(timeoutId);
      callerSignal?.removeEventListener('abort', abortFromCaller);
      controllers.delete(controller);
    }
  }

  function failureClassForPublicError(error: VehiclePickerError): VehiclePickerFailureClass {
    switch (error.code) {
      case 'invalid_configuration': return 'invalid_configuration';
      case 'invalid_query': return 'invalid_query';
      case 'invalid_response': return 'invalid_response';
      case 'selection_stale': return 'selection_stale';
      case 'selection_mismatch': return 'selection_mismatch';
      default: return 'unknown';
    }
  }

  function finishTransportError(
    handle: VehiclePickerOperationHandle,
    error: unknown,
    response?: TransportResponse,
  ): VehiclePickerError {
    const telemetryError = error instanceof TransportTelemetryError ? error : undefined;
    const publicError = telemetryError?.publicError
      ?? (error instanceof VehiclePickerError
        ? error
        : vehicleError('invalid_response', 'Dora catalog returned an invalid response.', false));
    if (publicError.code === 'aborted') {
      handle.end({ outcome: 'aborted_by_host', statusClass: telemetryError?.statusClass ?? response?.statusClass ?? 'unknown' });
      return publicError;
    }
    const failureClass = telemetryError?.failureClass ?? failureClassForPublicError(publicError);
    const correlationId = publicError.correlationId ?? response?.correlationId;
    handle.end({
      outcome: 'error',
      errorCode: publicError.code,
      failureClass,
      statusClass: telemetryError?.statusClass ?? response?.statusClass ?? statusClassOf(publicError.status),
      retryable: publicError.retryable,
      ...(correlationId === undefined ? {} : { correlationId }),
    });
    return publicError;
  }

  const adapter: VehicleCatalogAdapter = Object.freeze({
    id: 'dora_catalog',
    async search(query: string, options: { readonly limit: number; readonly signal?: AbortSignal }) {
      const normalizedQuery = validateQuery(query);
      const limit = validateLimit(options.limit);
      const handle = instrumentation.startOperation({ operation: 'transport', transport: 'search' });
      let response: TransportResponse | undefined;
      try {
        response = await request(
          searchUrl(basePath, normalizedQuery, limit),
          'search',
          options.signal,
          [query, normalizedQuery],
        );
        const result = normalizeSearchResult(response.body, normalizedQuery, limit);
        handle.end({
          outcome: 'success',
          statusClass: response.statusClass,
          ...(response.correlationId === undefined ? {} : { correlationId: response.correlationId }),
        });
        return result;
      } catch (error) {
        throw finishTransportError(handle, error, response);
      }
    },
    async resolve(identity: VehicleIdentity, options: { readonly signal?: AbortSignal }) {
      const normalizedIdentity = validateIdentity(identity);
      const handle = instrumentation.startOperation({ operation: 'transport', transport: 'resolve' });
      let response: TransportResponse | undefined;
      try {
        response = await request(
          resolveUrl(basePath, normalizedIdentity),
          'resolve',
          options.signal,
          [
            identity.id, identity.make, identity.model,
            normalizedIdentity.id, normalizedIdentity.make, normalizedIdentity.model,
          ],
        );
        const result = normalizeResolvedVehicle(response.body, normalizedIdentity);
        handle.end({
          outcome: 'success',
          statusClass: response.statusClass,
          ...(response.correlationId === undefined ? {} : { correlationId: response.correlationId }),
        });
        return result;
      } catch (error) {
        throw finishTransportError(handle, error, response);
      }
    },
    abort() {
      for (const controller of [...controllers]) controller.abort();
    },
  });
  return adapter;
}
