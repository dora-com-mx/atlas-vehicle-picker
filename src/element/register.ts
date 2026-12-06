import { DoraVehiclePickerElement } from './dora-vehicle-picker.js';

const CUSTOM_ELEMENT_NAME_PATTERN = /^[a-z][.0-9_a-z-]*-[.0-9_a-z-]*$/;
const registeredConstructors = new Map<string, CustomElementConstructor>();

export function registerDoraVehiclePicker(tagName = 'dora-vehicle-picker'): typeof DoraVehiclePickerElement {
  if (!CUSTOM_ELEMENT_NAME_PATTERN.test(tagName)) {
    throw new TypeError(`Invalid custom element name: ${tagName}`);
  }

  const existing = customElements.get(tagName);
  const registered = registeredConstructors.get(tagName);
  if (existing !== undefined) {
    if (registered !== undefined && existing === registered) return DoraVehiclePickerElement;
    throw new DOMException(`Custom element name is already registered: ${tagName}`, 'NotSupportedError');
  }

  const constructor = tagName === 'dora-vehicle-picker'
    ? DoraVehiclePickerElement
    : class RegisteredDoraVehiclePickerElement extends DoraVehiclePickerElement {};
  customElements.define(tagName, constructor);
  registeredConstructors.set(tagName, constructor);
  return DoraVehiclePickerElement;
}
