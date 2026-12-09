/** A tool answer given in two forms (see TextWithData). */

/**
 * An answer read two ways: `text` for people and models (its content), `data` for code (its
 * structuredContent, following the tool's outputSchema). For the tools whose answer was always
 * prose, so that text stays as it was while a code-mode script gets the data.
 */
class TextWithData {
  readonly text: string;
  readonly data: object;

  constructor(text: string, data: object) {
    this.text = text;
    this.data = data;
  }
}

export { TextWithData };
