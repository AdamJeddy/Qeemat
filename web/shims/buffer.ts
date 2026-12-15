// @ts-nocheck -- Minimal browser Buffer shim for react-native-svg's decoder.
export const Buffer = {
  from: (value: string, encoding?: string) => ({
    toString: (innerEncoding?: string) => {
      if (innerEncoding === 'base64') {
        try {
          return btoa(String(value));
        } catch {
          return String(value);
        }
      }
      if (encoding === 'base64') {
        try {
          return new TextDecoder().decode(Uint8Array.from(atob(String(value)), (char) => char.charCodeAt(0)));
        } catch {
          return String(value);
        }
      }
      return String(value);
    }
  })
};

export default { Buffer };
