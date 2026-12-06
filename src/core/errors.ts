export const ERROR_CODES = Object.freeze([
  'invalid_configuration',
  'invalid_query',
  'search_unavailable',
  'invalid_response',
  'selection_stale',
  'selection_mismatch',
  'no_results',
  'aborted',
] as const);

export type VehiclePickerErrorCode = (typeof ERROR_CODES)[number];

export interface VehiclePickerErrorDetails {
  readonly code: VehiclePickerErrorCode;
  readonly message: string;
  readonly retryable: boolean;
  readonly status?: number;
  readonly correlationId?: string;
}

export class VehiclePickerError extends Error implements VehiclePickerErrorDetails {
  readonly code: VehiclePickerErrorCode;
  readonly retryable: boolean;
  readonly status?: number;
  readonly correlationId?: string;

  constructor(message: string, details: Omit<VehiclePickerErrorDetails, 'message'>) {
    super(message);
    this.name = 'VehiclePickerError';
    this.code = details.code;
    this.retryable = details.retryable;
    if (details.status !== undefined) this.status = details.status;
    if (details.correlationId !== undefined) this.correlationId = details.correlationId;
    Object.freeze(this);
  }

  toJSON(): VehiclePickerErrorDetails {
    return Object.freeze({
      code: this.code,
      message: this.message,
      retryable: this.retryable,
      ...(this.status === undefined ? {} : { status: this.status }),
      ...(this.correlationId === undefined ? {} : { correlationId: this.correlationId }),
    });
  }
}

export function isVehiclePickerError(value: unknown): value is VehiclePickerError {
  return value instanceof VehiclePickerError;
}
