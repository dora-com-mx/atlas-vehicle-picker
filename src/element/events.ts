import type {
  CanonicalVehicle,
  VehicleIdentity,
  VehiclePickerErrorDetails,
} from '../core/index.js';

export const VEHICLE_PICKER_EVENT_VERSION = 1 as const;

export interface VehicleQueryChangeEventDetail {
  readonly version: typeof VEHICLE_PICKER_EVENT_VERSION;
  readonly query: string;
  readonly limit: number;
}

export interface VehicleSelectedEventDetail {
  readonly version: typeof VEHICLE_PICKER_EVENT_VERSION;
  readonly vehicle: CanonicalVehicle;
  readonly value: VehicleIdentity;
}

export interface VehicleClearedEventDetail {
  readonly version: typeof VEHICLE_PICKER_EVENT_VERSION;
}

export interface VehicleErrorEventDetail {
  readonly version: typeof VEHICLE_PICKER_EVENT_VERSION;
  readonly error: VehiclePickerErrorDetails;
}

export interface DoraVehiclePickerEventMap {
  'vehicle-query-change': CustomEvent<VehicleQueryChangeEventDetail>;
  'vehicle-selected': CustomEvent<VehicleSelectedEventDetail>;
  'vehicle-cleared': CustomEvent<VehicleClearedEventDetail>;
  'vehicle-error': CustomEvent<VehicleErrorEventDetail>;
}

export type DoraVehiclePickerEventName = keyof DoraVehiclePickerEventMap;

export function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const nested of Object.values(value)) deepFreeze(nested as unknown);
  }
  return value;
}

export function vehicleIdentityOf(vehicle: CanonicalVehicle): VehicleIdentity {
  return deepFreeze({
    id: vehicle.id,
    year: vehicle.year,
    make: vehicle.make,
    model: vehicle.model,
  });
}

export function makePickerEvent<Name extends DoraVehiclePickerEventName>(
  type: Name,
  detail: DoraVehiclePickerEventMap[Name]['detail'],
): DoraVehiclePickerEventMap[Name] {
  return new CustomEvent(type, {
    detail: deepFreeze(detail),
    bubbles: true,
    composed: true,
  }) as DoraVehiclePickerEventMap[Name];
}
