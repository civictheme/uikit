/**
 * Shared Stylelint rules: colours are defined in tokens/color.json, and
 * component Sass reads them as custom properties.
 *
 * A hex, a named colour or a colour function in component Sass is an error.
 * `transparent` and `currentcolor` are keywords and stay allowed.
 *
 * Outside these rules:
 *  - story Sass (`*.stories.scss`): Storybook-only presentation;
 *  - the debug helpers, which draw developer overlays.
 *
 * Extend it from a project's Stylelint config:
 *   "extends": ["@civictheme/tokens/lint/stylelint-colours.cjs"]
 */
const COLOUR_FUNCTIONS = [
  'rgb',
  'rgba',
  'hsl',
  'hsla',
  'hwb',
  'lab',
  'lch',
  'oklab',
  'oklch',
  'color',
  'color-mix',
];

const off = {
  'color-no-hex': null,
  'color-named': null,
  'function-disallowed-list': null,
};

module.exports = {
  rules: {
    'color-no-hex': [true, { message: 'Colours are defined in tokens/color.json. Use a custom property.' }],
    'color-named': ['never', { message: 'Colours are defined in tokens/color.json. Use a custom property.' }],
    'function-disallowed-list': [COLOUR_FUNCTIONS, { message: 'Colours are defined in tokens/color.json. Use a custom property.' }],
  },
  overrides: [
    {
      files: ['**/*.stories.scss', '**/00-base/debug/*.scss', '**/00-base/mixins/_debug.scss'],
      rules: off,
    },
  ],
};
