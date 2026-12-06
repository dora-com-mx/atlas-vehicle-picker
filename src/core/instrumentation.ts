import { ERROR_CODES, type VehiclePickerErrorCode } from './errors.js';
import { INSTRUMENTATION_SCHEMA_VERSION } from './metadata.js';

export type VehiclePickerLifecycle = 'connected' | 'disconnected' | 'disabled' | 'enabled';
export type VehiclePickerSelectionAction = 'selected' | 'cleared';
export type VehiclePickerSelectionOrigin = 'user' | 'hydration' | 'edit' | 'reset' | 'host';
export type VehiclePickerOperation = 'search' | 'hydrate' | 'transport';
export type VehiclePickerOperationTrigger = 'api' | 'input' | 'retry' | 'value' | 'reconnect' | 'adapter';
export type VehiclePickerTransportOperation = 'search' | 'resolve';
export type VehiclePickerOperationOutcome = 'success' | 'error' | 'superseded' | 'aborted_by_host' | 'disconnected' | 'disabled';
export type VehiclePickerStatusClass = 'informational' | 'success' | 'redirection' | 'client_error' | 'server_error' | 'unknown';
export type VehiclePickerFailureClass =
  | 'network'
  | 'timeout'
  | 'http'
  | 'invalid_response'
  | 'invalid_configuration'
  | 'invalid_query'
  | 'selection_stale'
  | 'selection_mismatch'
  | 'unknown';
export type VehiclePickerQueryLengthBucket = '0' | '1' | '2-3' | '4-7' | '8-15' | '16-31' | '32-63' | '64-120' | '121+';
export type VehiclePickerResultCountBucket = '0' | '1' | '2-5' | '6-10' | '11-20' | '21+';

export interface VehiclePickerLifecycleEvent {
  readonly schemaVersion: typeof INSTRUMENTATION_SCHEMA_VERSION;
  readonly type: 'lifecycle';
  readonly lifecycle: VehiclePickerLifecycle;
}

export interface VehiclePickerSelectionEvent {
  readonly schemaVersion: typeof INSTRUMENTATION_SCHEMA_VERSION;
  readonly type: 'selection';
  readonly action: VehiclePickerSelectionAction;
  readonly origin: VehiclePickerSelectionOrigin;
}

export interface VehiclePickerOperationEvent {
  readonly schemaVersion: typeof INSTRUMENTATION_SCHEMA_VERSION;
  readonly type: 'operation';
  readonly operationId: string;
  readonly operation: VehiclePickerOperation;
  readonly trigger?: VehiclePickerOperationTrigger;
  readonly transport?: VehiclePickerTransportOperation;
  readonly outcome: VehiclePickerOperationOutcome;
  readonly totalDurationMs: number;
  readonly debounceDurationMs?: number;
  readonly transportDurationMs?: number;
  readonly queryLengthBucket?: VehiclePickerQueryLengthBucket;
  readonly resultCountBucket?: VehiclePickerResultCountBucket;
  readonly bounded?: boolean;
  readonly errorCode?: VehiclePickerErrorCode;
  readonly failureClass?: VehiclePickerFailureClass;
  readonly statusClass?: VehiclePickerStatusClass;
  readonly retryable?: boolean;
  readonly correlationId?: string;
}

export type VehiclePickerInstrumentationEvent =
  | VehiclePickerLifecycleEvent
  | VehiclePickerSelectionEvent
  | VehiclePickerOperationEvent;

export type VehiclePickerInstrumentationRecordInput =
  | { readonly type: 'lifecycle'; readonly lifecycle: VehiclePickerLifecycle }
  | { readonly type: 'selection'; readonly action: VehiclePickerSelectionAction; readonly origin: VehiclePickerSelectionOrigin };

export type VehiclePickerOperationStart =
  | { readonly operation: 'search'; readonly trigger: VehiclePickerOperationTrigger; readonly queryLengthBucket?: VehiclePickerQueryLengthBucket }
  | { readonly operation: 'hydrate'; readonly trigger: VehiclePickerOperationTrigger }
  | { readonly operation: 'transport'; readonly transport: VehiclePickerTransportOperation };

