/** The parts of foliate-js the reader uses; the package ships no types. */
declare module 'foliate-js/view.js' {
  export interface FoliateTocItem {
    label?: string;
    /** Missing on headings that group entries without a page of their own. */
    href?: string;
    subitems?: FoliateTocItem[];
  }

  export interface FoliateBook {
    toc?: FoliateTocItem[];
    dir?: string;
    /**
     * Dispatches `data` for every resource before it is turned into a URL;
     * a listener may replace `detail.data` with a promise of new contents.
     * EPUB only.
     */
    transformTarget?: EventTarget;
    /** Frees the URLs made for the book's resources. */
    destroy?: () => void;
  }

  export interface FoliateDataDetail {
    data: unknown;
    type: string;
    readonly name: string;
  }

  export interface FoliateRelocateDetail {
    /** Missing for books without progress information. */
    fraction?: number;
    cfi?: string;
    tocItem?: { label?: string; href?: string };
  }

  export interface FoliateExternalLinkDetail {
    href: string;
  }

  export interface FoliateRenderer extends HTMLElement {
    setStyles?: (css: string | [string, string]) => void;
    /** On the book's first page; only paginated renderers know. */
    readonly atStart?: boolean;
    /** On the book's last page; only paginated renderers know. */
    readonly atEnd?: boolean;
  }

  /** Parses a file into a book; throws for formats it can't read. */
  export function makeBook(file: File | Blob | string): Promise<FoliateBook>;

  export class View extends HTMLElement {
    /** Set once `open()` resolves. */
    book: FoliateBook;
    /** Set once `open()` resolves. */
    renderer: FoliateRenderer;
    open(book: FoliateBook | File | Blob | string): Promise<void>;
    /** Falls back to the start itself when `lastLocation` doesn't resolve. */
    init(options: {
      lastLocation?: string;
      showTextStart?: boolean;
    }): Promise<void>;
    /** Throws if no page has been rendered yet. */
    close(): void;
    /** Resolves without navigating when the target doesn't resolve. */
    goTo(target: string | number): Promise<void>;
    goToFraction(fraction: number): Promise<void>;
    goLeft(): Promise<void>;
    goRight(): Promise<void>;
    prev(): Promise<void>;
    next(): Promise<void>;
  }
}
