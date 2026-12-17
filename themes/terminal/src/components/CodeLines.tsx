import type { CodeLine, SynToken } from '../codeDisguise';

export function SynTokens({ tokens }: { tokens: SynToken[] }) {
  return (
    <>
      {tokens.map((tok, i) =>
        tok.k === 'plain' ? (
          <span key={i}>{tok.t}</span>
        ) : (
          <span key={i} class={`ld-term-syn-${tok.k}`}>
            {tok.t}
          </span>
        )
      )}
    </>
  );
}

export function padLineNo(n: number): string {
  return String(n).padStart(3, ' ');
}

export function CodeBlockLines({
  lines,
  dimmed = true,
}: {
  lines: CodeLine[];
  dimmed?: boolean;
}) {
  return (
    <div class={`ld-term-code-scaffold${dimmed ? ' is-dim' : ''}`} aria-hidden="true">
      {lines.map((line) => (
        <div
          key={line.lineNo}
          class={`ld-term-code-line${line.diff === '+' ? ' is-diff-add' : line.diff === '-' ? ' is-diff-del' : ''}`}
        >
          <span class="ld-term-gutter">{padLineNo(line.lineNo)}</span>
          <span class="ld-term-diff-sig">{line.diff || ' '}</span>
          <span class="ld-term-code-src">
            {line.tokens.length > 0 ? <SynTokens tokens={line.tokens} /> : ' '}
          </span>
        </div>
      ))}
    </div>
  );
}
