import type { VehiclePickerErrorCode, VehiclePickerErrorDetails, VehiclePickerState } from '../core/index.js';

export const MIN_SEARCH_QUERY_LENGTH = 2;

export interface VehiclePickerActionLabels {
  readonly search?: string;
  readonly clear?: string;
  readonly retry?: string;
}

export interface VehiclePickerStatusMessages {
  readonly idle?: string;
  readonly minQuery?: string;
  readonly searching?: string;
  readonly hydrating?: string;
  readonly noResults?: string;
  readonly results?: string;
  readonly boundedResults?: string;
  readonly selected?: string;
  readonly errors?: Partial<Record<VehiclePickerErrorCode, string>>;
}

export interface VehiclePickerValidationMessages {
  readonly valueMissing?: string;
  readonly invalidSelection?: string;
}

export interface VehiclePickerLocalization {
  readonly actions?: VehiclePickerActionLabels;
  readonly messages?: VehiclePickerStatusMessages;
  readonly validation?: VehiclePickerValidationMessages;
  readonly formatStatus?: (state: VehiclePickerState) => string | null | undefined;
}

export const DEFAULT_ACTION_LABELS: Required<VehiclePickerActionLabels> = Object.freeze({
  search: 'Search',
  clear: 'Clear',
  retry: 'Retry',
});

const DEFAULT_STATUS_MESSAGES = Object.freeze({
  idle: 'Type to search vehicles.',
  minQuery: `Enter at least ${MIN_SEARCH_QUERY_LENGTH} characters to search.`,
  searching: 'Searching vehicles…',
  hydrating: 'Loading selected vehicle…',
  noResults: 'No vehicles found.',
  results: 'Search results.',
  boundedResults: 'Results are limited. Refine by year, make, model, or trim.',
  selected: 'Vehicle selected.',
});

const DEFAULT_ERROR_MESSAGES: Readonly<Record<VehiclePickerErrorCode, string>> = Object.freeze({
  invalid_query: 'Enter a more specific vehicle search.',
  invalid_configuration: 'Vehicle search is not configured.',
  selection_stale: 'The selected vehicle is no longer available.',
  selection_mismatch: 'The selected vehicle could not be verified.',
  invalid_response: 'Vehicle search returned an invalid response.',
  no_results: 'No vehicles found.',
  aborted: 'Vehicle search was canceled.',
  search_unavailable: 'Vehicle search is temporarily unavailable.',
});

const DEFAULT_VALIDATION_MESSAGES: Required<VehiclePickerValidationMessages> = Object.freeze({
  valueMissing: 'Selecciona un vehículo.',
  invalidSelection: 'No se pudo validar el vehículo.',
});

function safeHostString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

export function actionLabelFor(
  localization: VehiclePickerLocalization | undefined,
  action: keyof VehiclePickerActionLabels,
): string {
  return safeHostString(localization?.actions?.[action]) ?? DEFAULT_ACTION_LABELS[action];
}

export function statusMessageFor(state: VehiclePickerState, localization?: VehiclePickerLocalization): string {
  try {
    const formatted = safeHostString(localization?.formatStatus?.(state));
    if (formatted !== undefined) return formatted;
  } catch {
    return defaultStatusMessageFor(state);
  }

  switch (state.status) {
    case 'idle':
      return state.query.length > 0 && state.query.trim().length < MIN_SEARCH_QUERY_LENGTH
        ? safeHostString(localization?.messages?.minQuery) ?? DEFAULT_STATUS_MESSAGES.minQuery
        : safeHostString(localization?.messages?.idle) ?? DEFAULT_STATUS_MESSAGES.idle;
    case 'searching':
      return safeHostString(localization?.messages?.searching) ?? DEFAULT_STATUS_MESSAGES.searching;
    case 'hydrating':
      return safeHostString(localization?.messages?.hydrating) ?? DEFAULT_STATUS_MESSAGES.hydrating;
    case 'results':
      if (state.options.length === 0) return safeHostString(localization?.messages?.noResults) ?? DEFAULT_STATUS_MESSAGES.noResults;
      return state.result.bounded
        ? safeHostString(localization?.messages?.boundedResults) ?? DEFAULT_STATUS_MESSAGES.boundedResults
        : safeHostString(localization?.messages?.results) ?? DEFAULT_STATUS_MESSAGES.results;
    case 'selected':
      return safeHostString(localization?.messages?.selected) ?? DEFAULT_STATUS_MESSAGES.selected;
    case 'error':
      return safeErrorMessage(state.error.toJSON(), localization);
  }
}

function defaultStatusMessageFor(state: VehiclePickerState): string {
  switch (state.status) {
    case 'idle':
      return state.query.length > 0 && state.query.trim().length < MIN_SEARCH_QUERY_LENGTH
        ? DEFAULT_STATUS_MESSAGES.minQuery
        : DEFAULT_STATUS_MESSAGES.idle;
    case 'searching':
      return DEFAULT_STATUS_MESSAGES.searching;
    case 'hydrating':
      return DEFAULT_STATUS_MESSAGES.hydrating;
    case 'results':
      if (state.options.length === 0) return DEFAULT_STATUS_MESSAGES.noResults;
      return state.result.bounded ? DEFAULT_STATUS_MESSAGES.boundedResults : DEFAULT_STATUS_MESSAGES.results;
    case 'selected':
      return DEFAULT_STATUS_MESSAGES.selected;
    case 'error':
      return safeErrorMessage(state.error.toJSON());
  }
}

export function safeErrorMessage(error: VehiclePickerErrorDetails, localization?: VehiclePickerLocalization): string {
  return safeHostString(localization?.messages?.errors?.[error.code])
    ?? DEFAULT_ERROR_MESSAGES[error.code]
    ?? DEFAULT_ERROR_MESSAGES.search_unavailable;
}

export function validationMessageFor(
  localization: VehiclePickerLocalization | undefined,
  kind: keyof VehiclePickerValidationMessages,
): string {
  return safeHostString(localization?.validation?.[kind]) ?? DEFAULT_VALIDATION_MESSAGES[kind];
}
