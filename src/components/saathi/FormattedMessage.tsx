"use client";

import type { ReactNode } from "react";

interface FormattedMessageProps {
  content: string;
}

function isSafeUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Parses inline markdown: **bold**, *italic*, `code`, and [label](url).
 * Never uses dangerouslySetInnerHTML; returns React nodes only.
 */
function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  // Match order: inline code, link, bold, italic
  const tokenRegex =
    /(`[^`]+`|\[[^\]]+\]\(([^)\s]+)\)|\*\*[^*]+\*\*|\*[^*]+\*)/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let tokenIdx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    const token = match[0];
    const key = `${keyPrefix}-${tokenIdx++}`;

    if (token.startsWith("`") && token.endsWith("`")) {
      nodes.push(
        <code
          key={key}
          className="rounded-md bg-neutral-100 dark:bg-neutral-800 px-1.5 py-0.5 font-mono text-[12.5px] text-neutral-900 dark:text-neutral-100 border border-neutral-200 dark:border-neutral-700"
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith("[")) {
      const closeBracket = token.indexOf("](");
      const label = token.slice(1, closeBracket);
      const url = token.slice(closeBracket + 2, -1);
      if (isSafeUrl(url)) {
        nodes.push(
          <a
            key={key}
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium underline decoration-neutral-400 underline-offset-2 hover:decoration-neutral-900 dark:hover:decoration-neutral-100"
          >
            {label}
          </a>,
        );
      } else {
        nodes.push(label);
      }
    } else if (token.startsWith("**") && token.endsWith("**")) {
      nodes.push(
        <strong key={key} className="font-semibold text-neutral-950 dark:text-white">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      nodes.push(
        <em key={key} className="italic">
          {token.slice(1, -1)}
        </em>,
      );
    }

    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  return /^\|?(\s*:?-+:?\s*\|)+\s*:?-+:?\s*\|?$/.test(trimmed);
}

function parseTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split("|").map((cell) => cell.trim());
}

export function FormattedMessage({ content }: FormattedMessageProps) {
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];

  let i = 0;
  let blockIdx = 0;

  while (i < lines.length) {
    const line = lines[i] ?? "";
    const trimmed = line.trim();

    // Blank line
    if (trimmed === "") {
      i++;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith("```")) {
      const lang = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !(lines[i] ?? "").trim().startsWith("```")) {
        codeLines.push(lines[i] ?? "");
        i++;
      }
      if (i < lines.length) i++; // skip closing ```
      blocks.push(
        <pre
          key={`b-${blockIdx++}`}
          className="overflow-x-auto rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-neutral-100/90 dark:bg-neutral-900/90 p-3.5 font-mono text-[12.5px] leading-relaxed text-neutral-900 dark:text-neutral-100"
          aria-label={lang ? `${lang} code block` : "Code block"}
        >
          <code>{codeLines.join("\n")}</code>
        </pre>,
      );
      continue;
    }

    // Horizontal rule
    if (/^---+$/.test(trimmed)) {
      blocks.push(
        <hr
          key={`b-${blockIdx++}`}
          className="my-2 border-neutral-200 dark:border-neutral-800"
        />,
      );
      i++;
      continue;
    }

    // Headings (#, ##, ###)
    const headingMatch = /^(#{1,3})\s+(.+)$/.exec(trimmed);
    if (headingMatch && headingMatch[1] && headingMatch[2]) {
      const level = headingMatch[1].length;
      const text = headingMatch[2];
      const key = `b-${blockIdx++}`;
      if (level === 1) {
        blocks.push(
          <h2
            key={key}
            className="text-[16px] font-bold tracking-tight text-neutral-950 dark:text-white pt-1"
          >
            {renderInline(text, key)}
          </h2>,
        );
      } else if (level === 2) {
        blocks.push(
          <h3
            key={key}
            className="text-[15px] font-bold tracking-tight text-neutral-950 dark:text-white pt-1"
          >
            {renderInline(text, key)}
          </h3>,
        );
      } else {
        blocks.push(
          <h4
            key={key}
            className="text-[14px] font-semibold text-neutral-900 dark:text-neutral-100 pt-0.5"
          >
            {renderInline(text, key)}
          </h4>,
        );
      }
      i++;
      continue;
    }

    // Pipe-delimited Markdown table
    if (
      trimmed.includes("|") &&
      i + 1 < lines.length &&
      isTableSeparator(lines[i + 1] ?? "")
    ) {
      const headers = parseTableRow(trimmed);
      i += 2; // skip header + separator
      const rows: string[][] = [];
      while (
        i < lines.length &&
        (lines[i] ?? "").trim().includes("|") &&
        (lines[i] ?? "").trim() !== ""
      ) {
        rows.push(parseTableRow(lines[i] ?? ""));
        i++;
      }
      const key = `b-${blockIdx++}`;
      blocks.push(
        <div
          key={key}
          className="overflow-x-auto rounded-2xl border border-neutral-200 dark:border-neutral-800"
        >
          <table className="w-full border-collapse text-left text-[13px]">
            <thead className="bg-neutral-100/80 dark:bg-neutral-800/80">
              <tr>
                {headers.map((h, hIdx) => (
                  <th
                    key={`${key}-h-${hIdx}`}
                    className="border-b border-neutral-200 dark:border-neutral-700 px-3 py-2 font-semibold text-neutral-900 dark:text-neutral-100"
                  >
                    {renderInline(h, `${key}-h-${hIdx}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rIdx) => (
                <tr
                  key={`${key}-r-${rIdx}`}
                  className="border-b last:border-b-0 border-neutral-200/70 dark:border-neutral-800/70"
                >
                  {headers.map((_, cIdx) => (
                    <td
                      key={`${key}-c-${rIdx}-${cIdx}`}
                      className="px-3 py-2 text-neutral-800 dark:text-neutral-200"
                    >
                      {renderInline(row[cIdx] ?? "", `${key}-c-${rIdx}-${cIdx}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    // Unordered list (- or *)
    if (/^[-*]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test((lines[i] ?? "").trim())) {
        items.push((lines[i] ?? "").trim().replace(/^[-*]\s+/, ""));
        i++;
      }
      const key = `b-${blockIdx++}`;
      blocks.push(
        <ul key={key} className="list-disc space-y-1 pl-5">
          {items.map((item, idx) => (
            <li key={`${key}-li-${idx}`} className="leading-relaxed">
              {renderInline(item, `${key}-li-${idx}`)}
            </li>
          ))}
        </ul>,
      );
      continue;
    }

    // Ordered list (1. )
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test((lines[i] ?? "").trim())) {
        items.push((lines[i] ?? "").trim().replace(/^\d+\.\s+/, ""));
        i++;
      }
      const key = `b-${blockIdx++}`;
      blocks.push(
        <ol key={key} className="list-decimal space-y-1 pl-5">
          {items.map((item, idx) => (
            <li key={`${key}-li-${idx}`} className="leading-relaxed">
              {renderInline(item, `${key}-li-${idx}`)}
            </li>
          ))}
        </ol>,
      );
      continue;
    }

    // Paragraph: collect contiguous non-special lines
    const paraLines: string[] = [];
    while (i < lines.length) {
      const cur = (lines[i] ?? "").trim();
      if (
        cur === "" ||
        cur.startsWith("```") ||
        /^---+$/.test(cur) ||
        /^#{1,3}\s+/.test(cur) ||
        /^[-*]\s+/.test(cur) ||
        /^\d+\.\s+/.test(cur) ||
        (cur.includes("|") &&
          i + 1 < lines.length &&
          isTableSeparator(lines[i + 1] ?? ""))
      ) {
        break;
      }
      paraLines.push(cur);
      i++;
    }
    const key = `b-${blockIdx++}`;
    blocks.push(
      <p key={key} className="leading-relaxed">
        {renderInline(paraLines.join(" "), key)}
      </p>,
    );
  }

  return (
    <div className="space-y-2.5 text-[14px] text-neutral-900 dark:text-neutral-100">
      {blocks}
    </div>
  );
}
