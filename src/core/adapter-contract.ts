import { VehiclePickerError } from './errors.js';
import type { CanonicalVehicle, VehicleSearchResult } from './types.js';

const CANONICAL_KEYS = Object.freeze(['id', 'year', 'make', 'model', 'trim', 'shortTrim', 'label', 'source'] as const);
const SEARCH_RESULT_KEYS = Object.freeze(['query', 'items', 'limit', 'bounded'] as const);
const MAX_STRING_LENGTH = 300;

const invalidResponse = (): VehiclePickerError => new VehiclePickerError(
  'Vehicle catalog returned an invalid response.',
  { code: 'invalid_response', retryable: false },
);

const isRecord = (value: unknown): value is Record<string, unknown> => (
  value !== null && typeof value === 'object' && !Array.isArray(value)
);

const hasOnlyKeys = (value: Record<string, unknown>, allowed: readonly string[], required: readonly string[]): boolean => {
  const keys = Object.keys(value);
  return required.every((key) => keys.includes(key)) && keys.every((key) => allowed.includes(key));
};

const parseNonEmptyString = (value: unknown): string => {
  if (typeof value !== 'string') throw invalidResponse();
  const normalized = value.trim();
  if (normalized.length === 0 || normalized.length > MAX_STRING_LENGTH) throw invalidResponse();
  return normalized;
};

const parseTrimString = (value: unknown): string => {
  if (typeof value !== 'string') throw invalidResponse();
  const normalized = value.trim();
  if (normalized.length > MAX_STRING_LENGTH) throw invalidResponse();
  return normalized;
};

const parseYear = (value: unknown): number => {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1900 || value > 2200) throw invalidResponse();
  return value;
};

const parseLimit = (value: unknown): number => {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 100) throw invalidResponse();
  return value;
};

export function parseAdapterCanonicalVehicle(value: unknown): CanonicalVehicle {
  if (!isRecord(value)) throw invalidResponse();
  const required = CANONICAL_KEYS.filter((key) => key !== 'shortTrim');
  if (!hasOnlyKeys(value, CANONICAL_KEYS, required)) throw invalidResponse();
  const shortTrim = value['shortTrim'];
  const vehicle: CanonicalVehicle = {
    id: parseNonEmptyString(value['id']),
    year: parseYear(value['year']),
    make: parseNonEmptyString(value['make']),
    model: parseNonEmptyString(value['model']),
    trim: parseTrimString(value['trim']),
    ...(shortTrim === undefined ? {} : { shortTrim: parseTrimString(shortTrim) }),
    label: parseNonEmptyString(value['label']),
    source: parseNonEmptyString(value['source']),
  };
  return Object.freeze(vehicle);
}

export function parseAdapterSearchResult(value: unknown): VehicleSearchResult {
  if (!isRecord(value) || !hasOnlyKeys(value, SEARCH_RESULT_KEYS, SEARCH_RESULT_KEYS)) throw invalidResponse();
  const query = parseNonEmptyString(value['query']);
  const limit = parseLimit(value['limit']);
  if (!Array.isArray(value['items']) || typeof value['bounded'] !== 'boolean') throw invalidResponse();
  if (value['items'].length > limit) throw invalidResponse();
  const items = value['items'].map((item) => parseAdapterCanonicalVehicle(item));
  const ids = new Set<string>();
  for (const item of items) {
    if (ids.has(item.id)) throw invalidResponse();
    ids.add(item.id);
  }
  return Object.freeze({
    query,
    items: Object.freeze(items),
    limit,
    bounded: value['bounded'],
  });
}
