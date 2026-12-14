import { useEffect, useRef } from "react";
import type { Result, Source } from "./api";
import { brandInfo } from "./brands";

// Model text is untrusted: it is only ever rendered as React text, with bullets,
// bold and citation buttons added around it.
function Inline({ line, count, active, onCite }: { line: string; count: number; active: number; onCite: (n: number) => void }) {
  return (
    <>
      {line.split(/(\*\*.+?\*\*|\[\d+\])/g).map((part, i) => {
        if (part.startsWith("**") && part.endsWith("**")) return <strong key={i} className="font-semibold">{part.slice(2, -2)}</strong>;
        const n = Number(part.match(/^\[(\d+)\]$/)?.[1]);
        if (n >= 1 && n <= count) {
          return (
            <button
              key={i}
              type="button"
              aria-label={`Show review ${n}`}
              onClick={() => onCite(n)}
              className={`mx-px inline-block min-w-5 rounded px-1 align-[0.12em] text-[11px] leading-[18px] font-semibold tabular-nums transition-colors ${
                active === n ? "bg-accent text-background" : "bg-accent/10 text-accent hover:bg-accent/25"
              }`}
            >
              {n}
            </button>
          );
        }
        return part;
      })}
    </>
  );
}

function Body({ text, ...props }: { text: string; count: number; active: number; onCite: (n: number) => void }) {
  const blocks: { list: boolean; lines: string[] }[] = [];
  for (const raw of text.split("\n")) {
    const bullet = raw.match(/^\s*(?:[-*•]|\d+\.)\s+(.*)$/);
    const line = bullet ? bullet[1] : raw.trim();
    if (!line) continue;
    const last = blocks.at(-1);
    if (bullet && last?.list) last.lines.push(line);
    else blocks.push({ list: Boolean(bullet), lines: [line] });
  }
  return (
    <div className="space-y-3 text-[15px] leading-7 text-foreground/90">
      {blocks.map((block, i) =>
        block.list ? (
          <ul key={i} className="list-disc space-y-2 pl-5 marker:text-muted-foreground">
            {block.lines.map((line, j) => <li key={j}><Inline line={line} {...props} /></li>)}
          </ul>
        ) : (
          <p key={i}><Inline line={block.lines[0]} {...props} /></p>
        ),
      )}
    </div>
  );
}

function Review({ source, active }: { source: Source; active: boolean }) {
  return (
    <article
      data-review={source.number}
      className={`border-b border-l-2 px-5 py-4 transition-colors last:border-b-0 ${active ? "border-l-accent bg-accent/[0.07]" : "border-l-transparent"}`}
    >
      <header className="flex items-center justify-between gap-3 text-sm">
        <span className="flex items-center gap-2 font-medium">
          <span className="size-2 rounded-full" style={{ background: brandInfo(source.brand)?.color }} />
          <span className="text-muted-foreground tabular-nums">{source.number}</span>
          {source.brand}
        </span>
        <span role="img" aria-label={`${source.rating} of 5 stars`} className="tracking-wider whitespace-nowrap text-[#f2b84b]">
          {"★".repeat(source.rating)}
          <span className="text-border">{"★".repeat(5 - source.rating)}</span>
        </span>
      </header>
      <p className="mt-1 truncate text-xs text-muted-foreground" title={source.product}>
        {[source.date, source.product].filter(Boolean).join(", ")}
      </p>
      <p className="mt-2 text-sm leading-6 whitespace-pre-line break-words text-foreground/80">
        {source.text.replace(/<br\s*\/?>/gi, "\n")}
      </p>
    </article>
  );
}

type Props = {
  result: Result | null;
  pending: string;
  error: string;
  active: number;
  onCite: (n: number) => void;
};

export function Answer({ result, pending, error, active, onCite }: Props) {
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const box = list.current;
    if (!box) return;
    const card = box.querySelector<HTMLElement>(`[data-review="${active}"]`);
    if (!card) {
      box.scrollTo({ top: 0 });
      return;
    }
    box.scrollTo({ top: card.offsetTop - box.offsetTop, behavior: "smooth" });
    if (window.innerWidth < 900) card.scrollIntoView({ block: "nearest" });
  }, [active, result]);

  const shown = !pending && !error ? result : null;
  return (
    <section aria-live="polite" className="grid overflow-hidden rounded-xl border bg-surface min-[900px]:grid-cols-[6fr_5fr]">
      <div id="answer" className="min-h-56 p-6 min-[900px]:border-r">
        {pending && (
          <>
            <h2 className="text-lg font-medium">{pending}</h2>
            <p className="mt-4 animate-pulse text-sm text-muted-foreground">Reading the reviews…</p>
          </>
        )}
        {error && !pending && <p className="text-sm">{error}</p>}
        {shown && (
          <div key={shown.question + shown.text} className="arrive">
            <h2 className="mb-4 text-lg leading-snug font-medium text-balance">{shown.question}</h2>
            <Body text={shown.text} count={shown.sources.length} active={active} onCite={onCite} />
            {shown.uncited && <p className="mt-4 text-sm text-muted-foreground">This answer cites no review, so treat it with care.</p>}
            {shown.run_date && (
              <p className="mt-5 text-sm text-muted-foreground">
                A saved answer from the evaluation run on {shown.run_date}.
              </p>
            )}
          </div>
        )}
      </div>
      <div ref={list} className="relative max-h-[30rem] overflow-y-auto border-t min-[900px]:border-t-0">
        {shown?.sources.map((source) => <Review key={source.number} source={source} active={active === source.number} />)}
        {!shown && <p className="p-5 text-sm text-muted-foreground">The reviews behind the answer appear here.</p>}
      </div>
    </section>
  );
}
