"use client";

import type { ReactNode } from "react";

/**
 * Minimal, safe Markdown subset for coach replies: bold, italic, inline code,
 * headings, dash/star/bullet lists, numbered lists, paragraphs.
 * Rendered as React nodes (never innerHTML), so model output cannot inject markup.
 */
function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const tok = m[0];
    if (tok.startsWith("**")) {
      out.push(<strong key={`${keyPrefix}-b${i++}`}>{tok.slice(2, -2)}</strong>);
    } else if (tok.startsWith("`")) {
      out.push(<code key={`${keyPrefix}-c${i++}`} className="og-code">{tok.slice(1, -1)}</code>);
    } else {
      out.push(<em key={`${keyPrefix}-i${i++}`}>{tok.slice(1, -1)}</em>);
    }
    last = m.index + tok.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export default function CoachMarkdown({ text }: { text: string }) {
  const lines = text.split(/\r?\n/);
  const blocks: ReactNode[] = [];
  let para: string[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  let key = 0;

  const flushPara = () => {
    if (!para.length) return;
    const joined = para.join(" ").trim();
    if (joined) blocks.push(<p key={key++} style={{ margin: "0 0 8px" }}>{renderInline(joined, `p${key}`)}</p>);
    para = [];
  };
  const flushList = () => {
    if (!list) return;
    const items = list.items.map((item, i) => <li key={i} style={{ marginBottom: 3 }}>{renderInline(item, `li${key}-${i}`)}</li>);
    blocks.push(
      list.ordered
        ? <ol key={key++} style={{ margin: "0 0 8px", paddingLeft: 20 }}>{items}</ol>
        : <ul key={key++} style={{ margin: "0 0 8px", paddingLeft: 20 }}>{items}</ul>,
    );
    list = null;
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushPara();
      flushList();
      continue;
    }
    const heading = line.match(/^#{1,4}\s+(.*)$/);
    if (heading) {
      flushPara();
      flushList();
      blocks.push(<strong key={key++} style={{ display: "block", margin: "4px 0 6px" }}>{renderInline(heading[1], `h${key}`)}</strong>);
      continue;
    }
    const bullet = line.match(/^[-*•]\s+(.*)$/);
    const numbered = line.match(/^\d+[.)]\s+(.*)$/);
    if (bullet || numbered) {
      flushPara();
      const ordered = !!numbered;
      if (!list || list.ordered !== ordered) {
        flushList();
        list = { ordered, items: [] };
      }
      list.items.push((bullet ?? numbered)![1]);
      continue;
    }
    flushList();
    para.push(line);
  }
  flushPara();
  flushList();

  return <div className="og-coach-md">{blocks}</div>;
}
