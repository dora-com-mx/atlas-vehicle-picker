import { ERROR_CODES, VehiclePickerError } from './errors.js';
import { formatVehicleOptionLabels, freezeCoreValue, freezeVehicleForCore } from './labels.js';
import type { VehiclePickerErrorCode } from './errors.js';
import type {
  CanonicalVehicle,
  VehicleIdentity,
  VehiclePickerController,
  VehiclePickerOption,
  VehiclePickerRequestToken,
  VehiclePickerState,
  VehicleSearchResult,
} from './types.js';

const sameIdentity = (left: VehicleIdentity, right: VehicleIdentity): boolean => (
  left.id === right.id
  && left.year === right.year
  && left.make === right.make
  && left.model === right.model
);

const freezeIdentity = (identity: VehicleIdentity): VehicleIdentity => freezeCoreValue({
  id: identity.id,
  year: identity.year,
  make: identity.make,
  model: identity.model,
});

const freezeResult = (result: VehicleSearchResult): VehicleSearchResult => freezeCoreValue({
  query: result.query,
  items: result.items.map((item) => freezeVehicleForCore(item)),
  limit: result.limit,
  bounded: result.bounded,
});

const hasDuplicateIds = (items: readonly CanonicalVehicle[]): boolean => {
  const ids = new Set<string>();
  for (const item of items) {
    if (ids.has(item.id)) return true;
    ids.add(item.id);
  }
  return false;
};

const isSearchLimit = (value: unknown): value is number => (
  typeof value === 'number'
  && Number.isInteger(value)
  && value >= 1
  && value <= 100
);

const isErrorCode = (value: unknown): value is VehiclePickerErrorCode => (
  typeof value === 'string' && (ERROR_CODES as readonly string[]).includes(value)
);

const safeError = (
  code: VehiclePickerErrorCode,
  message: string,
  details?: { readonly retryable?: boolean; readonly status?: number; readonly correlationId?: string },
): VehiclePickerError => new VehiclePickerError(message, {
  code,
  retryable: details?.retryable ?? false,
  ...(details?.status === undefined ? {} : { status: details.status }),
  ...(details?.correlationId === undefined ? {} : { correlationId: details.correlationId }),
});

