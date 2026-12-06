import { html, LitElement, nothing } from 'lit';
import {
  NOOP_VEHICLE_PICKER_INSTRUMENTATION,
  safeVehiclePickerInstrumentation,
  type CanonicalVehicle,
  type VehicleCatalogAdapter,
  type VehicleIdentity,
  type VehiclePickerInstrumentation,
  type VehiclePickerState,
} from '../core/index.js';
import { DoraVehiclePickerController } from './controller.js';
import { DoraVehiclePickerFormController } from './form-controller.js';
import { actionLabelFor, statusMessageFor, type VehiclePickerLocalization } from './messages.js';
import { vehiclePickerStyles } from './styles.js';
import type { DoraVehiclePickerEventMap } from './events.js';

const DEFAULT_LIMIT = 20;
const DEFAULT_DEBOUNCE_MS = 250;
const DEFAULT_LABEL = 'Vehicle';
const DEFAULT_PLACEHOLDER = 'Search vehicles';
const POINTER_MOVE_THRESHOLD_PX = 8;
const instrumentationSources = new WeakMap<object, VehiclePickerInstrumentation | undefined>();

const nextInstanceId = (() => {
  let next = 0;
  return () => {
    next += 1;
    return next;
  };
})();

const safeIdHash = (value: string): string => {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
};

