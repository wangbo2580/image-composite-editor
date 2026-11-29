// Small inline renderers shared by the pages: approved copy carries markdown
// links ([text](url)) inside body strings, and paragraphs separated by blank
// lines. These helpers turn them into real elements.
import type { ReactNode } from "react";

const MD_LINK = /\[([^\]]+)\]\(([^)\s]+)\)/g;

export function renderInline(text: string, keyBase = "i"): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let n = 0;
  MD_LINK.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = MD_LINK.exec(text)) !== null) {
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push(
      <a key={`${keyBase}-${n++}`} href={m[2]}>
        {m[1]}
      </a>,
    );
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function Paragraphs({ text }: { text: string }) {
  const parts = text.split(/\n\n+/);
  return (
    <>
      {parts.map((p, i) => (
        <p key={i}>{renderInline(p, `p${i}`)}</p>
      ))}
    </>
  );
}
