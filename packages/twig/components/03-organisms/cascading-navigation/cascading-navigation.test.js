const template = 'components/03-organisms/cascading-navigation/cascading-navigation.twig';

const tree = () => [
  {
    title: 'Level 0 A',
    url: '/a',
    below: [
      {
        title: 'Level 1 A',
        url: '/a/a',
        below: [
          {
            title: 'Level 2 A',
            url: '/a/a/a',
            below: [
              {
                title: 'Level 3 A',
                url: '/a/a/a/a',
                below: [
                  { title: 'Level 4 A', url: '/a/a/a/a/a' },
                ],
              },
            ],
          },
        ],
      },
      { title: 'Level 1 B', url: '/a/b' },
    ],
  },
  { title: 'Level 0 B', url: '/b' },
];

describe('Cascading Navigation Component', () => {
  test('renders with required attributes', async () => {
    const c = await dom(template, {
      items: [{ title: 'Home', url: '/' }],
    });

    const root = c.querySelector('.ct-cascading-navigation');
    expect(root).not.toBeNull();
    expect(root.classList).toContain('ct-theme-light');
    expect(root.classList).toContain('ct-cascading-navigation--levels-3');
    expect(root.hasAttribute('data-cascading-navigation')).toBe(true);

    const link = c.querySelector('.ct-cascading-navigation__menu-item .ct-link');
    expect(link.textContent.trim()).toBe('Home');
    expect(link.getAttribute('href')).toBe('/');
    expect(c.querySelector('[data-collapsible]')).toBeNull();
    expect(c.querySelector('[data-cascading-navigation-overlay]').hasAttribute('hidden')).toBe(true);

    assertUniqueCssClasses(c);
  });

  test('renders top level items with children as collapsible dropdowns', async () => {
    const c = await dom(template, {
      theme: 'dark',
      menu_id: 'primary',
      items: tree(),
      modifier_class: 'custom-class',
    });

    const root = c.querySelector('.ct-cascading-navigation');
    expect(root.classList).toContain('ct-theme-dark');
    expect(root.classList).toContain('custom-class');

    const topItems = c.querySelectorAll('.ct-cascading-navigation__menu > li');
    expect(topItems).toHaveLength(2);

    const dropdownItem = topItems[0];
    expect(dropdownItem.hasAttribute('data-collapsible')).toBe(true);
    expect(dropdownItem.hasAttribute('data-collapsible-collapsed')).toBe(true);
    expect(dropdownItem.getAttribute('data-collapsible-group')).toBe('primary');
    expect(dropdownItem.hasAttribute('data-cascading-navigation-item')).toBe(true);

    const trigger = dropdownItem.querySelector(':scope > [data-collapsible-trigger]');
    expect(trigger.tagName).toBe('BUTTON');
    expect(trigger.getAttribute('type')).toBe('button');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(trigger.textContent.trim()).toBe('Level 0 A');

    const dropdown = dropdownItem.querySelector(':scope > [data-collapsible-panel]');
    expect(dropdown.classList).toContain('ct-cascading-navigation__dropdown');
    expect(dropdown.querySelector('.ct-cascading-navigation__dropdown-title').getAttribute('href')).toBe('/a');
    expect(dropdown.querySelector('[data-cascading-navigation-close]')).not.toBeNull();

    // Leaf top level item is a plain link.
    expect(topItems[1].hasAttribute('data-collapsible')).toBe(false);
    expect(topItems[1].querySelector('.ct-link').getAttribute('href')).toBe('/b');

    assertUniqueCssClasses(c);
  });

  test('renders nested columns up to the configured number of levels', async () => {
    const c = await dom(template, { items: tree() });

    expect(c.querySelectorAll('.ct-cascading-navigation__list--level-1')).toHaveLength(1);
    expect(c.querySelectorAll('.ct-cascading-navigation__list--level-2')).toHaveLength(1);
    expect(c.querySelectorAll('.ct-cascading-navigation__list--level-3')).toHaveLength(1);
    expect(c.querySelectorAll('.ct-cascading-navigation__list--level-4')).toHaveLength(0);

    // Level 3 item has children, but they are beyond the levels limit.
    const level3 = c.querySelector('.ct-cascading-navigation__item--level-3');
    expect(level3.hasAttribute('data-collapsible')).toBe(false);
    expect(level3.querySelector('.ct-cascading-navigation__item-trigger')).toBeNull();

    // Nested items with children are collapsible with a button trigger.
    const level1 = c.querySelector('.ct-cascading-navigation__item--level-1');
    expect(level1.hasAttribute('data-collapsible')).toBe(true);
    expect(level1.hasAttribute('data-collapsible-collapsed')).toBe(true);
    expect(level1.hasAttribute('data-collapsible-group')).toBe(false);
    const itemTrigger = level1.querySelector(':scope > .ct-cascading-navigation__item-trigger');
    expect(itemTrigger.tagName).toBe('BUTTON');
    expect(itemTrigger.getAttribute('aria-label')).toBe('Show Level 1 A submenu');
    expect(level1.querySelector(':scope > .ct-cascading-navigation__panel--level-2')).not.toBeNull();

    assertUniqueCssClasses(c);
  });

  test('respects levels and clamps out of range values', async () => {
    let c = await dom(template, { items: tree(), levels: 1 }, false);
    expect(c.querySelector('.ct-cascading-navigation').classList).toContain('ct-cascading-navigation--levels-1');
    expect(c.querySelectorAll('.ct-cascading-navigation__list--level-2')).toHaveLength(0);

    c = await dom(template, { items: tree(), levels: 10 }, false);
    expect(c.querySelector('.ct-cascading-navigation').classList).toContain('ct-cascading-navigation--levels-4');
    expect(c.querySelectorAll('.ct-cascading-navigation__list--level-4')).toHaveLength(1);
  });

  test('marks the active trail and current page', async () => {
    const items = tree();
    items[0].in_active_trail = true;
    items[0].below[0].in_active_trail = true;
    items[0].below[0].below[0].in_active_trail = true;

    const c = await dom(template, { items }, false);

    expect(c.querySelector('.ct-cascading-navigation__menu-item--active-trail')).not.toBeNull();
    const activeTrail = c.querySelectorAll('.ct-cascading-navigation__item--active-trail');
    expect(activeTrail).toHaveLength(2);

    const current = c.querySelectorAll('[aria-current="page"]');
    expect(current).toHaveLength(1);
    expect(current[0].textContent.trim()).toBe('Level 2 A');

    // Active trail items are still collapsed by default.
    expect(c.querySelectorAll('[data-collapsible]:not([data-collapsible-collapsed])')).toHaveLength(0);
  });

  test('does not render when items are empty', async () => {
    const c = await dom(template, { items: [] });
    expect(c.querySelector('.ct-cascading-navigation')).toBeNull();
  });
});
