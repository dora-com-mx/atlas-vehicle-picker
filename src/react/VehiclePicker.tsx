import React, {
  forwardRef,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type {
  VehicleCatalogAdapter,
  VehicleIdentity,
  VehiclePickerInstrumentation,
} from '../core/index.js';
import type { DoraVehiclePickerElement } from '../element/dora-vehicle-picker.js';
import type { VehiclePickerLocalization } from '../element/messages.js';
import type {
  VehicleClearedEventDetail,
  VehicleErrorEventDetail,
  VehicleQueryChangeEventDetail,
  VehicleSelectedEventDetail,
} from '../element/events.js';

export type DoraVehiclePickerElementRef = DoraVehiclePickerElement;

export interface DoraVehiclePickerHostAttributes extends React.AriaAttributes {
  readonly id?: string | undefined;
  readonly className?: string | undefined;
  readonly style?: React.CSSProperties | undefined;
  readonly title?: string | undefined;
  readonly hidden?: boolean | undefined;
  readonly lang?: string | undefined;
  readonly dir?: 'ltr' | 'rtl' | 'auto' | undefined;
  readonly role?: React.AriaRole | undefined;
  readonly tabIndex?: number | undefined;
  readonly [dataAttribute: `data-${string}`]: string | number | boolean | undefined;
}

export interface DoraVehiclePickerProps extends DoraVehiclePickerHostAttributes {
  readonly adapter?: VehicleCatalogAdapter | undefined;
  readonly value?: VehicleIdentity | null | undefined;
  readonly localization?: VehiclePickerLocalization | undefined;
  readonly instrumentation?: VehiclePickerInstrumentation | undefined;
  readonly name?: string | undefined;
  readonly required?: boolean | undefined;
  readonly disabled?: boolean | undefined;
  readonly limit?: number | undefined;
  readonly debounceMs?: number | undefined;
  readonly label?: string | undefined;
  readonly placeholder?: string | undefined;

  readonly onQueryChange?: ((detail: VehicleQueryChangeEventDetail) => void) | undefined;
  readonly onSelected?: ((detail: VehicleSelectedEventDetail) => void) | undefined;
  readonly onCleared?: ((detail: VehicleClearedEventDetail) => void) | undefined;
  readonly onError?: ((detail: VehicleErrorEventDetail) => void) | undefined;
}

type PropKey = keyof DoraVehiclePickerProps;
type CallbackRefs = {
  onQueryChange?: ((detail: VehicleQueryChangeEventDetail) => void) | undefined;
  onSelected?: ((detail: VehicleSelectedEventDetail) => void) | undefined;
  onCleared?: ((detail: VehicleClearedEventDetail) => void) | undefined;
  onError?: ((detail: VehicleErrorEventDetail) => void) | undefined;
};

type PropertySyncState = {
  element: DoraVehiclePickerElementRef | null;
  adapter: VehicleCatalogAdapter | undefined;
  hasLocalization: boolean;
  localization: VehiclePickerLocalization | undefined;
  hasInstrumentation: boolean;
  instrumentation: VehiclePickerInstrumentation | undefined;
  hasValue: boolean;
  value: VehicleIdentity | null;
};

const hasOwn = (props: DoraVehiclePickerProps, key: PropKey): boolean => Object.prototype.hasOwnProperty.call(props, key);
const useClientLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

function assignForwardedRef(
  ref: React.ForwardedRef<DoraVehiclePickerElementRef>,
  value: DoraVehiclePickerElementRef | null,
): void {
  if (typeof ref === 'function') {
    ref(value);
    return;
  }
  if (ref !== null) ref.current = value;
}

function sameIdentity(left: VehicleIdentity | null, right: VehicleIdentity | null): boolean {
  if (left === right) return true;
  if (left === null || right === null) return false;
  return left.id === right.id
    && left.year === right.year
    && left.make === right.make
    && left.model === right.model;
}

function snapshotIdentity(value: VehicleIdentity | null): VehicleIdentity | null {
  if (value === null) return null;
  return Object.freeze({ id: value.id, year: value.year, make: value.make, model: value.model });
}

function syncElementProperties(
  element: DoraVehiclePickerElementRef,
  props: DoraVehiclePickerProps,
  previous: PropertySyncState,
): void {
  const hasDisabled = hasOwn(props, 'disabled');
  const nextDisabled = Boolean(props.disabled);
  if (hasDisabled && nextDisabled && !element.disabled) element.disabled = true;

  if (hasOwn(props, 'adapter') && element.adapter !== props.adapter) {
    element.adapter = props.adapter;
  }

  if (
    hasOwn(props, 'localization')
    && (previous.element !== element || !previous.hasLocalization || previous.localization !== props.localization)
  ) {
    element.localization = props.localization;
    previous.hasLocalization = true;
    previous.localization = props.localization;
  }

  if (
    hasOwn(props, 'instrumentation')
    && (previous.element !== element || !previous.hasInstrumentation || previous.instrumentation !== props.instrumentation)
  ) {
    element.instrumentation = props.instrumentation;
    previous.hasInstrumentation = true;
    previous.instrumentation = props.instrumentation;
  }

  if (hasOwn(props, 'value')) {
    const nextValue = props.value ?? null;
    const requestAlreadyInFlight = previous.element === element
      && previous.hasValue
      && sameIdentity(previous.value, nextValue);
    const selectedValueNeedsAdoption = nextValue !== null
      && previous.element === element
      && !previous.hasValue
      && sameIdentity(element.value, nextValue);
    if ((!sameIdentity(element.value, nextValue) || selectedValueNeedsAdoption) && !requestAlreadyInFlight) {
      element.value = nextValue;
    }
    previous.element = element;
    previous.adapter = element.adapter;
    previous.hasValue = true;
    previous.value = snapshotIdentity(nextValue);
  } else {
    previous.element = element;
    previous.adapter = element.adapter;
    previous.hasValue = false;
    previous.value = null;
  }

  if (hasOwn(props, 'name') && element.name !== props.name) element.name = props.name ?? '';
  if (hasOwn(props, 'required') && element.required !== Boolean(props.required)) element.required = Boolean(props.required);
  if (hasOwn(props, 'limit') && (props.limit === undefined || element.limit !== props.limit)) {
    Reflect.set(element, 'limit', props.limit);
  }
  if (hasOwn(props, 'debounceMs') && (props.debounceMs === undefined || element.debounceMs !== props.debounceMs)) {
    Reflect.set(element, 'debounceMs', props.debounceMs);
  }
  if (hasOwn(props, 'label') && element.label !== props.label) element.label = props.label ?? '';
  if (hasOwn(props, 'placeholder') && element.placeholder !== props.placeholder) element.placeholder = props.placeholder ?? '';
  if (hasDisabled && !nextDisabled && element.disabled) element.disabled = false;
}

function forwardedAttributeValue(value: unknown): string | undefined {
  if (typeof value === 'string' || typeof value === 'boolean') return String(value);
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return undefined;
}

function forwardAriaAndDataAttributes(
  props: DoraVehiclePickerProps,
  domProps: React.HTMLAttributes<HTMLElement>,
): void {
  let keys: string[];
  try {
    keys = Object.keys(props);
  } catch {
    return;
  }

  for (const key of keys) {
    if (!key.startsWith('aria-') && !key.startsWith('data-')) continue;
    try {
      const descriptor = Object.getOwnPropertyDescriptor(props, key);
      if (descriptor === undefined || !('value' in descriptor)) continue;
      const value = forwardedAttributeValue(descriptor.value);
      if (value !== undefined) Reflect.set(domProps, key, value);
    } catch {
      // Host attributes are optional; hostile proxy traps must not break rendering.
    }
  }
}

export const DoraVehiclePicker = forwardRef<DoraVehiclePickerElementRef, DoraVehiclePickerProps>(
  function DoraVehiclePicker(props, forwardedRef) {
    const [element, setElementState] = useState<DoraVehiclePickerElementRef | null>(null);
    const [registered, setRegistered] = useState(false);
    const callbacks = useRef<CallbackRefs>({});
    const propertySync = useRef<PropertySyncState>({
      element: null,
      adapter: undefined,
      hasLocalization: false,
      localization: undefined,
      hasInstrumentation: false,
      instrumentation: undefined,
      hasValue: false,
      value: null,
    });
    callbacks.current.onQueryChange = props.onQueryChange;
    callbacks.current.onSelected = props.onSelected;
    callbacks.current.onCleared = props.onCleared;
    callbacks.current.onError = props.onError;
    const listenerCleanup = useRef<(() => void) | null>(null);
    const listenerElement = useRef<DoraVehiclePickerElementRef | null>(null);

    const setElement = useCallback((node: Element | null) => {
      const picker = node as DoraVehiclePickerElementRef | null;
      if (listenerElement.current !== picker) {
        listenerCleanup.current?.();
        listenerCleanup.current = null;
        listenerElement.current = picker;

        if (picker !== null) {
          const handleQueryChange = (event: Event): void => {
            propertySync.current.hasValue = false;
            callbacks.current.onQueryChange?.((event as CustomEvent<VehicleQueryChangeEventDetail>).detail);
          };
          const handleSelected = (event: Event): void => {
            propertySync.current.hasValue = false;
            callbacks.current.onSelected?.((event as CustomEvent<VehicleSelectedEventDetail>).detail);
          };
          const handleCleared = (event: Event): void => {
            propertySync.current.hasValue = false;
            callbacks.current.onCleared?.((event as CustomEvent<VehicleClearedEventDetail>).detail);
          };
          const handleError = (event: Event): void => {
            const detail = (event as CustomEvent<VehicleErrorEventDetail>).detail;
            if (detail.error.code === 'selection_stale' || detail.error.code === 'selection_mismatch') {
              propertySync.current.hasValue = false;
            }
            callbacks.current.onError?.(detail);
          };

          picker.addEventListener('vehicle-query-change', handleQueryChange);
          picker.addEventListener('vehicle-selected', handleSelected);
          picker.addEventListener('vehicle-cleared', handleCleared);
          picker.addEventListener('vehicle-error', handleError);
          listenerCleanup.current = () => {
            picker.removeEventListener('vehicle-query-change', handleQueryChange);
            picker.removeEventListener('vehicle-selected', handleSelected);
            picker.removeEventListener('vehicle-cleared', handleCleared);
            picker.removeEventListener('vehicle-error', handleError);
          };
        }
      }
      setElementState(picker);
      assignForwardedRef(forwardedRef, picker);
    }, [forwardedRef]);

    useClientLayoutEffect(() => {
      let cancelled = false;
      void import('../element/register.js').then(({ registerDoraVehiclePicker }) => {
        if (cancelled) return;
        registerDoraVehiclePicker();
        setRegistered(true);
      });
      return () => {
        cancelled = true;
      };
    }, []);

    useClientLayoutEffect(() => {
      if (element === null) return;
      syncElementProperties(element, props, propertySync.current);
    });

    const domProps: React.HTMLAttributes<HTMLElement> & { ref: (node: Element | null) => void } = {
      ref: setElement,
    };
    if (props.id !== undefined) domProps.id = props.id;
    if (props.className !== undefined) domProps.className = props.className;
    if (props.style !== undefined) domProps.style = props.style;
    if (props.title !== undefined) domProps.title = props.title;
    if (props.hidden !== undefined) domProps.hidden = props.hidden;
    if (props.lang !== undefined) domProps.lang = props.lang;
    if (props.dir !== undefined) domProps.dir = props.dir;
    if (props.role !== undefined) domProps.role = props.role;
    if (props.tabIndex !== undefined) domProps.tabIndex = props.tabIndex;
    forwardAriaAndDataAttributes(props, domProps);

    if (!registered) return null;

    return React.createElement('dora-vehicle-picker', domProps);
  },
);

DoraVehiclePicker.displayName = 'DoraVehiclePicker';
