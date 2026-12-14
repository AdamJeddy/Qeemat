// @ts-nocheck -- Web implementation alias for react-native.
export * from 'react-native-web';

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
