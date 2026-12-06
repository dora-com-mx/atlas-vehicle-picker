import { css } from 'lit';

/*
@supported-tokens
--dora-vehicle-picker-color-primary: #155eef
--dora-vehicle-picker-color-primary-text: #ffffff
--dora-vehicle-picker-color-surface: #ffffff
--dora-vehicle-picker-color-surface-raised: #ffffff
--dora-vehicle-picker-color-text: #111827
--dora-vehicle-picker-color-muted: #4b5563
--dora-vehicle-picker-color-error: #b42318
--dora-vehicle-picker-color-border: #9ca3af
--dora-vehicle-picker-font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif
--dora-vehicle-picker-font-size: 16px, clamped to 14px..20px
--dora-vehicle-picker-radius: 10px, clamped to 4px..18px
--dora-vehicle-picker-spacing: 12px, clamped to 8px..20px
--dora-vehicle-picker-shadow: 0 12px 24px rgb(17 24 39 / 14%)
--dora-vehicle-picker-focus-ring-color: #1d4ed8
--dora-vehicle-picker-focus-ring-width: 3px, clamped to 2px..6px
--dora-vehicle-picker-active-option-background: #e0ecff
--dora-vehicle-picker-active-option-text: #111827
--dora-vehicle-picker-max-list-height: 16rem, clamped to 132px..70vh

@protected-sizing
The host can change colors, typography, radius, spacing, shadow, focus color/width, active option colors, and maximum list height through the supported tokens above. Size-affecting tokens are clamped. Input block-size is a rendered floor of max(48px, ...), and buttons/options keep at least 44 CSS px. Structural display, slots, global selectors, and document style injection are not part of the theming surface.
*/
export const vehiclePickerStyles = css`
  /*
  @supported-tokens
  --dora-vehicle-picker-color-primary: #155eef
  --dora-vehicle-picker-color-primary-text: #ffffff
  --dora-vehicle-picker-color-surface: #ffffff
  --dora-vehicle-picker-color-surface-raised: #ffffff
  --dora-vehicle-picker-color-text: #111827
  --dora-vehicle-picker-color-muted: #4b5563
  --dora-vehicle-picker-color-error: #b42318
  --dora-vehicle-picker-color-border: #9ca3af
  --dora-vehicle-picker-font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif
  --dora-vehicle-picker-font-size: 16px, clamped to 14px..20px
  --dora-vehicle-picker-radius: 10px, clamped to 4px..18px
  --dora-vehicle-picker-spacing: 12px, clamped to 8px..20px
  --dora-vehicle-picker-shadow: 0 12px 24px rgb(17 24 39 / 14%)
  --dora-vehicle-picker-focus-ring-color: #1d4ed8
  --dora-vehicle-picker-focus-ring-width: 3px, clamped to 2px..6px
  --dora-vehicle-picker-active-option-background: #e0ecff
  --dora-vehicle-picker-active-option-text: #111827
  --dora-vehicle-picker-max-list-height: 16rem, clamped to 132px..70vh

  @protected-sizing
  The host can change colors, typography, radius, spacing, shadow, focus color/width, active option colors, and maximum list height through the supported tokens above. Size-affecting tokens are clamped. Input block-size is a rendered floor of max(48px, ...), and buttons/options keep at least 44 CSS px. Structural display, slots, global selectors, and document style injection are not part of the theming surface.
  */
  :host {
    --_primary: var(--dora-vehicle-picker-color-primary, #155eef);
    --_primary-text: var(--dora-vehicle-picker-color-primary-text, #ffffff);
    --_surface: var(--dora-vehicle-picker-color-surface, #ffffff);
    --_surface-raised: var(--dora-vehicle-picker-color-surface-raised, #ffffff);
    --_text: var(--dora-vehicle-picker-color-text, #111827);
    --_muted: var(--dora-vehicle-picker-color-muted, #4b5563);
    --_error: var(--dora-vehicle-picker-color-error, #b42318);
    --_border: var(--dora-vehicle-picker-color-border, #9ca3af);
    --_font-family: var(--dora-vehicle-picker-font-family, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif);
    --_shadow: var(--dora-vehicle-picker-shadow, 0 12px 24px rgb(17 24 39 / 14%));
    --_active-bg: var(--dora-vehicle-picker-active-option-background, #e0ecff);
    --_active-text: var(--dora-vehicle-picker-active-option-text, #111827);
    --_focus-color: var(--dora-vehicle-picker-focus-ring-color, #1d4ed8);
    --_space: clamp(8px, var(--dora-vehicle-picker-spacing, 12px), 20px);
    --_radius: clamp(4px, var(--dora-vehicle-picker-radius, 10px), 18px);
    --_focus-width: clamp(2px, var(--dora-vehicle-picker-focus-ring-width, 3px), 6px);
    --_list-max-height: clamp(132px, var(--dora-vehicle-picker-max-list-height, 16rem), 70vh);

    box-sizing: border-box;
    display: block;
    inline-size: 100%;
    max-inline-size: 100%;
    color: var(--_text);
    font-family: var(--_font-family);
    font-size: clamp(14px, var(--dora-vehicle-picker-font-size, 16px), 20px);
    line-height: 1.45;
  }

  :host([hidden]) {
    display: none;
  }

  label {
    display: block;
    color: var(--_text);
    font-weight: 650;
    margin-block-end: max(4px, calc(var(--_space) * 0.5));
  }

  .vehicle-picker {
    box-sizing: border-box;
    position: relative;
    display: block;
    inline-size: 100%;
    max-inline-size: 100%;
  }

  input,
  button,
  [role='option'] {
    font: inherit;
  }

  input {
    box-sizing: border-box;
    inline-size: 100%;
    min-inline-size: 0;
    block-size: max(48px, calc(1.45em + (var(--_space) * 1.6) + 2px));
    padding-block: calc(var(--_space) * 0.55);
    padding-inline: calc(var(--_space) * 0.75) max(52px, calc(var(--_space) * 4.25));
    border: 1px solid var(--_border);
    border-radius: var(--_radius);
    background: var(--_surface);
    color: var(--_text);
    caret-color: currentColor;
    transition: border-color 140ms ease, box-shadow 140ms ease, background-color 140ms ease;
  }

  input::placeholder {
    color: var(--_muted);
    opacity: 1;
  }

  input:disabled {
    opacity: 0.65;
    cursor: not-allowed;
    background: color-mix(in srgb, var(--_surface) 82%, var(--_border));
  }

  button {
    box-sizing: border-box;
    block-size: max(44px, calc(1.45em + (var(--_space) * 1.3) + 2px));
    min-inline-size: 44px;
    padding-block: calc(var(--_space) * 0.45);
    padding-inline: calc(var(--_space) * 0.85);
    border: 1px solid var(--_border);
    border-radius: var(--_radius);
    background: var(--_surface-raised);
    color: var(--_text);
    cursor: pointer;
    touch-action: manipulation;
    transition: border-color 140ms ease, box-shadow 140ms ease, background-color 140ms ease, color 140ms ease;
  }

  button[data-action='clear'] {
    position: absolute;
    inset-block-start: 50%;
    inset-inline-end: 2px;
    transform: translateY(-50%);
    inline-size: 44px;
    block-size: 44px;
    padding: 0;
    border-color: transparent;
    background: transparent;
    color: var(--_muted);
    font-size: 1.45em;
    line-height: 1;
  }

  button[data-action='clear']:hover:not(:disabled) {
    border-color: transparent;
    background: color-mix(in srgb, var(--_surface) 80%, var(--_border));
  }

  button:hover:not(:disabled) {
    border-color: currentColor;
  }

  button:disabled {
    opacity: 0.55;
    cursor: not-allowed;
    filter: grayscale(0.2);
  }

  :focus-visible {
    outline: var(--_focus-width) solid var(--_focus-color);
    outline-offset: max(2px, calc(var(--_focus-width) * 0.75));
  }

  [data-role='status'] {
    color: var(--_muted);
    margin-block: calc(var(--_space) * 0.65) 0;
    overflow-wrap: anywhere;
  }

  [data-role='status'][data-state='error'] {
    color: var(--_error);
  }

  [data-action='retry'] {
    margin-block-start: calc(var(--_space) * 0.5);
  }

  [role='listbox'] {
    box-sizing: border-box;
    inline-size: 100%;
    max-inline-size: 100%;
    max-block-size: var(--_list-max-height);
    overflow-y: auto;
    overflow-x: hidden;
    overscroll-behavior: contain;
    touch-action: pan-y;
    -webkit-overflow-scrolling: touch;
    scrollbar-gutter: stable;
    margin: calc(var(--_space) * 0.65) 0 0;
    padding: max(4px, calc(var(--_space) * 0.4));
    border: 1px solid var(--_border);
    border-radius: var(--_radius);
    background: var(--_surface-raised);
    color: var(--_text);
    box-shadow: var(--_shadow);
    list-style: none;
  }

  [role='listbox'][hidden] {
    display: none;
  }

  [role='option'] {
    box-sizing: border-box;
    min-block-size: 44px;
    display: flex;
    align-items: center;
    inline-size: 100%;
    max-inline-size: 100%;
    padding-block: calc(var(--_space) * 0.55);
    padding-inline: calc(var(--_space) * 0.7);
    border: 1px solid transparent;
    border-radius: max(3px, calc(var(--_radius) * 0.75));
    color: var(--_text);
    cursor: pointer;
    overflow-wrap: anywhere;
    word-break: normal;
    white-space: normal;
  }

  [role='option'][aria-selected='true'] {
    border-color: currentColor;
    background: var(--_active-bg);
    color: var(--_active-text);
    text-decoration: underline;
    text-decoration-thickness: 0.12em;
    text-underline-offset: 0.18em;
  }


  @media (forced-colors: active) {
    :host {
      --dora-vehicle-picker-color-primary: Highlight;
      --dora-vehicle-picker-color-primary-text: HighlightText;
      --dora-vehicle-picker-color-surface: Canvas;
      --dora-vehicle-picker-color-surface-raised: Canvas;
      --dora-vehicle-picker-color-text: CanvasText;
      --dora-vehicle-picker-color-muted: CanvasText;
      --dora-vehicle-picker-color-error: Mark;
      --dora-vehicle-picker-color-border: ButtonBorder;
      --dora-vehicle-picker-focus-ring-color: Highlight;
      --dora-vehicle-picker-active-option-background: Highlight;
      --dora-vehicle-picker-active-option-text: HighlightText;
    }

    input,
    button,
    [role='listbox'],
    [role='option'] {
      border-color: currentColor;
      box-shadow: none;
    }

    button[data-action='clear']:not(:disabled) {
      forced-color-adjust: none;
      border-color: ButtonBorder;
      background: ButtonFace;
      color: ButtonText;
    }

    [role='option'][aria-selected='true'] {
      forced-color-adjust: none;
      background: Highlight;
      color: HighlightText;
      border-color: Highlight;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    :host,
    input,
    button,
    [role='listbox'],
    [role='option'] {
      transition-duration: 0.01ms;
      animation-duration: 0.01ms;
      animation-iteration-count: 1;
      scroll-behavior: auto;
    }
  }
`;
