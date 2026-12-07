/**
 * Content the SDK shows from the server: HTML the server has already
 * rendered and sanitized, or plain text. The SDK never sanitizes or
 * renders Markdown itself, so any other HTML field in a response
 * (`html_string`, an older backend, a proxy, a mocked response) is
 * never inserted into the host page.
 */
export type ServerContent =
  | { kind: 'html'; html: string }
  | { kind: 'text'; text: string };

/**
 * Pick the server-sanitized HTML when the response carries it as a
 * non-empty string; otherwise fall back to the plain-text field, shown
 * as text.
 */
export const chooseServerContent = (
  sanitizedHtml: unknown,
  plainText: unknown
): ServerContent => {
  if (typeof sanitizedHtml === 'string' && sanitizedHtml.trim() !== '') {
    return { kind: 'html', html: sanitizedHtml };
  }
  return {
    kind: 'text',
    text: typeof plainText === 'string' ? plainText : ''
  };
};
