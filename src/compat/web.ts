import { createDoraVehicleCatalogAdapter, type DoraVehicleCatalogAdapterOptions } from '../adapters/dora/index.js';
import {
  ERROR_CODES,
  type CanonicalVehicle,
  type VehicleCatalogAdapter,
  type VehicleIdentity,
  type VehiclePickerInstrumentation,
  type VehiclePickerErrorCode,
  type VehiclePickerErrorDetails,
} from '../core/index.js';
import { registerDoraVehiclePicker, type DoraVehiclePickerElement, type VehiclePickerLocalization } from '../element/index.js';

const LEGACY_EVENT_VERSION = 1 as const;
const DEFAULT_LIMIT = 20;
const LEGACY_FIELD_NAMES = Object.freeze({
  id: 'vehicle_catalog_id',
  year: 'vehicle_year',
  make: 'vehicle_make',
  model: 'vehicle_model',
  trim: 'vehicle_trim',
});
const LEGACY_FIELD_KEYS = Object.freeze(['id', 'year', 'make', 'model', 'trim'] as const);
const FIELD_NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_.:-]{0,127}$/u;
const ERROR_CODE_SET = new Set<string>(ERROR_CODES);
const SAFE_ERROR_MESSAGES: Readonly<Record<VehiclePickerErrorCode, string>> = Object.freeze({
  invalid_configuration: 'Vehicle search is not configured.',
  invalid_query: 'Enter a more specific vehicle search.',
  search_unavailable: 'Vehicle search is temporarily unavailable.',
  invalid_response: 'Vehicle search returned an invalid response.',
  selection_stale: 'The selected vehicle is no longer available.',
  selection_mismatch: 'The selected vehicle could not be verified.',
  no_results: 'No vehicles found.',
  aborted: 'Vehicle search was canceled.',
});

export interface LegacyVehicleFieldNames {
  readonly id?: string;
  readonly year?: string;
  readonly make?: string;
  readonly model?: string;
  readonly trim?: string;
}

export interface LegacyVehiclePickerCallbacks {
  readonly onSelected?: (vehicle: CanonicalVehicle, fields: Record<string, string>) => void;
  readonly onCleared?: (fields: Record<string, string>) => void;
  readonly onError?: (error: VehiclePickerErrorDetails) => void;
}

export interface LegacyVehiclePickerOptions {
  readonly adapter?: VehicleCatalogAdapter;
  readonly adapterOptions?: DoraVehicleCatalogAdapterOptions;
  readonly form?: HTMLFormElement | string | null;
  readonly fieldNames?: LegacyVehicleFieldNames;
  readonly callbacks?: LegacyVehiclePickerCallbacks;
  readonly name?: string;
  readonly required?: boolean;
  readonly disabled?: boolean;
  readonly limit?: number;
  readonly debounceMs?: number;
  readonly label?: string;
  readonly placeholder?: string;
  readonly localization?: VehiclePickerLocalization;
  readonly instrumentation?: VehiclePickerInstrumentation;
}

export interface LegacyVehiclePickerHandle {
  readonly element: DoraVehiclePickerElement;
  readonly form: HTMLFormElement | null;
  hydrate(value: VehicleIdentity): Promise<CanonicalVehicle | null>;
  clear(): void;
  destroy(): void;
}

type FieldKey = keyof typeof LEGACY_FIELD_NAMES;
type HiddenRecord = Record<FieldKey, HTMLInputElement | null>;

function isElement(value: unknown): value is Element {
  return Boolean(
    value
    && typeof value === 'object'
    && (value as { readonly nodeType?: unknown }).nodeType === 1
    && (value as { readonly ownerDocument?: unknown }).ownerDocument,
  );
}

function resolveHost(host: Element | string): Element {
  const currentDocument = globalThis.document;
  if (!currentDocument) throw new TypeError('vehicle picker compatibility mount requires a current document');
  const selected = typeof host === 'string' ? currentDocument.querySelector(host) : host;
  if (!selected) throw new TypeError('vehicle picker host selector did not match an element');
  if (!isElement(selected)) throw new TypeError('host element is required');
  if (selected.ownerDocument !== currentDocument) {
    throw new TypeError('vehicle picker compatibility host must belong to the current document');
  }
  return selected;
}

function resolveForm(host: Element, option: HTMLFormElement | string | null | undefined): HTMLFormElement | null {
  if (option === null) return null;
  const ownerDocument = host.ownerDocument;
  if (typeof option === 'string') {
    const selected = ownerDocument.querySelector(option);
    if (!selected || selected.localName !== 'form') throw new TypeError('vehicle picker form selector must match a form');
    return selected as HTMLFormElement;
  }
  if (option !== undefined) {
    if (!isElement(option) || option.localName !== 'form') {
      throw new TypeError('vehicle picker form must be a form element');
    }
    if (option.ownerDocument !== ownerDocument) {
      throw new TypeError('vehicle picker compatibility form must belong to the current document');
    }
    return option;
  }
  return host.closest('form');
}

