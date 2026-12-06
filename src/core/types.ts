export interface VehicleIdentity {
  readonly id: string;
  readonly year: number;
  readonly make: string;
  readonly model: string;
}

export interface CanonicalVehicle extends VehicleIdentity {
  readonly trim: string;
  readonly shortTrim?: string;
  readonly label: string;
  readonly source: string;
}

export interface VehicleSearchResult {
  readonly query: string;
  readonly items: readonly CanonicalVehicle[];
  readonly limit: number;
  readonly bounded: boolean;
}

export interface VehicleCatalogAdapter {
  readonly id: string;
  search(
    query: string,
    options: { readonly limit: number; readonly signal?: AbortSignal },
  ): Promise<VehicleSearchResult>;
  resolve(
    identity: VehicleIdentity,
    options: { readonly signal?: AbortSignal },
  ): Promise<CanonicalVehicle>;
  /** Idempotently cancels only work owned by this adapter instance. */
  abort(): void;
}

export interface VehiclePickerOption {
  readonly vehicle: CanonicalVehicle;
  readonly displayLabel: string;
}

export interface VehiclePickerSearchToken {
  readonly kind: 'search';
  readonly generation: number;
  readonly query: string;
  readonly limit: number;
}

export interface VehiclePickerHydrateToken {
  readonly kind: 'hydrate';
  readonly generation: number;
  readonly identity: VehicleIdentity;
}

export type VehiclePickerRequestToken = VehiclePickerSearchToken | VehiclePickerHydrateToken;

interface VehiclePickerStateBase {
  readonly query: string;
  readonly generation: number;
}

export interface VehiclePickerIdleState extends VehiclePickerStateBase {
  readonly status: 'idle';
}

export interface VehiclePickerSearchingState extends VehiclePickerStateBase {
  readonly status: 'searching';
  readonly request: VehiclePickerSearchToken;
  readonly selection: undefined;
}

export interface VehiclePickerResultsState extends VehiclePickerStateBase {
  readonly status: 'results';
  readonly result: VehicleSearchResult;
  readonly options: readonly VehiclePickerOption[];
  readonly selection: undefined;
}

export interface VehiclePickerSelectedState extends VehiclePickerStateBase {
  readonly status: 'selected';
  readonly result?: VehicleSearchResult;
  readonly options: readonly VehiclePickerOption[];
  readonly selection: CanonicalVehicle;
}

export interface VehiclePickerHydratingState extends VehiclePickerStateBase {
  readonly status: 'hydrating';
  readonly request: VehiclePickerHydrateToken;
  readonly selection: undefined;
}

export interface VehiclePickerErrorState extends VehiclePickerStateBase {
  readonly status: 'error';
  readonly error: import('./errors.js').VehiclePickerError;
  readonly options: readonly VehiclePickerOption[];
  readonly selection: undefined;
}

export type VehiclePickerState =
  | VehiclePickerIdleState
  | VehiclePickerSearchingState
  | VehiclePickerResultsState
  | VehiclePickerSelectedState
  | VehiclePickerHydratingState
  | VehiclePickerErrorState;

export interface VehiclePickerController {
  snapshot(): VehiclePickerState;
  setQuery(query: string): VehiclePickerState;
  beginSearch(query: string, options: { readonly limit: number }): VehiclePickerSearchToken;
  receiveSearch(token: VehiclePickerRequestToken, result: VehicleSearchResult): boolean;
  selectById(id: string): boolean;
  beginHydration(identity: VehicleIdentity): VehiclePickerHydrateToken;
  receiveHydration(token: VehiclePickerRequestToken, vehicle: CanonicalVehicle): boolean;
  notFound(token: VehiclePickerRequestToken): boolean;
  fail(
    token: VehiclePickerRequestToken,
    code: import('./errors.js').VehiclePickerErrorCode,
    message: string,
    details?: { readonly retryable?: boolean; readonly status?: number; readonly correlationId?: string },
  ): boolean;
  clear(): void;
}
