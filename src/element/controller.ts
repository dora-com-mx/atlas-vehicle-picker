import {
  VehiclePickerError,
  createVehiclePickerStateMachine,
  isVehiclePickerError,
  parseAdapterCanonicalVehicle,
  parseAdapterSearchResult,
  queryLengthBucket,
  resultCountBucket,
} from '../core/index.js';
import type {
  CanonicalVehicle,
  VehicleCatalogAdapter,
  VehicleIdentity,
  VehiclePickerController,
  VehiclePickerErrorDetails,
  VehiclePickerFailureClass,
  VehiclePickerOperationHandle,
  VehiclePickerOperationResult,
  VehiclePickerOperationStart,
  VehiclePickerOperationTrigger,
  VehiclePickerRequestToken,
  VehiclePickerState,
} from '../core/index.js';
import { VEHICLE_PICKER_EVENT_VERSION, makePickerEvent, vehicleIdentityOf } from './events.js';
import { MIN_SEARCH_QUERY_LENGTH, safeErrorMessage } from './messages.js';
import type { DoraVehiclePickerElement } from './dora-vehicle-picker.js';

const sameIdentity = (left: VehicleIdentity, right: VehicleIdentity): boolean => (
  left.id === right.id
  && left.year === right.year
  && left.make === right.make
  && left.model === right.model
);

const isAbortError = (error: unknown): boolean => (
  (error instanceof DOMException && error.name === 'AbortError')
  || (error instanceof Error && error.name === 'AbortError')
);

const monotonicNow = (): number => {
  try {
    const performanceValue = Reflect.get(globalThis, 'performance') as unknown;
    if (performanceValue !== null && (typeof performanceValue === 'object' || typeof performanceValue === 'function')) {
      const now = Reflect.get(performanceValue, 'now') as unknown;
      if (typeof now === 'function') {
        const value = Reflect.apply(now, performanceValue, []) as unknown;
        if (typeof value === 'number' && Number.isFinite(value) && value >= 0) return value;
      }
    }
  } catch {
    // Try the independently guarded wall-clock fallback below.
  }
  try {
    const dateValue = Reflect.get(globalThis, 'Date') as unknown;
    if (dateValue !== null && (typeof dateValue === 'object' || typeof dateValue === 'function')) {
      const now = Reflect.get(dateValue, 'now') as unknown;
      if (typeof now === 'function') {
        const value = Reflect.apply(now, dateValue, []) as unknown;
        if (typeof value === 'number' && Number.isFinite(value) && value >= 0) return value;
      }
    }
  } catch {
    // Timing must never affect product behavior.
  }
  return 0;
};

const failureClassFor = (code: VehiclePickerErrorDetails['code']): VehiclePickerFailureClass => {
  switch (code) {
    case 'invalid_configuration': return 'invalid_configuration';
    case 'invalid_query': return 'invalid_query';
    case 'invalid_response': return 'invalid_response';
    case 'selection_stale': return 'selection_stale';
    case 'selection_mismatch': return 'selection_mismatch';
    default: return 'unknown';
  }
};

const safeDetailsFromError = (error: unknown): VehiclePickerErrorDetails => {
  if (isVehiclePickerError(error)) return error.toJSON();
  if (isAbortError(error)) {
    return new VehiclePickerError('Operation was aborted.', { code: 'aborted', retryable: false }).toJSON();
  }
  return new VehiclePickerError('Vehicle catalog operation failed.', {
    code: 'search_unavailable',
    retryable: true,
  }).toJSON();
};

export class DoraVehiclePickerController {
  private readonly state: VehiclePickerController = createVehiclePickerStateMachine();
  private operationId = 0;
  private operationAbortController: AbortController | undefined;
  private activeInstrumentationOperation: { readonly id: number; readonly handle: VehiclePickerOperationHandle } | undefined;
  private debounceTimer: ReturnType<typeof setTimeout> | undefined;
  private debounceStartedAt: number | undefined;
  private lastRetryableSearch: { readonly query: string } | undefined;
  private connected = false;
  private _adapter: VehicleCatalogAdapter | undefined;
  private requestedValue: VehicleIdentity | null = null;
  private _value: VehicleIdentity | null = null;
  private _selection: CanonicalVehicle | null = null;