export interface VehiclePickerOperationResult {
  readonly outcome: VehiclePickerOperationOutcome;
  readonly debounceDurationMs?: number;
  readonly transportDurationMs?: number;
  readonly resultCountBucket?: VehiclePickerResultCountBucket;
  readonly bounded?: boolean;
  readonly errorCode?: VehiclePickerErrorCode;
  readonly failureClass?: VehiclePickerFailureClass;
  readonly statusClass?: VehiclePickerStatusClass;
  readonly retryable?: boolean;
  readonly correlationId?: string;
}

export interface VehiclePickerOperationHandle {
  end(result: VehiclePickerOperationResult): void;
}

export interface VehiclePickerInstrumentation {
  startOperation(start: VehiclePickerOperationStart): VehiclePickerOperationHandle;
  record(event: VehiclePickerInstrumentationRecordInput): void;
}

export type VehiclePickerInstrumentationSink = (event: VehiclePickerInstrumentationEvent) => void;

export interface VehiclePickerInstrumentationOptions {
  readonly clock?: () => number;
  readonly operationId?: () => string;
}

const LIFECYCLES = new Set<VehiclePickerLifecycle>(['connected', 'disconnected', 'disabled', 'enabled']);
const ACTIONS = new Set<VehiclePickerSelectionAction>(['selected', 'cleared']);
const ORIGINS = new Set<VehiclePickerSelectionOrigin>(['user', 'hydration', 'edit', 'reset', 'host']);
const TRIGGERS = new Set<VehiclePickerOperationTrigger>(['api', 'input', 'retry', 'value', 'reconnect', 'adapter']);
const TRANSPORTS = new Set<VehiclePickerTransportOperation>(['search', 'resolve']);
const OUTCOMES = new Set<VehiclePickerOperationOutcome>(['success', 'error', 'superseded', 'aborted_by_host', 'disconnected', 'disabled']);
const STATUS_CLASSES = new Set<VehiclePickerStatusClass>(['informational', 'success', 'redirection', 'client_error', 'server_error', 'unknown']);
const FAILURE_CLASSES = new Set<VehiclePickerFailureClass>([
  'network', 'timeout', 'http', 'invalid_response', 'invalid_configuration', 'invalid_query',
  'selection_stale', 'selection_mismatch', 'unknown',
]);
const QUERY_LENGTH_BUCKETS = new Set<VehiclePickerQueryLengthBucket>([
  '0', '1', '2-3', '4-7', '8-15', '16-31', '32-63', '64-120', '121+',
]);
const RESULT_COUNT_BUCKETS = new Set<VehiclePickerResultCountBucket>(['0', '1', '2-5', '6-10', '11-20', '21+']);
const ERROR_CODE_SET = new Set<VehiclePickerErrorCode>(ERROR_CODES);
const SAFE_CORRELATION_ID = /^[A-Za-z0-9._:-]{1,80}$/u;
const SAFE_OPERATION_ID = /^vp_[0-9a-f]{32}$/u;
const MAX_DURATION_MS = 3_600_000;

const deepFreeze = <T>(value: T): T => {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const nested of Object.values(value)) deepFreeze(nested as unknown);
  }
  return value;
};

const safeClock = (value: unknown): number | undefined => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return undefined;
  return value;
};

const safeDuration = (value: unknown): number | undefined => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return undefined;
  return Math.round(Math.min(value, MAX_DURATION_MS) * 1000) / 1000;
};

const safeCorrelationId = (value: unknown): string | undefined => {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return SAFE_CORRELATION_ID.test(trimmed) ? trimmed : undefined;
};

const safeOperationId = (value: unknown): string | undefined => {
  if (typeof value !== 'string') return undefined;
  return SAFE_OPERATION_ID.test(value) ? value : undefined;
};

const isObjectLike = (value: unknown): value is object =>
  value !== null && (typeof value === 'object' || typeof value === 'function');