function validateFieldName(value: unknown, label: string): string {
  if (typeof value !== 'string' || !FIELD_NAME_PATTERN.test(value)) {
    throw new TypeError(`invalid legacy field name for ${label}`);
  }
  return value;
}

function normalizeFieldNames(input: LegacyVehicleFieldNames | undefined): Required<LegacyVehicleFieldNames> {
  if (input !== undefined && (input === null || typeof input !== 'object' || Array.isArray(input))) {
    throw new TypeError('legacy field names must be an object');
  }
  const supplied = input as Record<string, unknown> | undefined;
  for (const key of Reflect.ownKeys(supplied ?? {})) {
    if (typeof key !== 'string' || !(LEGACY_FIELD_KEYS as readonly string[]).includes(key)) {
      throw new TypeError(`invalid legacy field name key: ${String(key)}`);
    }
  }
  const valueFor = (key: FieldKey): unknown => supplied && Object.prototype.hasOwnProperty.call(supplied, key)
    ? supplied[key]
    : LEGACY_FIELD_NAMES[key];
  const normalized = {
    id: validateFieldName(valueFor('id'), 'id'),
    year: validateFieldName(valueFor('year'), 'year'),
    make: validateFieldName(valueFor('make'), 'make'),
    model: validateFieldName(valueFor('model'), 'model'),
    trim: validateFieldName(valueFor('trim'), 'trim'),
  };
  if (new Set(Object.values(normalized)).size !== Object.keys(normalized).length) {
    throw new TypeError('legacy field names must be unique');
  }
  return normalized;
}

function validateAdapter(adapter: VehicleCatalogAdapter): VehicleCatalogAdapter {
  if (
    !adapter
    || typeof adapter !== 'object'
    || typeof adapter.search !== 'function'
    || typeof adapter.resolve !== 'function'
    || typeof adapter.abort !== 'function'
  ) {
    throw new TypeError('vehicle picker adapter must implement search, resolve, and abort');
  }
  return adapter;
}

function normalizeLimit(limit: unknown): number {
  if (limit === undefined) return DEFAULT_LIMIT;
  const numeric = Number(limit);
  if (!Number.isInteger(numeric) || numeric < 1 || numeric > 20) throw new TypeError('vehicle picker limit must be an integer from 1 to 20');
  return numeric;
}

function assignElementProperty(
  element: DoraVehiclePickerElement,
  key: 'localization' | 'instrumentation',
  value: VehiclePickerLocalization | VehiclePickerInstrumentation | undefined,
): void {
  try {
    Reflect.set(element, key, value);
  } catch {
    // Optional host integrations must never prevent the compatibility mount.
  }
}

function normalizePublicError(value: unknown): VehiclePickerErrorDetails {
  const candidate = value && typeof value === 'object' ? value as { readonly code?: unknown } : {};
  const code = typeof candidate.code === 'string' && ERROR_CODE_SET.has(candidate.code)
    ? candidate.code as VehiclePickerErrorCode
    : 'invalid_response';
  return Object.freeze({
    code,
    message: SAFE_ERROR_MESSAGES[code],
    retryable: code === 'search_unavailable',
  });
}

function findHidden(form: HTMLFormElement, name: string): HTMLInputElement | null {
  for (const element of Array.from(form.elements)) {
    if (element instanceof HTMLInputElement && element.type === 'hidden' && element.name === name) return element;
  }
  return null;
}

function ensureHidden(form: HTMLFormElement | null, name: string, owned: Set<HTMLInputElement>): HTMLInputElement | null {
  if (!form) return null;
  const existing = findHidden(form, name);
  if (existing) return existing;
  const input = form.ownerDocument.createElement('input');
  input.type = 'hidden';
  input.name = name;
  input.value = '';
  form.append(input);
  owned.add(input);
  return input;
}

function valuesFor(vehicle: CanonicalVehicle | null, fieldNames: Required<LegacyVehicleFieldNames>): Record<string, string> {
  return Object.freeze({
    [fieldNames.id]: vehicle?.id ?? '',
    [fieldNames.year]: vehicle ? String(vehicle.year) : '',
    [fieldNames.make]: vehicle?.make ?? '',
    [fieldNames.model]: vehicle?.model ?? '',
    [fieldNames.trim]: vehicle?.trim ?? '',
  });
}

