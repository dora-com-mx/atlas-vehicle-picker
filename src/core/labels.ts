import type { CanonicalVehicle, VehiclePickerOption } from './types.js';

const deepFreeze = <T>(value: T): T => {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  for (const nested of Object.values(value as Record<string, unknown>)) deepFreeze(nested);
  return Object.freeze(value);
};

const cloneVehicle = (vehicle: CanonicalVehicle): CanonicalVehicle => deepFreeze({
  id: vehicle.id,
  year: vehicle.year,
  make: vehicle.make,
  model: vehicle.model,
  trim: vehicle.trim,
  ...(vehicle.shortTrim === undefined ? {} : { shortTrim: vehicle.shortTrim }),
  label: vehicle.label,
  source: vehicle.source,
});

export function formatVehicleOptionLabels(vehicles: readonly CanonicalVehicle[]): readonly VehiclePickerOption[] {
  const labelCounts = new Map<string, number>();
  for (const vehicle of vehicles) labelCounts.set(vehicle.label, (labelCounts.get(vehicle.label) ?? 0) + 1);

  const seen = new Map<string, number>();
  const options = vehicles.map((vehicle) => {
    const total = labelCounts.get(vehicle.label) ?? 0;
    const next = (seen.get(vehicle.label) ?? 0) + 1;
    seen.set(vehicle.label, next);
    return deepFreeze({
      vehicle: cloneVehicle(vehicle),
      displayLabel: total > 1 ? `${vehicle.label} (${next} of ${total})` : vehicle.label,
    });
  });

  return deepFreeze(options);
}

export const freezeVehicleForCore = cloneVehicle;
export const freezeCoreValue = deepFreeze;
