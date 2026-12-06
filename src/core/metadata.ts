export const SDK_VERSION = '2.0.4-rc.0' as const;
export const EVENT_SCHEMA_VERSION = 1 as const;
export const FORM_SCHEMA_VERSION = 1 as const;
export const INSTRUMENTATION_SCHEMA_VERSION = 1 as const;

export const SDK_CAPABILITIES = Object.freeze({
  customElement: true,
  formAssociated: true,
  instrumentation: true,
  doraTransportInstrumentation: true,
  reactInstrumentation: false,
  compatInstrumentation: false,
} as const);
