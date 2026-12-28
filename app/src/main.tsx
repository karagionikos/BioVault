import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { Crash } from "./components/Crash";
import { ReadingProvider } from "./components/Reading";
import { keepFocus, watchInput } from "./lib/dom";
import { restoreWidths } from "./lib/widths";
import { css, fonts } from "./theme/theme.gen";
import "./layout.css";
import "./app.css";

// The theme file's variables (D110), as a constructed stylesheet: the CSP allows no inline
// <style>. Its fonts are registered with the FontFace API (D118), from the bundled files.
const theme = new CSSStyleSheet();
theme.replaceSync(css);
document.adoptedStyleSheets = [theme, ...document.adoptedStyleSheets];
for (const font of fonts) {
  const face = new FontFace(font.family, `url(${font.url})`, {
    weight: font.weight,
    style: font.style,
  });
  document.fonts.add(face);
  void face.load();
}

// The focus ring follows the keyboard only (D178).
watchInput();
keepFocus();
restoreWidths();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Crash>
      <ReadingProvider>
        <App />
      </ReadingProvider>
    </Crash>
  </StrictMode>,
);