const randomToken = (): string => {
  const cryptoApi = globalThis.crypto as Crypto | undefined;
  if (typeof cryptoApi?.randomUUID === 'function') return cryptoApi.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36)}`;
};

const clampInteger = (value: unknown, fallback: number, min: number, max: number): number => {
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  return Math.min(max, Math.max(min, Math.round(numeric)));
};

export class DoraVehiclePickerElement extends LitElement {
  static formAssociated = true;
  static override styles = vehiclePickerStyles;

  static override properties = {
    name: { type: String, reflect: true },
    required: { type: Boolean, reflect: true },
    disabled: { type: Boolean, reflect: true },
    limit: { type: Number, reflect: true },
    debounceMs: { type: Number, attribute: 'debounce-ms', reflect: true },
    label: { type: String, reflect: true },
    placeholder: { type: String, reflect: true },
    localization: { attribute: false },
    instrumentation: { attribute: false },
    adapter: { attribute: false },
    value: { attribute: false },
  };

  private readonly picker = new DoraVehiclePickerController(this, () => this.formController.sync());
  private readonly formController = new DoraVehiclePickerFormController(this, () => this.picker.snapshot());
  private readonly instanceId = `dvp-${nextInstanceId().toString(36)}-${safeIdHash(randomToken())}`;
  private activeIndex = -1;
  private activeGeneration: number | undefined;
  private closedGeneration: number | undefined;
  private composing = false;
  private pendingCompositionInputValue: string | null = null;
  private optionPointer: {
    pointerId: number;
    optionId: string;
    generation: number;
    startX: number;
    startY: number;
    moved: boolean;
  } | undefined;
  private _name = '';
  private _required = false;
  private _disabled = false;
  private _limit = DEFAULT_LIMIT;
  private _debounceMs = DEFAULT_DEBOUNCE_MS;
  private _label = DEFAULT_LABEL;
  private _placeholder = DEFAULT_PLACEHOLDER;
  private _localization: VehiclePickerLocalization | undefined;
  private _instrumentation: VehiclePickerInstrumentation = NOOP_VEHICLE_PICKER_INSTRUMENTATION;

  get instrumentation(): VehiclePickerInstrumentation { return this._instrumentation; }
  set instrumentation(value: VehiclePickerInstrumentation | undefined) {
    if (value === instrumentationSources.get(this)) return;
    const old = this._instrumentation;
    const next = safeVehiclePickerInstrumentation(value);
    this.picker.detachInstrumentation();
    instrumentationSources.set(this, value);
    this._instrumentation = next;
    this.requestUpdate('instrumentation', old);
    if (this.isConnected) next.record({ type: 'lifecycle', lifecycle: 'connected' });
  }

  get adapter(): VehicleCatalogAdapter | undefined { return this.picker.adapter; }
  set adapter(next: VehicleCatalogAdapter | undefined) {
    const previous = this.picker.adapter;
    if (previous === next) return;
    this.closePopup();
    this.picker.setAdapter(next);
    this.requestUpdate('adapter', previous);
  }

  get value(): VehicleIdentity | null { return this.picker.value; }
  set value(next: VehicleIdentity | null) {
    this.closePopup();
    if (next !== null) {
      if (this.picker.adoptValue(next)) {
        this.formController.sync();
        return;
      }
      this.formController.beginHydration();
    } else this.formController.reset();
    void this.picker.hydrate(next, 'value');
  }

  get selection(): CanonicalVehicle | null { return this.picker.selection; }
  get form(): HTMLFormElement | null { return this.formController.form; }
  get validity(): ValidityState { return this.formController.validity; }
  get validationMessage(): string { return this.formController.validationMessage; }
  get willValidate(): boolean { return this.formController.willValidate; }

  get name(): string { return this._name; }
  set name(value: string) {
    const old = this._name;
    this._name = value ?? '';
    this.requestUpdate('name', old);
    this.formController.sync();
  }

  get required(): boolean { return this._required; }
  set required(value: boolean) {
    const old = this._required;
    this._required = Boolean(value);
    this.requestUpdate('required', old);
    this.formController.sync();
  }

  get disabled(): boolean { return this._disabled; }
  set disabled(value: boolean) {
    const old = this._disabled;
    this._disabled = Boolean(value);
    if (old !== this._disabled) {
      if (this._disabled) this.closePopup();
      this.picker.setDisabled(this._disabled, old);
    }
    this.requestUpdate('disabled', old);
    this.formController.sync();
  }

  get limit(): number { return this._limit; }
  set limit(value: number) {
    const old = this._limit;
    this._limit = clampInteger(value, DEFAULT_LIMIT, 1, 20);
    this.requestUpdate('limit', old);
  }

  get debounceMs(): number { return this._debounceMs; }
  set debounceMs(value: number) {
    const old = this._debounceMs;
    this._debounceMs = clampInteger(value, DEFAULT_DEBOUNCE_MS, 0, 60_000);
    this.requestUpdate('debounceMs', old);
  }

  get label(): string { return this._label; }
  set label(value: string) {
    const old = this._label;
    this._label = value ?? '';
    this.requestUpdate('label', old);
  }

  get placeholder(): string { return this._placeholder; }
  set placeholder(value: string) {
    const old = this._placeholder;
    this._placeholder = value ?? '';
    this.requestUpdate('placeholder', old);
  }

  get localization(): VehiclePickerLocalization | undefined { return this._localization; }
  set localization(value: VehiclePickerLocalization | undefined) {
    const old = this._localization;
    this._localization = value;
    this.formController.sync();
    this.requestUpdate('localization', old);
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.picker.connectedCallback();
  }

  override disconnectedCallback(): void {
    this.closePopup();
    this.syncClosedInputAttributes();
    this.picker.disconnectedCallback();
    super.disconnectedCallback();
  }

  override updated(): void {
    this.formController.sync();
  }

  search(query = ''): Promise<void> {
    this.closePopup();
    return this.picker.search(query);
  }

  hydrate(value: VehicleIdentity | null = this.value): Promise<void> {
    this.closePopup();
    if (value !== null) this.formController.beginHydration();
    else this.formController.reset();
    return this.picker.hydrate(value);
  }

  clear(): void {
    this.closePopup();
    this.picker.clear();
    this.formController.reset();
  }

  checkValidity(): boolean { return this.formController.checkValidity(); }
  reportValidity(): boolean { return this.formController.reportValidity(); }

  formResetCallback(): void {
    this.closePopup();
    this.picker.clear('reset');
    this.formController.reset();
  }

  formDisabledCallback(disabled: boolean): void {
    this.disabled = disabled;
  }

  formStateRestoreCallback(state: unknown): void {
    this.closePopup();
    this.formController.restore(state);
  }

  override focus(options?: FocusOptions): void {
    const input = this.renderRoot.querySelector<HTMLInputElement>(`#${this.inputId}`);
    input?.focus(options);
  }

  override render() {
    const state = this.picker.snapshot();
    this.reconcileActiveOption(state);
    const message = statusMessageFor(state, this.localization);
    const query = state.query;
    const canClear = !this.disabled && (query.length > 0 || this.selection !== null || this.value !== null);
    const canRetry = state.status === 'error' && state.error.retryable && !this.disabled;
    const expanded = this.popupOpen(state);
    const activeOptionId = this.activeOptionId(state);
    const invalid = !this.validity.valid;
    const validationMessage = this.validationMessage;
    const describedBy = invalid ? `${this.statusId} ${this.validationId}` : this.statusId;

    return html`
      <label id=${this.labelId} for=${this.inputId}>${this.label}</label>
      <div class="vehicle-picker" data-ui-state=${this.stateName(state)}>
        <input
          id=${this.inputId}
          .value=${this.picker.inputValue()}
          name=${this.name || nothing}
          ?required=${this.required}
          ?disabled=${this.disabled}
          placeholder=${this.placeholder}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded=${expanded ? 'true' : 'false'}
          aria-controls=${this.listboxId}
          aria-describedby=${describedBy}
          aria-invalid=${invalid ? 'true' : 'false'}
          aria-errormessage=${invalid ? this.validationId : nothing}
          aria-activedescendant=${activeOptionId ?? nothing}
          @input=${this.handleInput}
          @keydown=${this.handleKeyDown}
          @compositionstart=${this.handleCompositionStart}
          @compositionend=${this.handleCompositionEnd}
        />
        ${canClear ? html`
          <button
            type="button"
            data-action="clear"
            aria-label=${actionLabelFor(this.localization, 'clear')}
            title=${actionLabelFor(this.localization, 'clear')}
            @click=${this.handleClearClick}
          >×</button>
        ` : nothing}
      </div>
      ${this.renderStatus(state, message, canRetry)}
      ${invalid ? html`<p id=${this.validationId} data-role="validation" role="alert">${validationMessage}</p>` : nothing}
      ${this.renderVehicleOptions(state)}
    `;
  }

  private renderStatus(state: VehiclePickerState, message: string, canRetry: boolean) {
    return html`
      <p id=${this.statusId} data-role="status" data-state=${this.stateName(state)} role="status" aria-live="polite" aria-atomic="true">${message}</p>
      ${canRetry ? html`<button type="button" data-action="retry" @click=${this.handleRetryClick}>${actionLabelFor(this.localization, 'retry')}</button>` : nothing}
    `;
  }

  private renderVehicleOptions(state: VehiclePickerState) {
    const open = this.popupOpen(state);
    const options = state.status === 'results' ? state.options : [];
    return html`
      <ul id=${this.listboxId} role="listbox" aria-labelledby=${this.labelId} ?hidden=${!open}>
        ${options.map((option, index) => html`
          <li
            id=${this.optionId(option.vehicle.id, index)}
            role="option"
            aria-selected=${this.activeIndex === index ? 'true' : 'false'}
            data-option-index=${index}
            data-option-id=${option.vehicle.id}
            @pointerdown=${this.handleOptionPointerDown}
            @pointermove=${this.handleOptionPointerMove}
            @pointercancel=${this.handleOptionPointerCancel}
            @click=${(event: MouseEvent) => this.handleOptionClick(event, index)}
          >${option.displayLabel}</li>
        `)}
      </ul>
    `;
  }

  private stateName(state: VehiclePickerState): string {
    if (state.status === 'idle' && state.query.length > 0) return 'typing';
    if (state.status === 'results' && state.options.length === 0) return 'no-results';
    return state.status;
  }

  private handleInput(event: Event): void {
    if (this.composing || (event instanceof InputEvent && event.isComposing)) {
      this.closePopup();
      return;
    }
    const value = (event.currentTarget as HTMLInputElement).value;
    if (this.pendingCompositionInputValue !== null) {
      const duplicatesCompositionEnd = value === this.pendingCompositionInputValue;
      this.pendingCompositionInputValue = null;
      if (duplicatesCompositionEnd) return;
    }
    this.closePopup();
    this.picker.handleInput(value);
  }

  private handleClearClick(): void { this.clear(); }
  private handleRetryClick(): void { this.picker.retry(); }

  private handleCompositionStart(): void {
    this.composing = true;
    this.pendingCompositionInputValue = null;
    this.closePopup();
  }

  private handleCompositionEnd(event: CompositionEvent): void {
    this.composing = false;
    const value = (event.currentTarget as HTMLInputElement).value;
    this.pendingCompositionInputValue = value;
    this.closePopup();
    this.picker.handleInput(value);
  }

  private handleKeyDown(event: KeyboardEvent): void {
    if (this.disabled) return;
    if (event.isComposing || this.composing) return;
    const state = this.picker.snapshot();
    switch (event.key) {
      case 'ArrowDown':
        if (this.moveActive(state, 1)) event.preventDefault();
        break;
      case 'ArrowUp':
        if (this.moveActive(state, -1)) event.preventDefault();
        break;
      case 'Home':
        if (this.popupOpen(state)) {
          this.setActiveIndex(state, 0);
          event.preventDefault();
        }
        break;
      case 'End':
        if (this.popupOpen(state)) {
          this.setActiveIndex(state, state.options.length - 1);
          event.preventDefault();
        }
        break;
      case 'Enter':
        if (this.popupOpen(state) && this.activeIndex >= 0 && this.activeIndex < state.options.length) {
          event.preventDefault();
          this.commitOptionAt(this.activeIndex, true);
        }
        break;
      case 'Escape':
        if (this.popupOpen(state)) {
          event.preventDefault();
          this.closePopup(state);
          this.requestUpdate();
        }
        break;
      case 'Tab':
        if (this.popupOpen(state)) {
          this.closePopup(state);
          this.requestUpdate();
        }
        break;
      default:
        break;
    }
  }

  private handleOptionPointerDown(event: PointerEvent): void {
    const optionId = (event.currentTarget as HTMLElement).dataset['optionId'];
    const state = this.picker.snapshot();
    if (!optionId || state.status !== 'results') {
      this.optionPointer = undefined;
      return;
    }
    this.optionPointer = {
      pointerId: event.pointerId,
      optionId,
      generation: state.generation,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
    };
  }

  private handleOptionPointerMove(event: PointerEvent): void {
    if (!this.optionPointer || this.optionPointer.pointerId !== event.pointerId) return;
    if (Math.hypot(event.clientX - this.optionPointer.startX, event.clientY - this.optionPointer.startY) > POINTER_MOVE_THRESHOLD_PX) {
      this.optionPointer.moved = true;
    }
  }

  private handleOptionPointerCancel(event: PointerEvent): void {
    if (this.optionPointer?.pointerId === event.pointerId) this.optionPointer = undefined;
  }

  private handleOptionClick(event: MouseEvent, index: number): void {
    const state = this.picker.snapshot();
    const optionId = (event.currentTarget as HTMLElement).dataset['optionId'];
    const pointer = this.optionPointer;
    const moved = pointer?.moved === true;
    const stalePointer = pointer !== undefined && (
      state.status !== 'results'
      || pointer.generation !== state.generation
      || pointer.optionId !== optionId
    );
    this.optionPointer = undefined;
    if (!optionId || moved || stalePointer) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    this.commitOptionAt(index, true, optionId);
  }

  private commitOptionAt(index: number, refocus: boolean, expectedOptionId?: string): void {
    const state = this.picker.snapshot();
    if (state.status !== 'results' || index < 0 || index >= state.options.length) return;
    const option = state.options[index]!;
    if (expectedOptionId !== undefined && option.vehicle.id !== expectedOptionId) return;
    this.closePopup(state);
    this.picker.selectById(option.vehicle.id);
    if (refocus) queueMicrotask(() => this.focus({ preventScroll: true }));
  }

  private moveActive(state: VehiclePickerState, step: 1 | -1): boolean {
    if (!this.popupOpen(state)) return false;
    const count = state.options.length;
    const next = this.activeIndex < 0
      ? (step > 0 ? 0 : count - 1)
      : (this.activeIndex + step + count) % count;
    this.setActiveIndex(state, next);
    return true;
  }

  private setActiveIndex(state: Extract<VehiclePickerState, { status: 'results' }>, index: number): void {
    if (state.options.length === 0) return;
    this.closedGeneration = undefined;
    this.activeGeneration = state.generation;
    this.activeIndex = Math.min(state.options.length - 1, Math.max(0, index));
    this.requestUpdate();
  }

  private closePopup(state = this.picker.snapshot()): void {
    this.closedGeneration = state.generation;
    this.activeGeneration = state.generation;
    this.activeIndex = -1;
  }

  private reconcileActiveOption(state: VehiclePickerState): void {
    if (this.activeGeneration !== state.generation) {
      this.activeGeneration = state.generation;
      this.activeIndex = -1;
      return;
    }
    if (state.status !== 'results' || this.disabled || this.closedGeneration === state.generation) {
      this.activeIndex = -1;
      return;
    }
    if (this.activeIndex >= state.options.length) this.activeIndex = -1;
  }

  private popupOpen(state: VehiclePickerState): state is Extract<VehiclePickerState, { status: 'results' }> {
    return state.status === 'results'
      && state.options.length > 0
      && !this.disabled
      && this.closedGeneration !== state.generation;
  }

  private activeOptionId(state: VehiclePickerState): string | undefined {
    if (!this.popupOpen(state) || this.activeIndex < 0 || this.activeIndex >= state.options.length) return undefined;
    return this.optionId(state.options[this.activeIndex]!.vehicle.id, this.activeIndex);
  }

  private optionId(id: string, index: number): string {
    return `${this.instanceId}-option-${index.toString(36)}-${safeIdHash(id)}`;
  }

  private syncClosedInputAttributes(): void {
    const input = this.renderRoot.querySelector<HTMLInputElement>(`#${this.inputId}`);
    input?.setAttribute('aria-expanded', 'false');
    input?.removeAttribute('aria-activedescendant');
  }

  private get inputId(): string { return `${this.instanceId}-input`; }
  private get labelId(): string { return `${this.instanceId}-label`; }
  private get statusId(): string { return `${this.instanceId}-status`; }
  private get validationId(): string { return `${this.instanceId}-validation`; }
  private get listboxId(): string { return `${this.instanceId}-listbox`; }

  override addEventListener<K extends keyof DoraVehiclePickerEventMap>(
    type: K,
    listener: (this: DoraVehiclePickerElement, ev: DoraVehiclePickerEventMap[K]) => unknown,
    options?: boolean | AddEventListenerOptions,
  ): void;
  override addEventListener(type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions): void;
  override addEventListener(type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions): void {
    (super.addEventListener as (type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions) => void).call(this, type, listener, options);
  }

  override removeEventListener<K extends keyof DoraVehiclePickerEventMap>(
    type: K,
    listener: (this: DoraVehiclePickerElement, ev: DoraVehiclePickerEventMap[K]) => unknown,
    options?: boolean | EventListenerOptions,
  ): void;
  override removeEventListener(type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | EventListenerOptions): void;
  override removeEventListener(type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | EventListenerOptions): void {
    (super.removeEventListener as (type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | EventListenerOptions) => void).call(this, type, listener, options);
  }
}

export type { DoraVehiclePickerEventMap } from './events.js';
