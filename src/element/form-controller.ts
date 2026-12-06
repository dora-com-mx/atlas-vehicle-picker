import type { ReactiveController, ReactiveControllerHost } from 'lit';
import type { VehicleIdentity, VehiclePickerState } from '../core/index.js';
import { parseVehicleIdentity } from '../schemas/index.js';
import type { DoraVehiclePickerElement } from './dora-vehicle-picker.js';
import { validationMessageFor } from './messages.js';

export const VEHICLE_PICKER_FORM_VALUE_VERSION = 1 as const;
const OWNED_HIDDEN_ATTRIBUTE = 'data-dora-vehicle-picker-owned';

type FormHost = DoraVehiclePickerElement & ReactiveControllerHost;

type ValidityFlags = Partial<Pick<ValidityState, 'valueMissing' | 'customError'>>;

const VALID_VALIDITY = Object.freeze({
  valueMissing: false,
  typeMismatch: false,
  patternMismatch: false,
  tooLong: false,
  tooShort: false,
  rangeUnderflow: false,
  rangeOverflow: false,
  stepMismatch: false,
  badInput: false,
  customError: false,
  valid: true,
}) as ValidityState;

const makeValidity = (flags: ValidityFlags): ValidityState => Object.freeze({
  valueMissing: flags.valueMissing === true,
  typeMismatch: false,
  patternMismatch: false,
  tooLong: false,
  tooShort: false,
  rangeUnderflow: false,
  rangeOverflow: false,
  stepMismatch: false,
  badInput: false,
  customError: flags.customError === true,
  valid: flags.valueMissing !== true && flags.customError !== true,
}) as ValidityState;

export const serializeVehicleFormValue = (value: VehicleIdentity): string => JSON.stringify({
  version: VEHICLE_PICKER_FORM_VALUE_VERSION,
  value: {
    id: value.id,
    year: value.year,
    make: value.make,
    model: value.model,
  },
});

export const parseVehicleFormValue = (state: unknown): VehicleIdentity | null => {
  if (typeof state !== 'string') return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(state);
  } catch {
    return null;
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const record = parsed as Record<string, unknown>;
  const keys = Object.keys(record);
  if (keys.length !== 2 || !keys.includes('version') || !keys.includes('value')) return null;
  if (record['version'] !== VEHICLE_PICKER_FORM_VALUE_VERSION) return null;
  try {
    return parseVehicleIdentity(record['value']);
  } catch {
    return null;
  }
};

const getAttachInternals = (host: HTMLElement): (() => ElementInternals) | undefined => {
  const candidate = (host as HTMLElement & { attachInternals?: unknown }).attachInternals;
  return typeof candidate === 'function' ? candidate.bind(host) as () => ElementInternals : undefined;
};

export class DoraVehiclePickerFormController implements ReactiveController {
  private readonly internals: ElementInternals | undefined;
  private hiddenInput: HTMLInputElement | undefined;
  private fallbackValidity: ValidityState = VALID_VALIDITY;
  private fallbackValidationMessage = '';
  private restoreFailed = false;
  private authoritativeHydrationPending = false;
  private authoritativeHydrationFailed = false;
  private resetForm: HTMLFormElement | null = null;
  private movementObserver: MutationObserver | undefined;
  private readonly handleFormReset = (): void => {
    this.host.formResetCallback();
  };
  private readonly handleFormSubmit = (event: SubmitEvent): void => {
    if (!this.internals && !this.checkValidity()) event.preventDefault();
  };

  constructor(
    private readonly host: FormHost,
    private readonly getState: () => VehiclePickerState,
  ) {
    host.addController(this);
    this.internals = getAttachInternals(host)?.();
  }

  get form(): HTMLFormElement | null { return this.internals?.form ?? this.hiddenInput?.form ?? this.nearestForm(); }
  get validity(): ValidityState { return this.internals?.validity ?? this.fallbackValidity; }
  get validationMessage(): string { return this.internals?.validationMessage ?? this.fallbackValidationMessage; }
  get willValidate(): boolean { return this.internals?.willValidate ?? !this.host.disabled; }

  hostConnected(): void {
    const MutationObserverConstructor = this.host.ownerDocument.defaultView?.MutationObserver ?? globalThis.MutationObserver;
    this.movementObserver = typeof MutationObserverConstructor === 'function'
      ? new MutationObserverConstructor(() => {
        if (this.host.isConnected && this.hiddenInput?.parentNode !== this.host.parentNode) this.sync();
      })
      : undefined;
    this.movementObserver?.observe(this.host.ownerDocument, { childList: true, subtree: true });
    this.sync();
  }
  hostDisconnected(): void {
    this.removeHiddenInput();
    this.setResetForm(null);
    this.movementObserver?.disconnect();
  }
  hostUpdated(): void { this.sync(); }

