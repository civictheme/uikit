# 2.x component colour tokens: renamed custom properties

The component token normalisation renamed 59 colour custom properties on the `2.x` branch before the 2.0.0 release. This list is for code written against an earlier 2.x pre-release: a sub-theme override, a recipe or a stylesheet that sets or reads one of the old names.

A project migrating from 1.x needs no extra step. The migration in [migrating-1x-colours-to-2x.md](migrating-1x-colours-to-2x.md) maps each 1.x Sass variable to the current token name.

The token path changes with the custom property: `--ct-<component>-<slot>` is `color.component.<component>.<slot>`, so replace both forms. Each token resolves to the same colour as before.

| Old custom property | New custom property | Change |
|---|---|---|
| `--ct-back-to-top-outline-color` | `--ct-back-to-top-focus-outline-color` | Renamed |
| `--ct-basic-content-base-color` | `--ct-basic-content-color` | Renamed |
| `--ct-checkbox-outline-color` | `--ct-checkbox-focus-outline-color` | Renamed |
| `--ct-fieldset-stripe-border-color` | `--ct-fieldset-stripe-background-color` | Renamed |
| `--ct-input-outline-color` | `--ct-input-focus-outline-color` | Renamed |
| `--ct-mobile-navigation-subsection-heading-color` | `--ct-mobile-navigation-sub-menu-heading-color` | Renamed |
| `--ct-mobile-navigation-subsection-heading-icon-color` | `--ct-mobile-navigation-sub-menu-heading-icon-color` | Renamed |
| `--ct-mobile-navigation-subsection-trigger-color` | `--ct-mobile-navigation-sub-menu-trigger-color` | Renamed |
| `--ct-mobile-navigation-trigger-color` | `--ct-mobile-navigation-trigger-color` | Moved to another component |
| `--ct-navigation-drawer-menu-item-active-background-color` | `--ct-search-link-active-background-color` | Moved to another component |
| `--ct-navigation-drawer-menu-item-active-trail-background-color` | `--ct-navigation-drawer-sub-menu-item-active-trail-background-color` | Renamed |
| `--ct-navigation-drawer-menu-item-background-color` | `--ct-search-link-background-color` | Moved to another component |
| `--ct-navigation-drawer-menu-item-hover-background-color` | `--ct-search-link-hover-background-color` | Moved to another component |
| `--ct-navigation-menu-active-color` | `--ct-navigation-menu-item-active-color` | Renamed |
| `--ct-navigation-menu-border-color` | `--ct-navigation-menu-item-active-trail-border-color` | Renamed |
| `--ct-navigation-menu-color` | `--ct-navigation-menu-item-color` | Renamed |
| `--ct-navigation-menu-hover-color` | `--ct-navigation-menu-item-hover-color` | Renamed |
| `--ct-outline-color` | `--ct-focus-outline-color` | Moved to another component |
| `--ct-popover-content-background-color` | `--ct-popover-background-color` | Renamed |
| `--ct-publication-card-title-icon-color` | `--ct-publication-card-icon-color` | Renamed |
| `--ct-radio-outline-color` | `--ct-radio-focus-outline-color` | Renamed |
| `--ct-select-outline-color` | `--ct-select-focus-outline-color` | Renamed |
| `--ct-side-navigation-link-child-active-background-color` | `--ct-side-navigation-sub-menu-item-active-background-color` | Renamed |
| `--ct-side-navigation-link-child-active-border-color` | `--ct-side-navigation-sub-menu-item-active-border-color` | Renamed |
| `--ct-side-navigation-link-child-active-color` | `--ct-side-navigation-sub-menu-item-active-color` | Renamed |
| `--ct-side-navigation-link-child-active-stripe-background-color` | `--ct-side-navigation-sub-menu-item-active-stripe-background-color` | Renamed |
| `--ct-side-navigation-link-child-active-trail-background-color` | `--ct-side-navigation-sub-menu-item-active-trail-background-color` | Renamed |
| `--ct-side-navigation-link-child-active-trail-border-color` | `--ct-side-navigation-sub-menu-item-active-trail-border-color` | Renamed |
| `--ct-side-navigation-link-child-active-trail-color` | `--ct-side-navigation-sub-menu-item-active-trail-color` | Renamed |
| `--ct-side-navigation-link-child-active-trail-stripe-background-color` | `--ct-side-navigation-sub-menu-item-active-trail-stripe-background-color` | Renamed |
| `--ct-side-navigation-link-child-background-color` | `--ct-side-navigation-sub-menu-item-background-color` | Renamed |
| `--ct-side-navigation-link-child-border-color` | `--ct-side-navigation-sub-menu-item-border-color` | Renamed |
| `--ct-side-navigation-link-child-color` | `--ct-side-navigation-sub-menu-item-color` | Renamed |
| `--ct-side-navigation-link-child-hover-background-color` | `--ct-side-navigation-sub-menu-item-hover-background-color` | Renamed |
| `--ct-side-navigation-link-child-hover-border-color` | `--ct-side-navigation-sub-menu-item-hover-border-color` | Renamed |
| `--ct-side-navigation-link-child-hover-color` | `--ct-side-navigation-sub-menu-item-hover-color` | Renamed |
| `--ct-side-navigation-link-child-hover-stripe-background-color` | `--ct-side-navigation-sub-menu-item-hover-stripe-background-color` | Renamed |
| `--ct-side-navigation-link-child-stripe-background-color` | `--ct-side-navigation-sub-menu-item-stripe-background-color` | Renamed |
| `--ct-side-navigation-link-expanded-icon-color` | `--ct-side-navigation-menu-item-expanded-icon-color` | Renamed |
| `--ct-side-navigation-link-parent-active-background-color` | `--ct-side-navigation-menu-item-active-background-color` | Renamed |
| `--ct-side-navigation-link-parent-active-border-color` | `--ct-side-navigation-menu-item-active-border-color` | Renamed |
| `--ct-side-navigation-link-parent-active-color` | `--ct-side-navigation-menu-item-active-color` | Renamed |
| `--ct-side-navigation-link-parent-active-stripe-background-color` | `--ct-side-navigation-menu-item-active-stripe-background-color` | Renamed |
| `--ct-side-navigation-link-parent-active-trail-background-color` | `--ct-side-navigation-menu-item-active-trail-background-color` | Renamed |
| `--ct-side-navigation-link-parent-active-trail-border-color` | `--ct-side-navigation-menu-item-active-trail-border-color` | Renamed |
| `--ct-side-navigation-link-parent-active-trail-color` | `--ct-side-navigation-menu-item-active-trail-color` | Renamed |
| `--ct-side-navigation-link-parent-active-trail-stripe-background-color` | `--ct-side-navigation-menu-item-active-trail-stripe-background-color` | Renamed |
| `--ct-side-navigation-link-parent-background-color` | `--ct-side-navigation-menu-item-background-color` | Renamed |
| `--ct-side-navigation-link-parent-border-color` | `--ct-side-navigation-menu-item-border-color` | Renamed |
| `--ct-side-navigation-link-parent-color` | `--ct-side-navigation-menu-item-color` | Renamed |
| `--ct-side-navigation-link-parent-hover-background-color` | `--ct-side-navigation-menu-item-hover-background-color` | Renamed |
| `--ct-side-navigation-link-parent-hover-border-color` | `--ct-side-navigation-menu-item-hover-border-color` | Renamed |
| `--ct-side-navigation-link-parent-hover-color` | `--ct-side-navigation-menu-item-hover-color` | Renamed |
| `--ct-side-navigation-link-parent-hover-stripe-background-color` | `--ct-side-navigation-menu-item-hover-stripe-background-color` | Renamed |
| `--ct-side-navigation-link-parent-stripe-background-color` | `--ct-side-navigation-menu-item-stripe-background-color` | Renamed |
| `--ct-textarea-outline-color` | `--ct-textarea-focus-outline-color` | Renamed |
| `--ct-textfield-outline-color` | `--ct-textfield-focus-outline-color` | Renamed |
| `--ct-tooltip-description-background-color` | `--ct-tooltip-background-color` | Renamed |
| `--ct-tooltip-description-color` | `--ct-tooltip-color` | Renamed |
