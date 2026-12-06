import * as v from 'valibot';
import type {
  CanonicalVehicle,
  VehicleIdentity,
  VehiclePickerErrorDetails,
  VehicleSearchResult,
} from '../core/index.js';
import { ERROR_CODES } from '../core/index.js';

function stringSchema(maxLength = 300) {
  return v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(maxLength));
}

export const errorCodeSchema = v.picklist(ERROR_CODES);

export const vehicleIdentitySchema = v.strictObject({
  id: stringSchema(),
  year: v.pipe(v.number(), v.integer(), v.minValue(1900), v.maxValue(2200)),
  make: stringSchema(),
  model: stringSchema(),
});

// Catalogs may omit trim details by returning an empty string.
const trimSchema = v.pipe(v.string(), v.trim(), v.maxLength(300));

export const canonicalVehicleSchema = v.strictObject({
  id: stringSchema(),
  year: v.pipe(v.number(), v.integer(), v.minValue(1900), v.maxValue(2200)),
  make: stringSchema(),
  model: stringSchema(),
  trim: trimSchema,
  shortTrim: v.optional(trimSchema),
  label: stringSchema(),
  source: stringSchema(),
});

export const vehicleSearchResultSchema = v.strictObject({
  query: stringSchema(),
  items: v.array(canonicalVehicleSchema),
  limit: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(100)),
  bounded: v.boolean(),
});

export const vehiclePickerErrorSchema = v.strictObject({
  code: errorCodeSchema,
  message: stringSchema(),
  retryable: v.boolean(),
  status: v.optional(v.pipe(v.number(), v.integer(), v.minValue(100), v.maxValue(599))),
  correlationId: v.optional(stringSchema()),
});

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const nested of Object.values(value)) deepFreeze(nested as unknown);
  }
  return value;
}

export function parseVehicleIdentity(value: unknown): VehicleIdentity {
  return deepFreeze(v.parse(vehicleIdentitySchema, value));
}

export function parseCanonicalVehicle(value: unknown): CanonicalVehicle {
  return deepFreeze(v.parse(canonicalVehicleSchema, value)) as CanonicalVehicle;
}

export function parseVehicleSearchResult(value: unknown): VehicleSearchResult {
  return deepFreeze(v.parse(vehicleSearchResultSchema, value)) as VehicleSearchResult;
}

export function parseVehiclePickerError(value: unknown): VehiclePickerErrorDetails {
  const candidate = value instanceof Error && typeof value === 'object'
    ? {
        code: (value as { code?: unknown }).code,
        message: value.message,
        retryable: (value as { retryable?: unknown }).retryable,
        ...((value as { status?: unknown }).status === undefined ? {} : { status: (value as { status?: unknown }).status }),
        ...((value as { correlationId?: unknown }).correlationId === undefined ? {} : { correlationId: (value as { correlationId?: unknown }).correlationId }),
      }
    : value;
  return deepFreeze(v.parse(vehiclePickerErrorSchema, candidate)) as VehiclePickerErrorDetails;
}
