// @ts-nocheck -- Browser safe-area shim; the web preview has no native insets.
import React from 'react';
import { View } from 'react-native-web';

export function SafeAreaProvider({ children }: { children?: React.ReactNode }) {
  return <>{children}</>;
}

export function SafeAreaView({ edges, style, children, ...rest }: any) {
  return (
    <View {...rest} style={[{ flex: 1 }, style]}>
      {children}
    </View>
  );
}

export function useSafeAreaInsets() {
  return { top: 0, right: 0, bottom: 0, left: 0 };
}