const allowlistedRecordInput = (value: unknown): VehiclePickerInstrumentationRecordInput | undefined => {
  if (!isObjectLike(value)) return undefined;
  try {
    const type = Reflect.get(value, 'type') as unknown;
    if (type === 'lifecycle') {
      const lifecycle = Reflect.get(value, 'lifecycle') as unknown;
      return LIFECYCLES.has(lifecycle as VehiclePickerLifecycle)
        ? deepFreeze({ type, lifecycle: lifecycle as VehiclePickerLifecycle })
        : undefined;
    }
    if (type === 'selection') {
      const action = Reflect.get(value, 'action') as unknown;
      const origin = Reflect.get(value, 'origin') as unknown;
      return ACTIONS.has(action as VehiclePickerSelectionAction) && ORIGINS.has(origin as VehiclePickerSelectionOrigin)
        ? deepFreeze({ type, action: action as VehiclePickerSelectionAction, origin: origin as VehiclePickerSelectionOrigin })
        : undefined;
    }
  } catch {
    // Hostile payload access is ignored.
  }
  return undefined;
};

const allowlistedOperationStart = (value: unknown): VehiclePickerOperationStart | undefined => {
  if (!isObjectLike(value)) return undefined;
  try {
    const operation = Reflect.get(value, 'operation') as unknown;
    if (operation === 'search') {
      const trigger = Reflect.get(value, 'trigger') as unknown;
      if (!TRIGGERS.has(trigger as VehiclePickerOperationTrigger)) return undefined;
      const queryLengthBucket = Reflect.get(value, 'queryLengthBucket') as unknown;
      return deepFreeze({
        operation,
        trigger: trigger as VehiclePickerOperationTrigger,
        ...(QUERY_LENGTH_BUCKETS.has(queryLengthBucket as VehiclePickerQueryLengthBucket)
          ? { queryLengthBucket: queryLengthBucket as VehiclePickerQueryLengthBucket }
          : {}),
      });
    }
    if (operation === 'hydrate') {
      const trigger = Reflect.get(value, 'trigger') as unknown;
      return TRIGGERS.has(trigger as VehiclePickerOperationTrigger)
        ? deepFreeze({ operation, trigger: trigger as VehiclePickerOperationTrigger })
        : undefined;
    }
    if (operation === 'transport') {
      const transport = Reflect.get(value, 'transport') as unknown;
      return TRANSPORTS.has(transport as VehiclePickerTransportOperation)
        ? deepFreeze({ operation, transport: transport as VehiclePickerTransportOperation })
        : undefined;
    }
  } catch {
    // Hostile payload access is ignored.
  }
  return undefined;
};

const allowlistedOperationResult = (value: unknown): VehiclePickerOperationResult | undefined => {
  if (!isObjectLike(value)) return undefined;
  try {
    const outcome = Reflect.get(value, 'outcome') as unknown;
    if (!OUTCOMES.has(outcome as VehiclePickerOperationOutcome)) return undefined;
    const debounceDurationMs = safeDuration(Reflect.get(value, 'debounceDurationMs'));
    const transportDurationMs = safeDuration(Reflect.get(value, 'transportDurationMs'));
    const resultCountBucket = Reflect.get(value, 'resultCountBucket') as unknown;
    const bounded = Reflect.get(value, 'bounded') as unknown;
    const errorCode = Reflect.get(value, 'errorCode') as unknown;
    const failureClass = Reflect.get(value, 'failureClass') as unknown;
    const statusClass = Reflect.get(value, 'statusClass') as unknown;
    const retryable = Reflect.get(value, 'retryable') as unknown;
    const correlationId = safeCorrelationId(Reflect.get(value, 'correlationId'));
    return deepFreeze({
      outcome: outcome as VehiclePickerOperationOutcome,
      ...(debounceDurationMs === undefined ? {} : { debounceDurationMs }),
      ...(transportDurationMs === undefined ? {} : { transportDurationMs }),
      ...(RESULT_COUNT_BUCKETS.has(resultCountBucket as VehiclePickerResultCountBucket)
        ? { resultCountBucket: resultCountBucket as VehiclePickerResultCountBucket }
        : {}),
      ...(typeof bounded === 'boolean' ? { bounded } : {}),
      ...(ERROR_CODE_SET.has(errorCode as VehiclePickerErrorCode) ? { errorCode: errorCode as VehiclePickerErrorCode } : {}),
      ...(FAILURE_CLASSES.has(failureClass as VehiclePickerFailureClass)
        ? { failureClass: failureClass as VehiclePickerFailureClass }
        : {}),
      ...(STATUS_CLASSES.has(statusClass as VehiclePickerStatusClass)
        ? { statusClass: statusClass as VehiclePickerStatusClass }
        : {}),
      ...(typeof retryable === 'boolean' ? { retryable } : {}),
      ...(correlationId === undefined ? {} : { correlationId }),
    });
  } catch {
    return undefined;
  }
};

