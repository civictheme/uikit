/**
 * CivicTheme Cascading Navigation component stories.
 */

import Component from './cascading-navigation.twig';
import CascadingNavigationData from './cascading-navigation.stories.data';

const meta = {
  title: 'Organisms/Navigation/Cascading Navigation',
  component: Component,
  argTypes: {
    theme: {
      control: { type: 'radio' },
      options: ['light', 'dark'],
    },
    menu_id: {
      control: { type: 'text' },
    },
    levels: {
      control: { type: 'range', min: 1, max: 4, step: 1 },
    },
    close_text: {
      control: { type: 'text' },
    },
    items: {
      control: { type: 'array' },
    },
    modifier_class: {
      control: { type: 'text' },
    },
  },
};

export default meta;

export const CascadingNavigation = {
  parameters: {
    layout: 'fullscreen',
  },
  args: CascadingNavigationData.args('light'),
};

export const CascadingNavigationDark = {
  parameters: {
    layout: 'fullscreen',
  },
  args: CascadingNavigationData.args('dark'),
  globals: {
    backgrounds: {
      value: 'dark',
    },
  },
};