export function createVehiclePickerStateMachine(): VehiclePickerController {
  let generation = 0;
  let state: VehiclePickerState = freezeCoreValue({ status: 'idle', query: '', generation });
  let currentToken: VehiclePickerRequestToken | undefined;
  let acceptedOptions: readonly VehiclePickerOption[] = freezeCoreValue([]);
  let acceptedResult: VehicleSearchResult | undefined;

  const setState = (next: VehiclePickerState): void => {
    state = freezeCoreValue(next);
  };

  const invalidate = (): number => {
    generation += 1;
    currentToken = undefined;
    return generation;
  };

  const isCurrentToken = (token: VehiclePickerRequestToken): boolean => {
    if (!currentToken) return false;
    if (token.kind !== currentToken.kind || token.generation !== currentToken.generation) return false;
    if (token.kind === 'search' && currentToken.kind === 'search') {
      return token.query === currentToken.query && token.limit === currentToken.limit;
    }
    if (token.kind === 'hydrate' && currentToken.kind === 'hydrate') {
      return sameIdentity(token.identity, currentToken.identity);
    }
    return false;
  };

  const enterError = (
    code: VehiclePickerErrorCode,
    message: string,
    details?: { readonly retryable?: boolean; readonly status?: number; readonly correlationId?: string },
  ): void => {
    const error = safeError(code, message, details);
    acceptedOptions = freezeCoreValue([]);
    acceptedResult = undefined;
    currentToken = undefined;
    setState({
      status: 'error',
      query: state.query,
      generation,
      error,
      options: acceptedOptions,
      selection: undefined,
    });
  };

  return freezeCoreValue({
    snapshot() {
      return state;
    },

    setQuery(query) {
      const nextGeneration = invalidate();
      acceptedOptions = freezeCoreValue([]);
      acceptedResult = undefined;
      setState({ status: 'idle', query, generation: nextGeneration });
      return state;
    },

    beginSearch(query, options) {
      if (!isSearchLimit(options?.limit)) {
        throw safeError('invalid_configuration', 'Search limit must be an integer from 1 through 100.');
      }
      generation += 1;
      const token = freezeCoreValue({ kind: 'search' as const, generation, query, limit: options.limit });
      currentToken = token;
      acceptedOptions = freezeCoreValue([]);
      acceptedResult = undefined;
      setState({ status: 'searching', query, generation, request: token, selection: undefined });
      return token;
    },

    receiveSearch(token, result) {
      if (!isCurrentToken(token)) return false;
      if (token.kind !== 'search') return false;
      if (result.query !== token.query || result.limit !== token.limit) {
        enterError('invalid_response', 'Search response did not match the active request.');
        return false;
      }
      if (hasDuplicateIds(result.items)) {
        enterError('invalid_response', 'Search response contained duplicate canonical vehicle ids.');
        return false;
      }

      acceptedResult = freezeResult(result);
      acceptedOptions = formatVehicleOptionLabels(acceptedResult.items);
      currentToken = undefined;
      setState({
        status: 'results',
        query: token.query,
        generation,
        result: acceptedResult,
        options: acceptedOptions,
        selection: undefined,
      });
      return true;
    },

    selectById(id) {
      const option = acceptedOptions.find((candidate) => candidate.vehicle.id === id);
      if (!option) return false;
      currentToken = undefined;
      setState({
        status: 'selected',
        query: state.query,
        generation,
        ...(acceptedResult === undefined ? {} : { result: acceptedResult }),
        options: acceptedOptions,
        selection: option.vehicle,
      });
      return true;
    },

    beginHydration(identity) {
      generation += 1;
      const frozenIdentity = freezeIdentity(identity);
      const token = freezeCoreValue({ kind: 'hydrate' as const, generation, identity: frozenIdentity });
      currentToken = token;
      acceptedOptions = freezeCoreValue([]);
      acceptedResult = undefined;
      setState({ status: 'hydrating', query: state.query, generation, request: token, selection: undefined });
      return token;
    },

    receiveHydration(token, vehicle) {
      if (!isCurrentToken(token)) return false;
      if (token.kind !== 'hydrate') return false;
      if (!sameIdentity(token.identity, vehicle)) {
        enterError('selection_mismatch', 'Hydrated vehicle did not match the requested identity.');
        return false;
      }
      const selection = freezeVehicleForCore(vehicle);
      const result = freezeResult({ query: state.query, items: [selection], limit: 1, bounded: true });
      acceptedResult = result;
      acceptedOptions = formatVehicleOptionLabels(result.items);
      currentToken = undefined;
      setState({
        status: 'selected',
        query: state.query,
        generation,
        result: acceptedResult,
        options: acceptedOptions,
        selection,
      });
      return true;
    },

    notFound(token) {
      if (!isCurrentToken(token)) return false;
      if (token.kind !== 'hydrate') return false;
      enterError('selection_stale', 'Vehicle identity was not found.');
      return true;
    },

    fail(token, code, message, details) {
      if (!isCurrentToken(token)) return false;
      if (!isErrorCode(code)) return false;
      if (code === 'aborted') {
        currentToken = undefined;
        acceptedOptions = freezeCoreValue([]);
        acceptedResult = undefined;
        setState({ status: 'idle', query: state.query, generation });
        return true;
      }
      enterError(code, message, details);
      return true;
    },

    clear() {
      const nextGeneration = invalidate();
      acceptedOptions = freezeCoreValue([]);
      acceptedResult = undefined;
      setState({ status: 'idle', query: '', generation: nextGeneration });
    },
  });
}
