/**
 * Styles put into every page of the book. Colors come from the site theme, read
 * from its CSS variables when called, so a page follows the theme it was opened
 * in. Publisher colors are overridden: a book written for black text on white
 * would be unreadable on a dark theme.
 *
 * The page sets no `color-scheme`: one that differs from the site's makes the
 * browser paint the frame with its own canvas color instead of the theme's.
 */
export const foliateThemeCss = () => {
  const root = getComputedStyle(document.documentElement);
  const read = (name: string, fallback: string) =>
    root.getPropertyValue(name).trim() || fallback;

  const background = read('--content_bg', '#23201f');
  const text = read('--white', '#ffffff');
  const link = read('--color_link', '#ff3344');
  const accent = read('--color_primary', '#007962');

  return `
    @namespace epub "http://www.idpf.org/2007/ops";

    html {
      /* read by foliate when it repaints the margins around the page */
      --theme-bg-color: ${background};
      color: ${text} !important;
      background: ${background} !important;
    }

    body {
      background: none !important;
    }

    body *:not(a) {
      color: inherit !important;
      background-color: transparent !important;
      border-color: currentColor !important;
    }

    a, a:link, a:visited, a * {
      color: ${link} !important;
    }

    ::selection {
      background: ${accent};
      color: ${text};
    }

    p, li, blockquote, dd {
      line-height: 1.5;
      text-align: justify;
      -webkit-hyphens: auto;
      hyphens: auto;
      widows: 2;
      orphans: 2;
    }

    [align="left"] { text-align: left; }
    [align="right"] { text-align: right; }
    [align="center"] { text-align: center; }

    pre {
      white-space: pre-wrap !important;
    }

    img, svg, video {
      max-width: 100%;
    }

    aside[epub|type~="endnote"],
    aside[epub|type~="footnote"],
    aside[epub|type~="note"],
    aside[epub|type~="rearnote"] {
      display: none;
    }
  `;
};
