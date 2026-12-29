/**
 * Live apply. Overrides go into one constructed stylesheet in
 * document.adoptedStyleSheets: adopted sheets sort after every linked or
 * inline stylesheet, so the `.ct-theme-*` blocks here win over the stock
 * ones at equal specificity. Setting properties on <html> would not work —
 * the theme classes sit on the components themselves.
 */
let sheet = null;

export function applyCss(css, doc = document) {
  if (!sheet) sheet = new CSSStyleSheet();
  if (!doc.adoptedStyleSheets.includes(sheet)) doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, sheet];
  sheet.replaceSync(css);
}

export function removeCss(doc = document) {
  if (!sheet) return;
  doc.adoptedStyleSheets = doc.adoptedStyleSheets.filter((entry) => entry !== sheet);
}
