import {Break, Rules} from '@cto.af/linebreak';
import {SpaceBreaker} from './spacebreaker.js';
import {StringWidth} from '@cto.af/string-width';

const DEFAULT_LOCALE = new Intl.Locale(
  new Intl.Segmenter().resolvedOptions().locale
).maximize();
const NEWLINE = /[\r\n\v\f\x85\u2028\u2029]/;
const WS = /[\s\x85]+/g;
const HARD_BREAK = /(?:\r\n|[\r\n\v\f\x85\u2028\u2029])$/;

/** @type {unique symbol} */
export const OVERFLOW_VISIBLE = Symbol('overflow-visible');

/** @type {unique symbol} */
export const OVERFLOW_CLIP = Symbol('overflow-clip');

/** @type {unique symbol} */
export const OVERFLOW_ANYWHERE = Symbol('overflow-anywhere');

/**
 * @typedef {typeof OVERFLOW_VISIBLE |
 *   typeof OVERFLOW_CLIP |
 *   typeof OVERFLOW_ANYWHERE} Overflow
 */

/**
 * @typedef {{
 *   [Symbol.split](string: string, limit?: number): string[],
 *   [Symbol.replace](string: string, replaceValue: string): string,
 * }} Splitter
 */

/**
 * Split by whitespace that contains a newline.
 *
 * @param {string} str
 * @returns {string[]}
 */
function splitNewlines(str) {
  const res = [];
  let prev = 0;
  for (const ws of str.matchAll(WS)) {
    if (NEWLINE.test(ws[0])) {
      // Real splitter.
      res.push(str.slice(prev, ws.index));
      prev = ws.index + ws[0].length;
    }
  }
  // Left over at the end.
  if (prev < str.length) {
    res.push(str.slice(prev));
  }
  return res;
}

/**
 * @param {string} str
 * @param {string} replaceValue
 * @returns {string}
 */
function replaceNewlines(str, replaceValue) {
  let res = '';
  let prev = 0;
  for (const ws of str.matchAll(WS)) {
    if (NEWLINE.test(ws[0])) {
      // Real splitter.
      res += str.slice(prev, ws.index);
      res += replaceValue;
      prev = ws.index + ws[0].length;
    }
  }
  // Left over at the end.
  if (prev < str.length) {
    res += str.slice(prev);
  }
  return res;
}

/**
 * Goal: split by strings that are all-whitespace, which also include at least
 * one newline character.  This turned out to be difficult with a single
 * regexp without causing a ReDoS.  However, if a caller wants to pass in a
 * regexp (as in the previous version of the interface), their code will still
 * work.
 *
 * @type {Splitter}
 */
const DEFAULT_IS_NEWLINE = {
  [Symbol.split]: splitNewlines,
  [Symbol.replace]: replaceNewlines,
};

/**
 * @callback EscapeString
 * @param {string} s String to escape
 * @returns {string} Escaped string
 */

