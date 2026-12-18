/**
 * CivicTheme Cascading Navigation component.
 */

// Enhances the markup rendered by cascading-navigation.twig. Expanding and
// collapsing of individual items is handled by the Collapsible component;
// this script adds the behaviour specific to the cascade:
// - only one branch per column is open at a time;
// - nested branches are reset when a dropdown closes;
// - the columns area grows to fit the tallest open column;
// - an overlay is shown behind an open dropdown;
// - the "Close" button and Escape key return focus to the top level trigger;
// - the dropdown closes when keyboard focus leaves it.
function CivicThemeCascadingNavigation(el) {
  if (!el || el.hasAttribute('data-cascading-navigation-initialized')) {
    return;
  }

  this.el = el;
  this.overlay = el.querySelector('[data-cascading-navigation-overlay]');
  this.items = Array.prototype.slice.call(el.querySelectorAll('[data-cascading-navigation-item]'));

  if (this.items.length === 0) {
    return;
  }

  this.updateOverlayPosition = this.updateOverlayPosition.bind(this);
  this.onWindowChange = this.onWindowChange.bind(this);
  this.rafId = null;

  this.items.forEach((item) => this.initItem(item));

  el.setAttribute('data-cascading-navigation-initialized', '');
}

/**
 * Initialise a top level item with a dropdown.
 */
CivicThemeCascadingNavigation.prototype.initItem = function (item) {
  const trigger = item.querySelector('[data-collapsible-trigger]');
  const dropdown = item.querySelector('[data-collapsible-panel]');
  const columns = item.querySelector('[data-cascading-navigation-columns]');
  const closeButton = item.querySelector('[data-cascading-navigation-close]');

  if (!trigger || !dropdown) {
    return;
  }

  // Record whether focus was inside the dropdown before it is collapsed, so it
  // can be restored to the trigger (e.g. after "Escape" or "Close"). Capture
  // listeners on the target run before the Collapsible's own listener.
  let restoreFocus = false;
  item.addEventListener('ct.collapsible.collapse', (evt) => {
    if (evt.target === item) {
      restoreFocus = dropdown.contains(document.activeElement);
    }
  }, true);

  item.addEventListener('ct.collapsible.collapse', (evt) => {
    if (evt.target !== item) {
      // Nested item collapsed: resize the columns.
      requestAnimationFrame(() => this.updateColumnsHeight(columns));
      return;
    }

    // Defer until the Collapsible has applied the collapsed state.
    requestAnimationFrame(() => {
      if (!item.hasAttribute('data-collapsible-collapsed')) {
        return;
      }

      this.collapseNested(dropdown);
      this.updateOverlay();

      if (restoreFocus) {
        trigger.focus();
      }
      restoreFocus = false;
    });
  });

  item.addEventListener('ct.collapsible.expand', (evt) => {
    const expanded = evt.target;

    // Defer until the Collapsible has applied the expanded state.
    requestAnimationFrame(() => {
      if (expanded !== item) {
        // Nested item expanded: close any other open branch in this dropdown
        // that is not an ancestor of (or the same as) the expanded item.
        dropdown.querySelectorAll('[data-collapsible]:not([data-collapsible-collapsed])').forEach((other) => {
          if (!other.contains(expanded)) {
            other.dispatchEvent(new CustomEvent('ct.collapsible.collapse', { bubbles: false }));
          }
        });
      }

      this.updateOverlay();
      this.updateColumnsHeight(columns);
    });
  });

  // Close the dropdown when keyboard focus moves outside of it.
  item.addEventListener('focusout', (evt) => {
    if (
      evt.relatedTarget
      && !item.contains(evt.relatedTarget)
      && !item.hasAttribute('data-collapsible-collapsed')
    ) {
      item.dispatchEvent(new CustomEvent('ct.collapsible.collapse', { bubbles: false }));
    }
  });

  if (closeButton) {
    closeButton.addEventListener('click', (evt) => {
      evt.preventDefault();
      item.dispatchEvent(new CustomEvent('ct.collapsible.collapse', { bubbles: false }));
    });
  }
};

/**
 * Collapse all nested items within a dropdown.
 */
CivicThemeCascadingNavigation.prototype.collapseNested = function (dropdown) {
  dropdown.querySelectorAll('[data-collapsible]:not([data-collapsible-collapsed])').forEach((nested) => {
    nested.dispatchEvent(new CustomEvent('ct.collapsible.collapse', { bubbles: false }));
  });
};

/**
 * Set the columns area height to fit the tallest visible column.
 *
 * Nested columns are absolutely positioned, so they do not contribute to the
 * height of the dropdown on their own.
 */
CivicThemeCascadingNavigation.prototype.updateColumnsHeight = function (columns) {
  if (!columns) {
    return;
  }

  let height = 0;
  const firstColumn = columns.firstElementChild;
  if (firstColumn) {
    height = firstColumn.scrollHeight;
  }

  columns.querySelectorAll('[data-collapsible-panel]').forEach((panel) => {
    if (panel.getAttribute('aria-hidden') === 'false' && panel.style.display !== 'none') {
      height = Math.max(height, panel.scrollHeight);
    }
  });

  columns.style.minHeight = height > 0 ? `${height}px` : '';
};

/**
 * Check if any of the top level dropdowns is open.
 */
CivicThemeCascadingNavigation.prototype.isOpen = function () {
  return this.items.some((item) => !item.hasAttribute('data-collapsible-collapsed'));
};

/**
 * Show or hide the overlay depending on the state of the dropdowns.
 */
CivicThemeCascadingNavigation.prototype.updateOverlay = function () {
  if (!this.overlay) {
    return;
  }

  if (this.isOpen()) {
    if (this.overlay.hidden) {
      this.overlay.hidden = false;
      window.addEventListener('scroll', this.onWindowChange, { passive: true });
      window.addEventListener('resize', this.onWindowChange, { passive: true });
    }
    this.updateOverlayPosition();
  } else if (!this.overlay.hidden) {
    this.overlay.hidden = true;
    this.overlay.style.top = '';
    window.removeEventListener('scroll', this.onWindowChange);
    window.removeEventListener('resize', this.onWindowChange);
  }
};

/**
 * Throttle overlay re-positioning to animation frames.
 */
CivicThemeCascadingNavigation.prototype.onWindowChange = function () {
  if (this.rafId) {
    return;
  }
  this.rafId = requestAnimationFrame(() => {
    this.rafId = null;
    this.updateOverlayPosition();
  });
};

/**
 * Position the overlay so that it starts right below the open trigger.
 *
 * This keeps the header (and the open trigger) uncovered while scrolled to the
 * top, and covers the whole viewport once the header scrolls out of view.
 */
CivicThemeCascadingNavigation.prototype.updateOverlayPosition = function () {
  const openItem = this.items.find((item) => !item.hasAttribute('data-collapsible-collapsed'));
  if (!openItem || !this.overlay) {
    return;
  }
  const trigger = openItem.querySelector('[data-collapsible-trigger]');
  const top = trigger ? Math.max(0, trigger.getBoundingClientRect().bottom) : 0;
  this.overlay.style.top = `${Math.round(top)}px`;
};

document.querySelectorAll('[data-cascading-navigation]').forEach((el) => {
  new CivicThemeCascadingNavigation(el);
});