  sync(): void {
    const canonicalValue = this.canonicalValue();
    const state = this.getState();
    if (canonicalValue !== null) {
      this.restoreFailed = false;
      this.authoritativeHydrationPending = false;
      this.authoritativeHydrationFailed = false;
    } else if (this.authoritativeHydrationPending && state.status === 'error') {
      this.authoritativeHydrationPending = false;
      this.authoritativeHydrationFailed = true;
    }
    const nextValue = this.host.name === '' ? null : canonicalValue;
    const validity = this.nextValidity(canonicalValue, state);
    const message = this.messageFor(validity);

    if (this.internals) {
      this.removeHiddenInput();
      this.setResetForm(this.form);
      this.internals.setFormValue(this.host.disabled ? null : nextValue, this.host.disabled ? null : nextValue);
      if (validity.valid) this.internals.setValidity({});
      else this.internals.setValidity(this.validityInit(validity), message);
    } else {
      this.fallbackValidity = validity;
      this.fallbackValidationMessage = message;
      this.setResetForm(this.nearestForm());
      this.syncHiddenInput(nextValue);
    }
  }

  checkValidity(): boolean {
    this.sync();
    if (this.internals) return this.internals.checkValidity();
    if (!this.fallbackValidity.valid) {
      this.host.dispatchEvent(new Event('invalid', { cancelable: true }));
      return false;
    }
    return true;
  }

  reportValidity(): boolean {
    this.sync();
    if (this.internals) return this.internals.reportValidity();
    const valid = this.checkValidity();
    if (!valid) this.host.focus({ preventScroll: true });
    return valid;
  }

  reset(): void {
    this.restoreFailed = false;
    this.authoritativeHydrationPending = false;
    this.authoritativeHydrationFailed = false;
    this.sync();
  }

  beginHydration(): void {
    this.restoreFailed = false;
    this.authoritativeHydrationPending = true;
    this.authoritativeHydrationFailed = false;
  }

  restore(state: unknown): void {
    const identity = parseVehicleFormValue(state);
    if (!identity) {
      this.host.clear();
      this.restoreFailed = true;
      this.sync();
      return;
    }
    this.restoreFailed = false;
    void this.host.hydrate(identity);
    this.sync();
  }

  private canonicalValue(): string | null {
    if (this.host.disabled || this.host.selection === null || this.host.value === null) return null;
    return serializeVehicleFormValue(this.host.value);
  }

  private nextValidity(value: string | null, state: VehiclePickerState): ValidityState {
    if (this.host.disabled) return VALID_VALIDITY;
    if (value !== null) return VALID_VALIDITY;
    const failedAuthoritativeWork = this.restoreFailed
      || this.authoritativeHydrationFailed
      || (this.authoritativeHydrationPending && this.host.adapter === undefined)
      || (this.host.required && state.status === 'error');
    if (failedAuthoritativeWork) return makeValidity({ customError: true });
    if (this.host.required) return makeValidity({ valueMissing: true });
    return VALID_VALIDITY;
  }

  private messageFor(validity: ValidityState): string {
    if (validity.customError) return validationMessageFor(this.host.localization, 'invalidSelection');
    if (validity.valueMissing) return validationMessageFor(this.host.localization, 'valueMissing');
    return '';
  }

  private validityInit(validity: ValidityState): ValidityStateFlags {
    return {
      ...(validity.valueMissing ? { valueMissing: true } : {}),
      ...(validity.customError ? { customError: true } : {}),
    };
  }

  private syncHiddenInput(value: string | null): void {
    const shouldSubmit = !this.host.disabled && this.host.name !== '' && value !== null && this.host.isConnected;
    if (!shouldSubmit) {
      this.removeHiddenInput();
      return;
    }
    const input = this.hiddenInput ?? this.host.ownerDocument.createElement('input');
    input.type = 'hidden';
    input.setAttribute(OWNED_HIDDEN_ATTRIBUTE, '');
    input.name = this.host.name;
    input.value = value;
    this.hiddenInput = input;
    this.placeHiddenInput(input);
  }

  private placeHiddenInput(input: HTMLInputElement): void {
    const parent = this.host.parentNode;
    if (!parent) return;
    if (input.parentNode !== parent || input.previousSibling !== this.host) {
      parent.insertBefore(input, this.host.nextSibling);
    }
  }

  private removeHiddenInput(): void {
    this.hiddenInput?.remove();
    this.hiddenInput = undefined;
  }

  private nearestForm(): HTMLFormElement | null {
    return this.host.closest('form');
  }

  private setResetForm(form: HTMLFormElement | null): void {
    if (this.resetForm === form) return;
    this.resetForm?.removeEventListener('reset', this.handleFormReset);
    this.resetForm?.removeEventListener('submit', this.handleFormSubmit);
    this.resetForm = form;
    this.resetForm?.addEventListener('reset', this.handleFormReset);
    if (!this.internals) this.resetForm?.addEventListener('submit', this.handleFormSubmit);
  }
}