/**
 * @typedef {object} LineWrapOptions
 * @prop {string} [ellipsis='\u{2026}'] String to use when long word is
 *   truncated with LineWrap.OVERFLOW_CLIP.
 * @prop {number} [firstCol=NaN] If indentFirst is false, how many columns was
 *   the first line already indented?  If NaN, use the indent width, in
 *   display cells.  If indentFirst is true, this is ignored.
 * @prop {string} [hyphen='-'] String to use when long word is split to next
 *   line with LineWrap.OVERFLOW_ANYWHERE.
 * @prop {boolean} [includeANSI=false] If true, include ANSI escape sequences
 *   in the width of the string.  If false, strips ANSI before calculating
 *   width.
 * @prop {number|string} [indent=''] If a string, indent every line with that
 *   string.  If a number, insert that many {@link indentChar}s at the
 *   beginning of each line.  Defaults to `""` (the empty string).
 * @prop {string} [indentChar=SPACE] If {@link indent} is a number, use that
 *   many of this string to indent. Defaults to `" "` (a single space).
 * @prop {boolean} [indentEmpty=false] If the input string is empty, should we
 *   still indent?
 * @prop {boolean} [indentFirst=true] Indent the first line?  If not, treat
 *   the first line as if it was already indented, giving a short first line.
 * @prop {boolean} [isCJK] If specified, override CJK detection by locale.
 * @prop {Splitter} [isNewline=DEFAULT_IS_NEWLINE] Regular expression that finds
 *   newlines for replacement with `newlineReplacement`.  Ensure you do not
 *   create a regular expression denial of service
 *   ({@link https://owasp.org/www-community/attacks/Regular_expression_Denial_of_Service_-_ReDoS | ReDoS})
 *   attack.  Make sure the expression has the `g` modifier.
 * @prop {string|Intl.Locale} [locale] Which locale to use when splitting by
 *   graphemes? Defaults to current locale of system, as calculated by the JS
 *   runtime.
 * @prop {string} [newline='\n'] String to insert at the end of every line,
 *   including the last one.
 * @prop {string} [newlineReplacement=SPACE] For every newline found with
 *   {@link isNewline}, insert this string.  Defaults to `" "` (single space).
 * @prop {Overflow} [overflow=LineWrapOptions.OVERFLOW_VISIBLE]
*   What to do with words that are longer than the line width?
* @prop {boolean} [trim=true] Trim whitespace at wrap boundaries. False uses
*   Unicode break opportunities at grapheme boundaries, plus mandatory breaks.
* @prop {boolean} [verbose] Turn on verbose logging for debugging purposes.
* @prop {number} [width=80] Maximum number of graphemes per line, *including*
*   indentation.
* @prop {EscapeString} [escape] Function to escape the input string. The
*   escaping is performed after line breaking, with the intent that in the
*   final display, those escapes will be replaced appropriately.  Defaults to
*   an identity transform.
*/

/**
 * @typedef {object} Part
 * @prop {string} str The string for this part.
 * @prop {boolean} last Is this the last part?  If so, it shouldn't get a
 *   newline appended.
 * @prop {number} length Total width, in display cells.
 */

/**
 * Identity transform.
 *
 * @type {EscapeString}
 * @private
 */
function noEscape(s) {
  return s;
}

export class LineWrap {
  /**
   * If a word is longer than the wrappable area, allow the word to go extend
   * past the width so that it is not broken.  This is the only way for long
   * URLs to still be clickable.
   *
   * @type {typeof OVERFLOW_VISIBLE}
   */
  static OVERFLOW_VISIBLE = OVERFLOW_VISIBLE;

  /**
   * If a word is longer than the wrappable area, cut it to size, dropping
   * the rest of the word, inserting an ellipsis at the end.
   * @type {typeof OVERFLOW_CLIP}
   */
  static OVERFLOW_CLIP = OVERFLOW_CLIP;

  /**
   * If a word is longer than the wrappable area, split it into chunks that do
   * fit, inserting a hyphen at the end of each line.
   * @type {typeof OVERFLOW_ANYWHERE}
   */
  static OVERFLOW_ANYWHERE = OVERFLOW_ANYWHERE;

  #stringWidth;
  #rules;
  #opts;

  /**
   * How to indent the first line, expanded to string
   * @type {number}
   */
  #firstIndent;

  /**
   * Indent expanded to string
   * @type {string}
   */
  #indent;

  /**
   * Length of indent in display cells
   * @type {number}
   */
  #indentWidth;

  /**
   * Width of #opts.newlineReplacement, in display cells
   * @type {number}
   */
  #replacementWidth;

  /**
   * Width of #opts.ellipsis or #opts.hyphen, in display cells
   * @type {number}
   */
  #enderWidth;

  /**
   * The working area, width - indent.
   * @type {number}
   */
  #workingWidth;

  /**
   * @type {Required<LineWrapOptions>}
   */
  static DEFAULT_OPTIONS = {
    escape: noEscape,
    ellipsis: '\u{2026}',
    firstCol: NaN,
    hyphen: '-',
    includeANSI: false,
    indent: '',
    indentChar: ' ',
    indentEmpty: false,
    indentFirst: true,
    isCJK: false,
    isNewline: DEFAULT_IS_NEWLINE,
    locale: DEFAULT_LOCALE,
    newline: '\n',
    newlineReplacement: ' ',
    overflow: OVERFLOW_VISIBLE,
    trim: true,
    verbose: false,
    width: 80,
  };

