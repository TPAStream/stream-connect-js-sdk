import { Fragment } from 'react';
import type { ServerContent } from '../services/serverContent';

interface ServerSanitizedHtmlProps {
  html: string;
  className?: string;
}

/**
 * The one place the SDK inserts HTML into the host page. Pass only a
 * field the server has rendered and sanitized (`article_html`,
 * `sanitized_html`).
 */
export const ServerSanitizedHtml = ({
  html,
  className
}: ServerSanitizedHtmlProps) => (
  <div
    className={className}
    // biome-ignore lint/security/noDangerouslySetInnerHtml: the server sanitized this HTML
    dangerouslySetInnerHTML={{ __html: html }}
  />
);

interface ServerContentViewProps {
  content: ServerContent;
  className?: string;
}

/**
 * Server-sanitized HTML as HTML; anything else as plain text with its
 * line breaks kept. The breaks are `<br>` elements rather than a CSS
 * rule, so they survive the headless bundle, which ships no styles.
 */
export const ServerContentView = ({
  content,
  className
}: ServerContentViewProps) =>
  content.kind === 'html' ? (
    <ServerSanitizedHtml html={content.html} className={className} />
  ) : (
    <div className={className}>
      {content.text.split(/\r?\n/).map((line, idx) => (
        <Fragment key={idx}>
          {idx > 0 && <br />}
          {line}
        </Fragment>
      ))}
    </div>
  );
