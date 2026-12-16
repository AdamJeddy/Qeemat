// @ts-nocheck -- Web clipboard shim for @react-native-clipboard/clipboard.
const Clipboard = {
  getString: async () => {
    try {
      return (await navigator.clipboard?.readText?.()) ?? '';
    } catch {
      return '';
    }
  },
  setString: (value: string) => {
    try {
      const result = navigator.clipboard?.writeText?.(value);
      if (result && typeof (result as Promise<void>).catch === 'function') {
        (result as Promise<void>).catch(() => undefined);
      }
    } catch {
      // Clipboard may be unavailable in an insecure context; the UI still works.
    }
  }
};

export default Clipboard;
