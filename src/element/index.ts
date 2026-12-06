export { DoraVehiclePickerElement } from './dora-vehicle-picker.js';
export { registerDoraVehiclePicker } from './register.js';
export type {
  VehiclePickerActionLabels,
  VehiclePickerLocalization,
  VehiclePickerStatusMessages,
  VehiclePickerValidationMessages,
} from './messages.js';
export {
  VEHICLE_PICKER_EVENT_VERSION,
  makePickerEvent,
} from './events.js';
export type {
  DoraVehiclePickerEventMap,
  DoraVehiclePickerEventName,
  VehicleClearedEventDetail,
  VehicleErrorEventDetail,
  VehicleQueryChangeEventDetail,
  VehicleSelectedEventDetail,
} from './events.js';

declare global {
  interface HTMLElementTagNameMap {
    'dora-vehicle-picker': import('./dora-vehicle-picker.js').DoraVehiclePickerElement;
  }
}