export const queryLengthBucket = (value: number): VehiclePickerQueryLengthBucket => {
  const length = Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
  if (length === 0) return '0';
  if (length === 1) return '1';
  if (length <= 3) return '2-3';
  if (length <= 7) return '4-7';
  if (length <= 15) return '8-15';
  if (length <= 31) return '16-31';
  if (length <= 63) return '32-63';
  if (length <= 120) return '64-120';
  return '121+';
};

export const resultCountBucket = (value: number): VehiclePickerResultCountBucket => {
  const count = Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
  if (count === 0) return '0';
  if (count === 1) return '1';
  if (count <= 5) return '2-5';
  if (count <= 10) return '6-10';
  if (count <= 20) return '11-20';
  return '21+';
};

let fallbackOperationId = 0;
const defaultClock = (): number => {
  try {
    const value = globalThis.performance?.now();
    const safeValue = safeClock(value);
    if (safeValue !== undefined) return safeValue;
  } catch {
    // Use a bounded non-sensitive fallback below.
  }
  try {
    return safeClock(Date.now()) ?? 0;
  } catch {
    return 0;
  }
};

const defaultOperationId = (): string => {
  try {
    const id = globalThis.crypto?.randomUUID();
    if (typeof id === 'string') {
      const opaqueId = `vp_${id.replaceAll('-', '').toLowerCase()}`;
      if (SAFE_OPERATION_ID.test(opaqueId)) return opaqueId;
    }
  } catch {
    // Use a process-local opaque fallback below.
  }
  fallbackOperationId = (fallbackOperationId + 1) % Number.MAX_SAFE_INTEGER;
  return `vp_${fallbackOperationId.toString(16).padStart(32, '0')}`;
};

const optionFunction = <T extends (...args: never[]) => unknown>(
  options: unknown,
  key: 'clock' | 'operationId',
  fallback: T,
): T => {
  try {
    if (!options || (typeof options !== 'object' && typeof options !== 'function')) return fallback;
    const value = Reflect.get(options, key) as unknown;
    return typeof value === 'function' ? value as T : fallback;
  } catch {
    return fallback;
  }
};

const readClock = (clock: () => number): number => {
  try {
    return safeClock(Reflect.apply(clock, undefined, [])) ?? defaultClock();
  } catch {
    return defaultClock();
  }
};

const readOperationId = (operationId: () => string): string => {
  try {
    return safeOperationId(Reflect.apply(operationId, undefined, [])) ?? defaultOperationId();
  } catch {
    return defaultOperationId();
  }
};

const NOOP_HANDLE: VehiclePickerOperationHandle = Object.freeze({ end() {} });
export const NOOP_VEHICLE_PICKER_INSTRUMENTATION: VehiclePickerInstrumentation = Object.freeze({
  startOperation: () => NOOP_HANDLE,
  record() {},
});

