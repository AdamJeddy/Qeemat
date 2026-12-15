// @ts-nocheck -- Web implementation alias for react-native.
import { Alert as WebAlert, StyleSheet as RNWStyleSheet } from 'react-native-web';
export * from 'react-native-web';

// React Native's StyleSheet exposes absoluteFillObject; react-native-web only
// exposes the registered absoluteFill style. The app spreads absoluteFillObject
// for overlays and chart labels, so without this every overlay falls into the
// normal document flow instead of covering its parent.
export const StyleSheet = {
  ...RNWStyleSheet,
  absoluteFillObject: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0
  }
};

type BrowserAlertButton = {
  text?: string;
  style?: 'default' | 'cancel' | 'destructive';
  onPress?: () => void | Promise<void>;
};

type BrowserAlertOptions = {
  cancelable?: boolean;
  onDismiss?: () => void;
};

let alertSequence = 0;

/**
 * React Native Web's Alert is a no-op, which silently drops confirmation
 * callbacks (remove product, delete all data, post-save navigation). Render a
 * small accessible browser dialog and invoke the selected button callback.
 */
function showBrowserAlert(
  title: string,
  message?: string,
  buttons?: BrowserAlertButton[],
  options?: BrowserAlertOptions
): void {
  if (typeof document === 'undefined') {
    WebAlert?.alert?.(title, message, buttons, options);
    return;
  }
  const choices = Array.isArray(buttons) && buttons.length > 0 ? buttons : [{ text: 'OK', style: 'default' as const }];
  const titleId = `qeemat-alert-title-${++alertSequence}`;
  const messageId = `qeemat-alert-message-${alertSequence}`;
  const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const cancelable = options?.cancelable !== false;
  const overlay = document.createElement('div');
  overlay.style.cssText = [
    'position:fixed', 'inset:0', 'z-index:2147483647', 'display:flex', 'align-items:center',
    'justify-content:center', 'padding:24px', 'background:rgba(15,23,42,0.55)',
    'box-sizing:border-box', 'font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif'
  ].join(';');
  overlay.setAttribute('data-qeemat-alert', 'true');

  const card = document.createElement('div');
  card.setAttribute('role', 'alertdialog');
  card.setAttribute('aria-modal', 'true');
  card.setAttribute('aria-labelledby', titleId);
  if (message) {
    card.setAttribute('aria-describedby', messageId);
  }
  card.style.cssText = [
    'width:100%', 'max-width:360px', 'background:#ffffff', 'border-radius:16px', 'padding:20px',
    'box-shadow:0 20px 50px rgba(15,23,42,0.3)', 'box-sizing:border-box', 'color:#14213d'
  ].join(';');

  const titleNode = document.createElement('h2');
  titleNode.id = titleId;
  titleNode.textContent = title;
  titleNode.style.cssText = 'margin:0;font-size:18px;line-height:24px;font-weight:700;color:#14213d;';
  card.appendChild(titleNode);

  if (message) {
    const messageNode = document.createElement('p');
    messageNode.id = messageId;
    messageNode.textContent = message;
    messageNode.style.cssText = 'margin:10px 0 0;font-size:14px;line-height:20px;color:#475569;white-space:pre-line;';
    card.appendChild(messageNode);
  }

  let closed = false;
  const close = (button?: BrowserAlertButton) => {
    if (closed) {
      return;
    }
    closed = true;
    document.removeEventListener('keydown', onKeyDown, true);
    overlay.remove();
    previousFocus?.focus?.();
    if (button) {
      try {
        const result = button.onPress?.();
        if (result && typeof (result as Promise<void>).catch === 'function') {
          (result as Promise<void>).catch(() => undefined);
        }
      } catch {
        // A callback error should not prevent the dialog from closing.
      }
    } else if (options?.onDismiss) {
      try {
        options.onDismiss();
      } catch {
        // Same as native Alert: dismissal still succeeds.
      }
    }
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && cancelable) {
      event.preventDefault();
      close();
    }
  };
  document.addEventListener('keydown', onKeyDown, true);

  const actions = document.createElement('div');
  actions.style.cssText = 'display:flex;flex-wrap:wrap;gap:10px;justify-content:flex-end;margin-top:20px;';
  for (const button of choices) {
    const buttonNode = document.createElement('button');
    buttonNode.type = 'button';
    buttonNode.textContent = button.text ?? 'OK';
    const variant = button.style ?? 'default';
    buttonNode.style.cssText = [
      'appearance:none', 'border-radius:10px', 'padding:10px 14px', 'font-size:14px', 'font-weight:600',
      'cursor:pointer', 'min-height:40px', 'font-family:inherit',
      variant === 'cancel'
        ? 'background:transparent;border:1px solid #cbd5e1;color:#334155'
        : variant === 'destructive'
          ? 'background:#dc2626;border:1px solid #dc2626;color:#ffffff'
          : 'background:#0b63f6;border:1px solid #0b63f6;color:#ffffff'
    ].join(';');
    buttonNode.addEventListener('click', () => close(button));
    actions.appendChild(buttonNode);
  }
  card.appendChild(actions);
  overlay.appendChild(card);
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay && cancelable) {
      close();
    }
  });
  document.body.appendChild(overlay);
  const firstAction = actions.querySelector('button');
  firstAction?.focus?.();
}

export const Alert = {
  ...(WebAlert ?? {}),
  alert: showBrowserAlert
};

export const PermissionsAndroid = {
  PERMISSIONS: {
    POST_NOTIFICATIONS: 'android.permission.POST_NOTIFICATIONS'
  },
  RESULTS: {
    GRANTED: 'granted',
    DENIED: 'denied',
    NEVER_ASK_AGAIN: 'never_ask_again'
  },
  check: async () => true,
  request: async () => 'granted'
};

// RNW logs a console error when BackHandler is used; the browser has no
// hardware back button and supports browser history instead.
export const BackHandler = {
  addEventListener: () => ({ remove: () => undefined }),
  removeEventListener: () => undefined,
  exitApp: () => undefined
};
