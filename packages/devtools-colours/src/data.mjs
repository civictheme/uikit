/**
 * Token data, bundled by the host build (Vite, esbuild) from whichever
 * @civictheme/tokens version the host has installed. This is the only
 * module with JSON imports; everything else takes the tree as an argument
 * so it runs under plain Node in tests.
 */
import brand from '@civictheme/tokens/tokens/color.brand.json';
import components from '@civictheme/tokens/tokens/color.components.json';
import palette from '@civictheme/tokens/tokens/color.palette.json';
import targetsFile from '@civictheme/colour-picker/targets.json';
import { mergeTrees } from '@civictheme/tokens/build/model.mjs';

// Same merge order as the colour-picker UI.
export const tree = mergeTrees(structuredClone(brand), structuredClone(components), structuredClone(palette));
export const { targets } = targetsFile;