export function createVehiclePickerInstrumentation(
  sink: VehiclePickerInstrumentationSink,
  options: VehiclePickerInstrumentationOptions = {},
): VehiclePickerInstrumentation {
  const clock = optionFunction(options, 'clock', defaultClock) as () => number;
  const operationId = optionFunction(options, 'operationId', defaultOperationId) as () => string;
  const emit = (event: VehiclePickerInstrumentationEvent): void => {
    try { sink(event); } catch { /* Instrumentation is always fail-open. */ }
  };

  return Object.freeze({
    record(input: VehiclePickerInstrumentationRecordInput): void {
      const safeInput = allowlistedRecordInput(input);
      if (!safeInput) return;
      emit(deepFreeze({ schemaVersion: INSTRUMENTATION_SCHEMA_VERSION, ...safeInput }));
    },
    startOperation(input: VehiclePickerOperationStart): VehiclePickerOperationHandle {
      try {
        const safeInput = allowlistedOperationStart(input);
        if (!safeInput) return NOOP_HANDLE;
        const startTime = readClock(clock);
        const id = readOperationId(operationId);
        const operation = safeInput.operation;
        const trigger = operation !== 'transport' ? safeInput.trigger : undefined;
        const transport = operation === 'transport' ? safeInput.transport : undefined;
        const queryBucket = operation === 'search'
          && safeInput.queryLengthBucket !== undefined
          ? safeInput.queryLengthBucket
          : undefined;
        let ended = false;
        return Object.freeze({
          end(result: VehiclePickerOperationResult): void {
            if (ended) return;
            ended = true;
            try {
              const safeResult = allowlistedOperationResult(result);
              if (!safeResult) return;
              const endTime = readClock(clock);
              const totalDurationMs = safeDuration(Math.max(0, endTime - startTime)) ?? 0;
              emit(deepFreeze({
                schemaVersion: INSTRUMENTATION_SCHEMA_VERSION,
                type: 'operation',
                operationId: id,
                operation,
                ...(trigger === undefined ? {} : { trigger }),
                ...(transport === undefined ? {} : { transport }),
                totalDurationMs,
                ...(queryBucket === undefined ? {} : { queryLengthBucket: queryBucket }),
                ...safeResult,
              }));
            } catch {
              // Instrumentation is always fail-open.
            }
          },
        });
      } catch {
        return NOOP_HANDLE;
      }
    },
  });
}

export function safeVehiclePickerInstrumentation(value: unknown): VehiclePickerInstrumentation {
  if (!value || typeof value !== 'object') return NOOP_VEHICLE_PICKER_INSTRUMENTATION;
  const candidate = value as Partial<VehiclePickerInstrumentation>;
  let startOperationMethod: VehiclePickerInstrumentation['startOperation'];
  let recordMethod: VehiclePickerInstrumentation['record'];
  try {
    const startOperation = Reflect.get(candidate, 'startOperation') as unknown;
    const record = Reflect.get(candidate, 'record') as unknown;
    if (typeof startOperation !== 'function' || typeof record !== 'function') {
      return NOOP_VEHICLE_PICKER_INSTRUMENTATION;
    }
    startOperationMethod = startOperation as VehiclePickerInstrumentation['startOperation'];
    recordMethod = record as VehiclePickerInstrumentation['record'];
  } catch {
    return NOOP_VEHICLE_PICKER_INSTRUMENTATION;
  }
  return Object.freeze({
    record(event: VehiclePickerInstrumentationRecordInput): void {
      const safeEvent = allowlistedRecordInput(event);
      if (!safeEvent) return;
      try { Reflect.apply(recordMethod, candidate, [safeEvent]); } catch { /* Instrumentation is always fail-open. */ }
    },
    startOperation(start: VehiclePickerOperationStart): VehiclePickerOperationHandle {
      const safeStart = allowlistedOperationStart(start);
      if (!safeStart) return NOOP_HANDLE;
      try {
        const handle = Reflect.apply(startOperationMethod, candidate, [safeStart]) as unknown;
        if (!handle || (typeof handle !== 'object' && typeof handle !== 'function')) return NOOP_HANDLE;
        const endMethod = Reflect.get(handle, 'end') as unknown;
        if (typeof endMethod !== 'function') return NOOP_HANDLE;
        let ended = false;
        return Object.freeze({
          end(result: VehiclePickerOperationResult): void {
            if (ended) return;
            ended = true;
            const safeResult = allowlistedOperationResult(result);
            if (!safeResult) return;
            try { Reflect.apply(endMethod, handle, [safeResult]); } catch { /* Instrumentation is always fail-open. */ }
          },
        });
      } catch {
        return NOOP_HANDLE;
      }
    },
  });
}

export function statusClassOf(status: number | undefined): VehiclePickerStatusClass {
  if (status === undefined || !Number.isInteger(status)) return 'unknown';
  if (status >= 100 && status <= 199) return 'informational';
  if (status >= 200 && status <= 299) return 'success';
  if (status >= 300 && status <= 399) return 'redirection';
  if (status >= 400 && status <= 499) return 'client_error';
  if (status >= 500 && status <= 599) return 'server_error';
  return 'unknown';
}