  /**
   * @param {LineWrapOptions} [opts={}]
   */
  constructor(opts = {}) {
    /**
     * @type {Required<LineWrapOptions>}
     */
    this.#opts = {
      ...LineWrap.DEFAULT_OPTIONS,
      ...opts,
    };
    this.#rules = this.#opts.trim === false ?
      new Rules({string: true, verbose: this.#opts.verbose}) :
      new SpaceBreaker({verbose: this.#opts.verbose});

    /**
     * Don't use this.#opts because it's polluted by the default
     * @type {{locale?: string|Intl.Locale,
     *   includeANSI?:
     *   boolean, isCJK?: boolean}}
     */
    const swOpts = {};
    if ((typeof opts.locale === 'string') ||
        (opts.locale instanceof Intl.Locale)) {
      swOpts.locale = opts.locale;
    }
    if (typeof opts.includeANSI === 'boolean') {
      swOpts.includeANSI = opts.includeANSI;
    }
    if (typeof opts.isCJK === 'boolean') {
      swOpts.isCJK = opts.isCJK;
    }
    this.#stringWidth = new StringWidth(swOpts);
    this.#opts.locale = this.#stringWidth.locale;
    this.#opts.isCJK = this.#stringWidth.isCJK;

    if (typeof this.#opts.indent === 'number') {
      this.#indent = ''.padEnd(
        this.#opts.indent * this.#opts.indentChar.length,
        this.#opts.indentChar
      );
      this.#indentWidth = this.#opts.indent;
    } else {
      this.#indent = this.#opts.indent;
      this.#indentWidth = this.#stringWidth.width(this.#indent);
    }
    this.#firstIndent = (this.#opts.indentFirst || isNaN(this.#opts.firstCol)) ?
      this.#indentWidth :
      this.#opts.firstCol;

    this.#workingWidth = this.#opts.width - this.#indentWidth;
    if (this.#workingWidth <= 0) {
      throw new Error(`No space to wrap, incompatible width and indent: ${this.#workingWidth}`);
    }
    this.#replacementWidth = this.#stringWidth.width(
      this.#opts.newlineReplacement
    );
    switch (this.#opts.overflow) {
      case LineWrap.OVERFLOW_VISIBLE:
        this.#enderWidth = 0;
        break;
      case LineWrap.OVERFLOW_CLIP:
        this.#enderWidth = this.#stringWidth.width(this.#opts.ellipsis);
        break;
      case LineWrap.OVERFLOW_ANYWHERE:
        this.#enderWidth = this.#stringWidth.width(this.#opts.hyphen);
        break;
      default:
        throw new Error(`Invalid overflow style: "${String(this.#opts.overflow)}"`);
    }
    if (this.#opts.firstCol > this.#opts.width - this.#enderWidth - 1) {
      throw new Error('No room for first line');
    }
  }

  /**
   * Did we determin that we are in a CJK context?  Useful for testing.
   */
  get isCJK() {
    return this.#opts.isCJK;
  }

  /**
   * The calculated locale.  Useful for testing.
   */
  get locale() {
    return /** @type {Intl.Locale} */ (this.#opts.locale);
  }

  /**
   * Handle words that are longer than width - #indentWidth according to
   * #opts.overflow.
   *
   * @param {Break} brk
   * @param {boolean} first
   */
  *#fragments(brk, first) {
    const seg = /** @type {string} */ (brk.string);
    const graphemes = this.#stringWidth.width(seg);
    const width = (first && !this.#opts.indentFirst) ?
      this.#opts.width - this.#firstIndent :
      this.#workingWidth;
    if ((graphemes < width) ||
        ((this.#opts.trim === false) && (graphemes === width))) {
      // Fits
      brk.props = {
        ...brk.props,
        space: Boolean(brk.props?.space),
        graphemes,
      };
      yield brk;
      return;
    }
    if (brk.props?.space) {
      // More spaces than width
      const b = new Break(-1, false);
      b.string = this.#opts.newlineReplacement;
      b.props = {
        ...brk.props,
        space: true,
        graphemes: this.#replacementWidth,
      };
      yield b;
      return;
    }
    // Long word
    switch (this.#opts.overflow) {
      case LineWrap.OVERFLOW_VISIBLE:
        brk.props = {...brk.props, graphemes};
        yield brk;
        break;
      case LineWrap.OVERFLOW_CLIP: {
        // Clip it, and end with an ellipsis
        const b = new Break(-1, false);
        const breaks = this.#stringWidth.break(
          seg,
          width - this.#enderWidth
        );
        // Note that breaks[0].cells might be less than width - enderWidth
        // assert(breaks.length > 0)
        // assert(!breaks[0].last)
        b.string = breaks[0].string + this.#opts.ellipsis;
        b.props = {...brk.props, graphemes: breaks[0].cells + this.#enderWidth};
        yield b;
        break;
      }
      case LineWrap.OVERFLOW_ANYWHERE: {
        const breaks = this.#stringWidth.break(
          seg,
          width - this.#enderWidth
        );
        for (const {string, cells, last} of breaks) {
          const b = new Break(-1, false);
          if (last) {
            b.string = string;
            b.props = {...brk.props, graphemes: cells};
          } else {
            b.string = string + this.#opts.hyphen;
            b.props = {...brk.props, graphemes: cells + this.#enderWidth};
          }
          yield b;
        }
      }
    }
  }

  /**
   * Split a string into chunks.  Each existing newline in the input creates a
   * chunk boundary.  Each URL is a chunk.  Each remaining linebreak segment
   * is a chunk
   *
   * @param {string} text
   */
  *#chunks(text) {
    const texts = this.#opts.isNewline ?
      text.split(this.#opts.isNewline) :
      [text];
    if (this.#opts.trim === false) {
      // Choose only Unicode opportunities at grapheme boundaries (plus
      // mandatory breaks), so a display cluster is always measured whole.
      const normalized = texts.join(this.#opts.newlineReplacement);
      const graphemes = new Intl.Segmenter(this.#opts.locale, {
        granularity: 'grapheme',
      }).segment(normalized);
      let start = 0;
      for (const brk of this.#rules.breaks(normalized)) {
        if (brk.required ||
            (graphemes.containing(brk.position)?.index === brk.position)) {
          brk.string = normalized.slice(start, brk.position);
          start = brk.position;
          yield brk;
        }
      }
      return;
    }
    let first = true;
    for (const line of texts) {
      if (first) {
        first = false;
      } else if (this.#opts.newlineReplacement) {
        yield *this.#rules.breaks(this.#opts.newlineReplacement);
      }
      let offset = 0;
      // Stupid simple/fast regexp + real URL parser
      // Doesn't handle mailto: or xmpp:, but we can add those later.
      for (const m of line.matchAll(/[a-z]{2,8}:\/\/\S+/g)) {
        const ind = /** @type {number} */(m.index);
        if (ind > offset) {
          yield *this.#rules.breaks(line.slice(offset, m.index));
        }
        try {
          const _u = new URL(m[0]); // Side-effect: throw on invalid URL
          const b = new Break(-1); // Fake break segment.  Don't escape.
          // eslint-disable-next-line prefer-destructuring
          b.string = m[0];
          b.props = {
            verbatim: true,
          };
          yield b;
        } catch {
          yield *this.#rules.breaks(m[0]);
        }
        offset = ind + m[0].length;
      }
      if (offset < line.length) {
        yield *this.#rules.breaks(line.slice(offset, line.length));
      }
    }
  }

  /**
   * Yield a succession of lines that fit, as best as possible, into the
   * possible width configured.  Lines will not have newlines appended,
   * but will be indented.  Each line will yield a Part object.
   *
   * @param {string} text The input string
   * @param {number} [firstCol=NaN] If not NaN, use this column as the start
   *   in addition to the firstCol option (if it was non-NaN).
   * @returns {Generator<Part, void, undefined>}
   */
  *parts(text, firstCol = NaN) {
    if (text.length === 0) {
      if (this.#opts.indentFirst) {
        yield {
          str: this.#indent,
          length: this.#indentWidth,
          last: true,
        };
      }
      return;
    }

    let line = this.#opts.indentFirst ? this.#indent : '';
    let cur = this.#firstIndent;
    let spaces = '';
    let spLen = 0;
    let first = true;
    let lineStart = true;

    if (!isNaN(firstCol)) {
      cur += firstCol;
    }

    for (const chunk of this.#chunks(text)) {
      // A mandatory boundary has a delimiter; the required end-of-text
      // break does not. Output delimiters are supplied by wrap().
      const chunkString = /** @type {string} */ (chunk.string);
      const hard = (this.#opts.trim === false) && chunk.required &&
        HARD_BREAK.test(chunkString);
      if (hard) {
        chunk.string = chunkString.replace(HARD_BREAK, '');
      }
      const fragments = (hard && !chunk.string) ?
        [] :
        this.#fragments(chunk, first);
      for (const frag of fragments) {
        if (this.#opts.verbose) {
          // eslint-disable-next-line no-console
          console.log({frag, line, cur, spaces, spLen});
        }
        const fs = /** @type {string} */ (frag.string);
        // All fragments are either shorter than the working width, or we're
        // configured to go over.
        const seg = frag.props?.verbatim ?
          fs :
          this.#opts.escape.call(this, fs);
        if (frag.props?.space) {
          spaces += seg;
          spLen += /** @type {number} */ (frag.props?.graphemes);
        } else {
          const nonSpLen = /** @type {number} */ (frag.props?.graphemes);
          if (first || ((this.#opts.trim === false) && lineStart)) {
            // Beginning of line.  Always add something.
            line += seg;
            cur += nonSpLen;
            first = false;
          } else if (cur + spLen + nonSpLen <= this.#opts.width) {
            // Still room.  Add pending spaces then this word.
            line += spaces;
            cur += spLen;
            line += seg;
            cur += nonSpLen;
          } else {
            // No room.  Yield the previous line and then always add something.
            yield {
              str: line,
              length: cur,
              last: false,
            };

            line = this.#indent + seg;
            cur = this.#indentWidth + nonSpLen;
          }
          lineStart = false;
          spaces = ''; // Lose any pending spaces
          spLen = 0;
        }
      }
      if (hard) {
        yield {str: line, length: cur, last: false};
        line = this.#indent;
        cur = this.#indentWidth;
        lineStart = true;
        first = false;
      }
    }
    // Left-overs.  If !first, input was all spaces.
    if (!first) {
      yield {
        str: line,
        length: cur,
        last: true,
      };
    }
  }

  /**
   * Yield a succession of lines that fit, as best as possible, into the
   * possible width configured.  Lines will not have newlines appended,
   * but will be indented.
   *
   * @param {string} text The input string
   * @param {number} [firstCol=NaN] If not NaN, use this column as the start
   *   in addition to the firstCol option (if it was non-NaN).
   * @returns {Generator<string, void, undefined>}
   */
  *lines(text, firstCol = NaN) {
    for (const {str} of this.parts(text, firstCol)) {
      yield str;
    }
  }

  /**
   * Wrap text, inserting a newline between each line.  No newline added at
   * the end.
   *
   * @param {string} text
   * @returns {string}
   */
  wrap(text) {
    return [...this.lines(text)].join(this.#opts.newline);
  }

  /**
   * Unwrap text using the isNewline and newlineReplacement options.
   *
   * @param {string} text
   * @returns
   */
  unwrap(text) {
    return text.replaceAll(
      // See: https://github.com/microsoft/TypeScript/issues/61448
      /** @type {RegExp} */ (this.#opts.isNewline),
      this.#opts.newlineReplacement
    ).trim();
  }
}