  constructor(
    private readonly host: DoraVehiclePickerElement,
    private readonly syncFormState: () => void,
  ) {}

  get adapter(): VehicleCatalogAdapter | undefined { return this._adapter; }
  get value(): VehicleIdentity | null { return this._value; }
  get selection(): CanonicalVehicle | null { return this._selection; }

  adoptValue(value: VehicleIdentity): boolean {
    if (this._value === null || this._selection === null || !sameIdentity(value, this._value)) return false;
    this.requestedValue = Object.freeze({ id: value.id, year: value.year, make: value.make, model: value.model });
    return true;
  }

  detachInstrumentation(): void {
    const active = this.activeInstrumentationOperation;
    this.activeInstrumentationOperation = undefined;
    try {
      active?.handle.end({ outcome: 'superseded' });
    } catch {
      // Instrumentation replacement must never affect product work.
    }
  }

  setAdapter(next: VehicleCatalogAdapter | undefined): void {
    const previous = this._adapter;
    if (previous === next) return;
    this.cancelDebounce();
    this.abortActiveOperation('superseded');
    this._adapter = next;
    this.clearUnsafeState(false);
    this.notifyHost();
    if (next && this.canOperate() && this.requestedValue) void this.hydrate(this.requestedValue, 'adapter');
  }

  setDisabled(disabled: boolean, old: boolean): void {
    if (!old && disabled) {
      this.cancelDebounce();
      this.abortActiveOperation('disabled');
      this.clearUnsafeState(false);
      this.notifyHost();
      this.host.instrumentation.record({ type: 'lifecycle', lifecycle: 'disabled' });
      return;
    }
    if (old && !disabled) {
      this.host.instrumentation.record({ type: 'lifecycle', lifecycle: 'enabled' });
      if (this._adapter && this.requestedValue && this.connected) {
        void this.hydrate(this.requestedValue, 'reconnect');
      }
    }
  }

  connectedCallback(): void {
    this.connected = true;
    this.host.instrumentation.record({ type: 'lifecycle', lifecycle: 'connected' });
    if (this._adapter && !this.host.disabled && this.requestedValue && !this._selection) {
      void this.hydrate(this.requestedValue, 'reconnect');
    }
  }

  disconnectedCallback(): void {
    this.connected = false;
    this.cancelDebounce();
    this.abortActiveOperation('disconnected');
    this.host.instrumentation.record({ type: 'lifecycle', lifecycle: 'disconnected' });
    this.notifyHost();
  }

  snapshot(): VehiclePickerState { return this.state.snapshot(); }

  inputValue(): string {
    return this._selection?.label ?? this.state.snapshot().query;
  }

  async search(query = ''): Promise<void> {
    this.cancelDebounce();
    await this.executeSearch(query, true, 'api');
  }

