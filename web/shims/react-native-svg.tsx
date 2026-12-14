// @ts-nocheck -- Lightweight DOM SVG shim for the browser preview.
import React from 'react';
import { StyleSheet } from 'react-native-web';

function createSvgComponent<Props = any>(tag: string) {
  return React.forwardRef<any, Props>(({ children, testID, pointerEvents, style, ...rest }: any, ref) => {
    const flattenedStyle = style || pointerEvents
      ? StyleSheet.flatten([style, pointerEvents ? { pointerEvents } : undefined])
      : undefined;
    return React.createElement(
      tag,
      {
        ...rest,
        ...(testID ? { 'data-testid': testID } : {}),
        ...(flattenedStyle ? { style: flattenedStyle } : {}),
        ref
      },
      children
    );
  });
}

export const Svg = createSvgComponent('svg');
export const Circle = createSvgComponent('circle');
export const ClipPath = createSvgComponent('clipPath');
export const Defs = createSvgComponent('defs');
export const Ellipse = createSvgComponent('ellipse');
export const Filter = createSvgComponent('filter');
export const G = createSvgComponent('g');
export const Image = createSvgComponent('image');
export const Line = createSvgComponent('line');
export const LinearGradient = createSvgComponent('linearGradient');
export const Marker = createSvgComponent('marker');
export const Mask = createSvgComponent('mask');
export const Path = createSvgComponent('path');
export const Pattern = createSvgComponent('pattern');
export const Polygon = createSvgComponent('polygon');
export const Polyline = createSvgComponent('polyline');
export const RadialGradient = createSvgComponent('radialGradient');
export const Rect = createSvgComponent('rect');
export const Stop = createSvgComponent('stop');
export const Symbol = createSvgComponent('symbol');
export const Text = createSvgComponent('text');
export const TSpan = createSvgComponent('tspan');
export const Use = createSvgComponent('use');

export default Svg;