function project(fields: HiddenRecord, fieldNames: Required<LegacyVehicleFieldNames>, vehicle: CanonicalVehicle | null): Record<string, string> {
  const values = valuesFor(vehicle, fieldNames);
  const assignments: readonly [FieldKey, string][] = [
    ['id', fieldNames.id],
    ['year', fieldNames.year],
    ['make', fieldNames.make],
    ['model', fieldNames.model],
    ['trim', fieldNames.trim],
  ];
  for (const [key, name] of assignments) {
    const input = fields[key];
    if (input) input.value = values[name] ?? '';
  }
  return values;
}

function emitLegacy(host: Element, name: 'selected' | 'cleared' | 'error', detail: Record<string, unknown>): void {
  const event = new CustomEvent(`vehicle-picker:${name}`, {
    bubbles: true,
    detail: Object.freeze({ version: LEGACY_EVENT_VERSION, ...detail }),
  });
  host.dispatchEvent(event);
}

export function mountVehiclePicker(host: Element | string, options: LegacyVehiclePickerOptions = {}): LegacyVehiclePickerHandle {
  const target = resolveHost(host);
  const form = resolveForm(target, options.form);
  const fieldNames = normalizeFieldNames(options.fieldNames);
  const adapter = validateAdapter(options.adapter ?? createDoraVehicleCatalogAdapter(options.adapterOptions ?? {}));
  const limit = normalizeLimit(options.limit);
  const ownedInputs = new Set<HTMLInputElement>();
  const fields: HiddenRecord = {
    id: ensureHidden(form, fieldNames.id, ownedInputs),
    year: ensureHidden(form, fieldNames.year, ownedInputs),
    make: ensureHidden(form, fieldNames.make, ownedInputs),
    model: ensureHidden(form, fieldNames.model, ownedInputs),
    trim: ensureHidden(form, fieldNames.trim, ownedInputs),
  };

  registerDoraVehiclePicker();
  const element = target.ownerDocument.createElement('dora-vehicle-picker') as DoraVehiclePickerElement;
  element.adapter = adapter;
  element.limit = limit;
  if (options.name !== undefined) element.name = options.name;
  if (options.required !== undefined) element.required = options.required;
  if (options.disabled !== undefined) element.disabled = options.disabled;
  if (options.debounceMs !== undefined) element.debounceMs = options.debounceMs;
  if (options.label !== undefined) element.label = options.label;
  if (options.placeholder !== undefined) element.placeholder = options.placeholder;
  if (options.localization !== undefined) assignElementProperty(element, 'localization', options.localization);
  if (options.instrumentation !== undefined) assignElementProperty(element, 'instrumentation', options.instrumentation);

  const handleSelected = (event: Event) => {
    void event;
    const vehicle = element.selection;
    if (!vehicle) return;
    const values = project(fields, fieldNames, vehicle);
    options.callbacks?.onSelected?.(vehicle, values);
    emitLegacy(target, 'selected', { selection: vehicle, fields: values });
  };
  const handleCleared = () => {
    const values = project(fields, fieldNames, null);
    options.callbacks?.onCleared?.(values);
    emitLegacy(target, 'cleared', { fields: values });
  };
  const handleError = (event: Event) => {
    const error = normalizePublicError((event as CustomEvent<{ readonly error?: unknown }>).detail?.error);
    options.callbacks?.onError?.(error);
    emitLegacy(target, 'error', { error });
  };

  element.addEventListener('vehicle-selected', handleSelected);
  element.addEventListener('vehicle-cleared', handleCleared);
  element.addEventListener('vehicle-error', handleError);
  target.append(element);
  project(fields, fieldNames, null);

  let destroyed = false;
  return Object.freeze({
    element,
    form,
    async hydrate(value: VehicleIdentity) {
      if (destroyed) throw new Error('vehicle picker mount is destroyed');
      await element.hydrate(value);
      return element.selection;
    },
    clear() {
      if (destroyed) return;
      element.clear();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      element.removeEventListener('vehicle-selected', handleSelected);
      element.removeEventListener('vehicle-cleared', handleCleared);
      element.removeEventListener('vehicle-error', handleError);
      try { element.clear(); } catch { /* Continue compatibility cleanup. */ }
      assignElementProperty(element, 'instrumentation', undefined);
      assignElementProperty(element, 'localization', undefined);
      // clear() cancels this mount’s operation; the adapter may serve other mounts.
      if (element.parentNode === target) element.remove();
      for (const input of Object.values(fields)) if (input && !ownedInputs.has(input)) input.value = '';
      for (const input of ownedInputs) input.remove();
    },
  });
}