  handleInput(query: string): void {
    this.cancelDebounce();
    const hadSelection = this.clearSelectionForEditing();
    this.abortActiveOperation('superseded');
    const normalizedQuery = query.trim();
    this.state.setQuery(normalizedQuery);
    this.emitQueryChange(normalizedQuery);
    this.notifyHost();
    if (hadSelection) this.emitCleared('edit');
    if (!this.canOperate() || normalizedQuery.length < MIN_SEARCH_QUERY_LENGTH) return;
    this.debounceStartedAt = monotonicNow();
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = undefined;
      void this.executeSearch(normalizedQuery, false, 'input');
    }, this.host.debounceMs);
  }

  retry(): void {
    const snapshot = this.state.snapshot();
    if (snapshot.status !== 'error' || !snapshot.error.retryable || !this.lastRetryableSearch) return;
    if (snapshot.query !== this.lastRetryableSearch.query) return;
    void this.executeSearch(this.lastRetryableSearch.query, false, 'retry');
  }

  selectById(id: string): void {
    if (!this.state.selectById(id)) return;
    const snapshot = this.state.snapshot();
    if (snapshot.status !== 'selected') return;
    this._selection = snapshot.selection;
    this._value = vehicleIdentityOf(snapshot.selection);
    this.requestedValue = null;
    this.cancelDebounce();
    this.abortActiveOperation('aborted_by_host');
    this.notifyHost();
    this.host.dispatchEvent(makePickerEvent('vehicle-selected', {
      version: VEHICLE_PICKER_EVENT_VERSION,
      vehicle: snapshot.selection,
      value: this._value,
    }));
    this.host.instrumentation.record({ type: 'selection', action: 'selected', origin: 'user' });
  }

  async hydrate(
    value: VehicleIdentity | null = this.requestedValue ?? this._value,
    trigger: VehiclePickerOperationTrigger = 'api',
  ): Promise<void> {
    if (value === null) {
      this.clear();
      return;
    }
    this.cancelDebounce();
    this.abortActiveOperation('superseded');
    const hadSelection = this._selection !== null;
    const hydrationValue = Object.freeze({ id: value.id, year: value.year, make: value.make, model: value.model });
    this.requestedValue = hydrationValue;
    this.clearUnsafeState(false);
    this.notifyHost();
    if (hadSelection) {
      const generation = this.operationId;
      this.emitCleared('host');
      // A clear listener may synchronously start a different operation.
      if (!this.isActiveOperation(generation)) return;
    }
    if (!this.canOperate()) return;

    const { id, abortController } = this.beginOperation({ operation: 'hydrate', trigger });
    const token = this.state.beginHydration(hydrationValue);
    this.notifyHost();
    const transportStartedAt = monotonicNow();

    try {
      const vehicle = parseAdapterCanonicalVehicle(
        await this._adapter!.resolve(hydrationValue, { signal: abortController.signal }),
      );
      if (!this.isActiveOperation(id) || abortController.signal.aborted || !this.connected || this.host.disabled) return;
      const transportDurationMs = monotonicNow() - transportStartedAt;
      if (!sameIdentity(hydrationValue, vehicle)) {
        this.state.receiveHydration(token, vehicle);
        this.requestedValue = null;
        this._value = null;
        this._selection = null;
        this.publishCurrentErrorIfPresent();
        this.notifyHost();
        this.completeOperation(id, {
          outcome: 'error',
          transportDurationMs,
          errorCode: 'selection_mismatch',
          failureClass: 'selection_mismatch',
          retryable: false,
        });
        return;
      }
      if (!this.state.receiveHydration(token, vehicle)) {
        this.publishCurrentErrorIfPresent();
        this.notifyHost();
        this.completeOperation(id, { outcome: 'error', transportDurationMs, failureClass: 'unknown' });
        return;
      }
      const snapshot = this.state.snapshot();
      if (snapshot.status !== 'selected') {
        this.completeOperation(id, { outcome: 'error', transportDurationMs, failureClass: 'unknown' });
        return;
      }
      this._selection = snapshot.selection;
      this._value = vehicleIdentityOf(snapshot.selection);
      this.notifyHost();
      this.host.dispatchEvent(makePickerEvent('vehicle-selected', {
        version: VEHICLE_PICKER_EVENT_VERSION,
        vehicle: snapshot.selection,
        value: this._value,
      }));
      this.host.instrumentation.record({ type: 'selection', action: 'selected', origin: 'hydration' });
      this.completeOperation(id, { outcome: 'success', transportDurationMs });
    } catch (error: unknown) {
      if (!this.isActiveOperation(id) || abortController.signal.aborted || !this.connected || this.host.disabled) return;
      const details = safeDetailsFromError(error);
      if (details.code === 'selection_stale') this.state.notFound(token);
      else if (details.code !== 'aborted') this.state.fail(token, details.code, details.message, details);
      if (details.code === 'selection_stale' || details.code === 'selection_mismatch') this.requestedValue = null;
      this._value = null;
      this._selection = null;
      this.publishCurrentErrorIfPresent(details.code === 'aborted' ? undefined : details);
      this.notifyHost();
      if (details.code !== 'aborted') {
        this.completeOperation(id, {
          outcome: 'error',
          transportDurationMs: monotonicNow() - transportStartedAt,
          errorCode: details.code,
          failureClass: failureClassFor(details.code),
          retryable: details.retryable,
        });
      } else {
        this.completeOperation(id, { outcome: 'aborted_by_host', transportDurationMs: monotonicNow() - transportStartedAt });
      }
    }
  }

  clear(origin: 'host' | 'reset' = 'host'): void {
    const hadSelection = this._selection !== null || this._value !== null;
    this.cancelDebounce();
    this.abortActiveOperation('aborted_by_host');
    this.requestedValue = null;
    this._value = null;
    this._selection = null;
    this.lastRetryableSearch = undefined;
    this.state.clear();
    this.notifyHost();
    if (hadSelection) this.emitCleared(origin);
  }

  private async executeSearch(
    query: string,
    announceQuery = true,
    trigger: VehiclePickerOperationTrigger = 'api',
  ): Promise<void> {
    const normalizedQuery = query.trim();
    if (!announceQuery && this.state.snapshot().query !== normalizedQuery) return;
    const hadSelection = announceQuery && this.clearSelectionForEditing();
    this.abortActiveOperation('superseded');
    if (announceQuery) {
      this.state.setQuery(normalizedQuery);
      this.emitQueryChange(normalizedQuery);
      this.notifyHost();
      if (hadSelection) this.emitCleared('edit');
    }
    if (!this.canOperate() || normalizedQuery.length < MIN_SEARCH_QUERY_LENGTH) return;

    const debounceDurationMs = trigger === 'input' && this.debounceStartedAt !== undefined
      ? Math.max(0, monotonicNow() - this.debounceStartedAt)
      : undefined;
    this.debounceStartedAt = undefined;
    const { id, abortController } = this.beginOperation({
      operation: 'search',
      trigger,
      queryLengthBucket: queryLengthBucket(normalizedQuery.length),
    });
    let token: VehiclePickerRequestToken;
    try {
      token = this.state.beginSearch(normalizedQuery, { limit: this.host.limit });
      this.notifyHost();
    } catch (error: unknown) {
      const details = safeDetailsFromError(error);
      this.publishSafeError(details);
      this.completeOperation(id, {
        outcome: 'error',
        ...(debounceDurationMs === undefined ? {} : { debounceDurationMs }),
        errorCode: details.code,
        failureClass: failureClassFor(details.code),
        retryable: details.retryable,
      });
      return;
    }

    const transportStartedAt = monotonicNow();
    try {
      const result = parseAdapterSearchResult(
        await this._adapter!.search(normalizedQuery, { limit: this.host.limit, signal: abortController.signal }),
      );
      if (!this.isActiveOperation(id) || abortController.signal.aborted || !this.connected || this.host.disabled) return;
      if (!this.state.receiveSearch(token, result)) this.publishCurrentErrorIfPresent();
      this.notifyHost();
      this.completeOperation(id, {
        outcome: 'success',
        ...(debounceDurationMs === undefined ? {} : { debounceDurationMs }),
        transportDurationMs: monotonicNow() - transportStartedAt,
        resultCountBucket: resultCountBucket(result.items.length),
        bounded: result.bounded,
      });
    } catch (error: unknown) {
      if (!this.isActiveOperation(id) || abortController.signal.aborted || !this.connected || this.host.disabled) return;
      const details = safeDetailsFromError(error);
      if (details.code !== 'aborted') {
        this.state.fail(token, details.code, details.message, details);
        if (details.retryable) this.lastRetryableSearch = { query: normalizedQuery };
        this.publishCurrentErrorIfPresent();
      }
      this.notifyHost();
      if (details.code !== 'aborted') {
        this.completeOperation(id, {
          outcome: 'error',
          ...(debounceDurationMs === undefined ? {} : { debounceDurationMs }),
          transportDurationMs: monotonicNow() - transportStartedAt,
          errorCode: details.code,
          failureClass: failureClassFor(details.code),
          retryable: details.retryable,
        });
      } else {
        this.completeOperation(id, {
          outcome: 'aborted_by_host',
          ...(debounceDurationMs === undefined ? {} : { debounceDurationMs }),
          transportDurationMs: monotonicNow() - transportStartedAt,
        });
      }
    }
  }

  private clearSelectionForEditing(): boolean {
    const hadSelection = this._selection !== null || this._value !== null;
    if (!hadSelection) return false;
    this._selection = null;
    this._value = null;
    this.requestedValue = null;
    return true;
  }

  private clearUnsafeState(clearRequested: boolean): void {
    this._value = null;
    this._selection = null;
    this.lastRetryableSearch = undefined;
    this.state.clear();
    if (!clearRequested) return;
    this.requestedValue = null;
  }

  private canOperate(): boolean {
    return this.connected && !this.host.disabled && this._adapter !== undefined;
  }

  private beginOperation(start: VehiclePickerOperationStart): { readonly id: number; readonly abortController: AbortController } {
    const abortController = new AbortController();
    const id = ++this.operationId;
    this.operationAbortController = abortController;
    this.activeInstrumentationOperation = { id, handle: this.host.instrumentation.startOperation(start) };
    return { id, abortController };
  }

  private abortActiveOperation(
    outcome: Extract<VehiclePickerOperationResult['outcome'], 'superseded' | 'aborted_by_host' | 'disconnected' | 'disabled'>,
  ): void {
    this.activeInstrumentationOperation?.handle.end({ outcome });
    this.activeInstrumentationOperation = undefined;
    this.operationId += 1;
    this.operationAbortController?.abort();
    this.operationAbortController = undefined;
  }

  private isActiveOperation(id: number): boolean { return id === this.operationId; }

  private completeOperation(id: number, result: VehiclePickerOperationResult): void {
    if (this.activeInstrumentationOperation?.id !== id) return;
    this.activeInstrumentationOperation.handle.end(result);
    this.activeInstrumentationOperation = undefined;
    this.operationAbortController = undefined;
  }

  private cancelDebounce(): void {
    if (this.debounceTimer !== undefined) clearTimeout(this.debounceTimer);
    this.debounceTimer = undefined;
    this.debounceStartedAt = undefined;
  }

  private notifyHost(): void {
    this.host.requestUpdate();
    this.syncFormState();
  }

  private emitQueryChange(query: string): void {
    this.host.dispatchEvent(makePickerEvent('vehicle-query-change', {
      version: VEHICLE_PICKER_EVENT_VERSION,
      query,
      limit: this.host.limit,
    }));
  }

  private emitCleared(origin: 'edit' | 'reset' | 'host' = 'host'): void {
    this.host.dispatchEvent(makePickerEvent('vehicle-cleared', { version: VEHICLE_PICKER_EVENT_VERSION }));
    this.host.instrumentation.record({ type: 'selection', action: 'cleared', origin });
  }

  private publishCurrentErrorIfPresent(fallback?: VehiclePickerErrorDetails): void {
    const snapshot = this.state.snapshot();
    if (snapshot.status === 'error') this.publishSafeError(snapshot.error.toJSON());
    else if (fallback) this.publishSafeError(fallback);
  }

  private publishSafeError(error: VehiclePickerErrorDetails): void {
    this.host.dispatchEvent(makePickerEvent('vehicle-error', {
      version: VEHICLE_PICKER_EVENT_VERSION,
      error: {
        code: error.code,
        message: safeErrorMessage(error),
        retryable: error.retryable,
        ...(error.status === undefined ? {} : { status: error.status }),
        ...(error.correlationId === undefined ? {} : { correlationId: error.correlationId }),
      },
    }));
  }
}
