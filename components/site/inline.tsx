// Small inline renderers shared by the pages: approved copy carries markdown
// links ([text](url)) inside body strings, and paragraphs separated by blank
// lines. These helpers turn them into real elements. When a caller passes
// knownPaths, a route path the copy wrote flat ("our /privacy/ page") renders
// as a link to that page; the visible text is unchanged.
import type { ReactNode } from "react";

const MD_LINK = /\[([^\]]+)\]\(([^)\s]+)\)/g;
const BARE_PATH = /(^|[\s(])((?:\/[a-z0-9][a-z0-9-]*)+\/?)(?=$|[\s.,;:!?)\u2019\u201b\u201c\u201d\u2013\u2014])/g;

export function renderInline(
  text: string,
  keyBase = "i",
  knownPaths?: ReadonlySet<string>,
): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let n = 0;
  MD_LINK.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = MD_LINK.exec(text)) !== null) {
    if (m.index > last) pushPlain(out, text.slice(last, m.index), `${keyBase}-t`, knownPaths);
    out.push(
      <a key={`${keyBase}-${n++}`} href={m[2]}>
        {m[1]}
      </a>,
    );
    last = m.index + m[0].length;
  }
  if (last < text.length) pushPlain(out, text.slice(last), `${keyBase}-t`, knownPaths);
  return out;
}

// Linkifies bare internal route paths in a plain-text segment. Only a path
// that names one of the site's published routes becomes a link; everything
// else is left exactly as the copy wrote it.
function pushPlain(
  out: ReactNode[],
  segment: string,
  keyBase: string,
  knownPaths?: ReadonlySet<string>,
) {
  if (!knownPaths || knownPaths.size === 0 || !segment) {
    if (segment) out.push(segment);
    return;
  }
  let last = 0;
  let n = 0;
  BARE_PATH.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = BARE_PATH.exec(segment)) !== null) {
    const path = m[2];
    if (!knownPaths.has(path)) continue;
    const start = m.index + m[1].length;
    if (start > last) out.push(segment.slice(last, start));
    out.push(
      <a key={`${keyBase}-${n++}`} href={path}>
        {path}
      </a>,
    );
    last = start + path.length;
  }
  if (last < segment.length) out.push(segment.slice(last));
}

export function Paragraphs({
  text,
  knownPaths,
}: {
  text: string;
  knownPaths?: ReadonlySet<string>;
}) {
  const parts = text.split(/\n\n+/);
  return (
    <>
      {parts.map((p, i) => (
        <p key={i}>{renderInline(p, `p${i}`, knownPaths)}</p>
      ))}
    </>
  );
}
