import * as v from 'valibot';
import type { CanonicalVehicle } from '../../core/index.js';

const safeText = (maxLength = 300) => v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(maxLength));
const trimText = (maxLength = 300) => v.pipe(v.string(), v.trim(), v.maxLength(maxLength));
const doraYear = v.pipe(v.number(), v.integer(), v.minValue(1900), v.maxValue(2200));
const safeCorrelationId = v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(80), v.regex(/^[A-Za-z0-9._:-]+$/u));

// URL parsers remove these entire segments, losing the catalog identity.
export function isCatalogDotSegment(id: string): boolean {
  return id === '.' || id === '..';
}

export const doraVehicleRowSchema = v.strictObject({
  id: v.pipe(safeText(), v.check(id => !isCatalogDotSegment(id))),
  year: doraYear,
  make: safeText(),
  model: safeText(),
  trim_short: v.optional(trimText(96)),
  trim: trimText(),
  label: safeText(),
  source: v.literal('dora_catalog'),
});

export const doraFlatSearchEnvelopeSchema = v.strictObject({
  query: safeText(120),
  rows: v.array(doraVehicleRowSchema),
  count: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(20)),
});

export const doraPlatformSearchEnvelopeSchema = v.strictObject({
  ok: v.literal(true),
  data: doraFlatSearchEnvelopeSchema,
  warnings: v.array(v.unknown()),
  error: v.optional(v.null_()),
  trace_id: v.optional(safeCorrelationId),
});

export const doraVehicleEnvelopeSchema = v.union([
  doraVehicleRowSchema,
  v.strictObject({ vehicle: doraVehicleRowSchema }),
  v.strictObject({
    ok: v.literal(true),
    data: doraVehicleRowSchema,
    warnings: v.array(v.unknown()),
    error: v.optional(v.null_()),
    trace_id: v.optional(safeCorrelationId),
  }),
]);

export type DoraVehicleRow = v.InferOutput<typeof doraVehicleRowSchema>;
export type DoraFlatSearchEnvelope = v.InferOutput<typeof doraFlatSearchEnvelopeSchema>;
export type DoraSearchEnvelope = DoraFlatSearchEnvelope | v.InferOutput<typeof doraPlatformSearchEnvelopeSchema>;

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const nested of Object.values(value)) deepFreeze(nested as unknown);
  }
  return value;
}

export function parseDoraVehicleRow(value: unknown): DoraVehicleRow {
  return deepFreeze(v.parse(doraVehicleRowSchema, value));
}

export function normalizeDoraVehicleRow(value: unknown): CanonicalVehicle {
  const parsed = parseDoraVehicleRow(value);
  return deepFreeze({
    id: parsed.id,
    year: parsed.year,
    make: parsed.make,
    model: parsed.model,
    trim: parsed.trim,
    ...(parsed.trim_short === undefined ? {} : { shortTrim: parsed.trim_short }),
    label: parsed.label,
    source: parsed.source,
  });
}

export function parseDoraSearchEnvelope(value: unknown): DoraSearchEnvelope {
  return deepFreeze(v.parse(v.union([doraFlatSearchEnvelopeSchema, doraPlatformSearchEnvelopeSchema]), value));
}

export function parseDoraResolveEnvelope(value: unknown): DoraVehicleRow {
  const parsed = v.parse(doraVehicleEnvelopeSchema, value);
  if ('ok' in parsed) return deepFreeze(parsed.data);
  if ('vehicle' in parsed) return deepFreeze(parsed.vehicle);
  return deepFreeze(parsed);
}
