import type { CSSProperties } from 'react';
import colors from './colors.json';

/** Use the same palette as the Stitch shell, including for embedded tables. */
export const stitchCardTheme = Object.fromEntries(
  Object.entries(colors)
    .filter(([name]) => name.startsWith('light-') || name.startsWith('dark-'))
    .map(([name, value]) => [`--sc-${name}`, value]),
) as CSSProperties;
