import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Answer } from "./Answer";
import { askQuestion, getOverview, LIVE_APP, STATIC, type Overview, type Result } from "./api";
import { brandInfo } from "./brands";
import { StarsChart, WordsChart, YearChart } from "./Charts";

const REPO = "https://github.com/boosquack/consumer-review-rag";
const EXAMPLES = [
  { q: "Does Head & Shoulders actually get rid of dandruff?", brand: "Head & Shoulders", band: "" },
  { q: "Do reviewers say the new Pantene formula is worse than the old one?", brand: "Pantene", band: "low" },
  { q: "Is it worth the price or too expensive for the size?", brand: "", band: "mid" },
  { q: "Did the package arrive leaking or with a broken bottle?", brand: "", band: "" },
];
const BANDS = [["", "All stars"], ["low", "1–2★"], ["mid", "3★"], ["high", "4–5★"]];

function Segmented({ label, name, options, value, onChange }: { label: string; name: string; options: string[][]; value: string; onChange: (v: string) => void }) {
  return (
    <fieldset className="flex max-w-full flex-wrap gap-0.5 rounded-lg border bg-surface p-0.5">
      <legend className="sr-only">{label}</legend>
      {options.map(([option, text]) => (
        <label key={option}>
          <input type="radio" name={name} value={option} checked={value === option} onChange={() => onChange(option)} className="peer sr-only" />
          <span className="block rounded-md px-3 py-1 text-[13px] text-muted-foreground transition-colors peer-checked:bg-muted peer-checked:text-foreground peer-focus-visible:outline-2 peer-focus-visible:outline-accent hover:text-foreground">
            {text}
          </span>
        </label>
      ))}
    </fieldset>
  );
}

function Section({ id, title, note, children }: { id: string; title: string; note: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-20 pt-24">
      <h2 className="text-2xl font-medium tracking-tight">{title}</h2>
      <p className="mt-2 mb-6 max-w-[68ch] text-sm leading-6 text-muted-foreground">{note}</p>
      {children}
    </section>
  );
}

function Scores({ evaluation }: { evaluation: NonNullable<Overview["evaluation"]> }) {
  const rows = [
    { ...evaluation.found, label: "Found a relevant review", detail: "Answerable questions where at least one retrieved review was on topic." },
    { ...evaluation.declined, label: "Declined what it cannot answer", detail: "Questions the reviews do not cover." },
    { ...evaluation.supported, label: "Fully backed by the cited reviews", detail: "Graded by the AI agent that built the project, not an independent reviewer." },
    { ...evaluation.cited, label: "Citations point to real reviews", detail: "This alone does not show that the review supports the sentence." },
  ];
  return (
    <ul className="divide-y rounded-xl border bg-surface">
      {rows.map((row) => (
        <li key={row.label} className="grid items-center gap-x-8 gap-y-3 px-6 py-5 min-[760px]:grid-cols-[1fr_minmax(0,20rem)_4rem]">
          <div>
            <p className="text-[15px] font-medium">{row.label}</p>
            <p className="mt-1 text-sm text-muted-foreground">{row.detail}</p>
          </div>
          {/* One segment per test question. */}
          <div className="flex gap-1" aria-hidden="true">
            {Array.from({ length: row.of }, (_, i) => (
              <span key={i} className={`h-6 flex-1 rounded-sm ${i < row.n ? "bg-accent" : "bg-muted"}`} />
            ))}
          </div>
          <p className="text-lg tabular-nums min-[760px]:text-right">{row.n}/{row.of}</p>
        </li>
      ))}
    </ul>
  );
}

function Tables({ data }: { data: Overview }) {
  const cell = "border-b px-3 py-1.5 text-right first:text-left";
  const years = [...new Set(data.brands.flatMap((b) => b.years.map((r) => r.year)))].sort();
  return (
    <details className="mt-4 text-sm">
      <summary className="cursor-pointer text-muted-foreground hover:text-foreground">See the numbers as tables</summary>
      <div className="mt-3 space-y-6 overflow-x-auto tabular-nums">
        <table className="w-full">
          <caption className="pb-2 text-left font-medium">Stars, and words mentioned in low-star reviews</caption>
          <thead>
            <tr>
              <th className={cell}>Brand</th>
              {[1, 2, 3, 4, 5].map((s) => <th key={s} className={cell}>{s}★</th>)}
              {data.brands[0].themes.map((t) => <th key={t.word} className={cell}>{t.word}</th>)}
            </tr>
          </thead>
          <tbody>
            {data.brands.map((b) => (
              <tr key={b.name}>
                <td className={cell}>{b.name}</td>
                {b.stars.map((v, i) => <td key={i} className={cell}>{v.toFixed(1)}%</td>)}
                {data.brands[0].themes.map((t) => <td key={t.word} className={cell}>{b.themes.find((x) => x.word === t.word)!.pct.toFixed(1)}%</td>)}
              </tr>
            ))}
          </tbody>
        </table>
        <table className="w-full">
          <caption className="pb-2 text-left font-medium">Reviews and average stars per year</caption>
          <thead>
            <tr>
              <th className={cell}>Year</th>
              {data.brands.map((b) => <th key={b.name} className={cell}>{b.name}</th>)}
            </tr>
          </thead>
          <tbody>
            {years.map((year) => (
              <tr key={year}>
                <td className={cell}>{year}</td>
                {data.brands.map((b) => {
                  const row = b.years.find((r) => r.year === year);
                  return <td key={b.name} className={cell}>{row ? row.reviews.toLocaleString("en-US") : 0}{row?.rating != null && ` (${row.rating.toFixed(2)}★)`}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

export default function App() {
  const [data, setData] = useState<Overview | null>(null);
  const [question, setQuestion] = useState("");
  const [brand, setBrand] = useState("");
  const [band, setBand] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const [active, setActive] = useState(0);
  const [measure, setMeasure] = useState<"reviews" | "rating">("reviews");

  useEffect(() => {
    getOverview()
      .then((overview) => {
        setData(overview);
        setResult((current) => current ?? overview.sample);
      })
      .catch(() => setError("The review data did not load. Refresh the page to try again."));
  }, []);

  async function ask(text: string, forBrand = brand, forBand = band) {
    if (pending || !text.trim()) return;
    setPending(text.trim());
    setError("");
    setActive(0);
    document.getElementById("answer")?.scrollIntoView({ block: "nearest" });
    try {
      setResult(await askQuestion(text.trim(), forBrand, forBand));
    } catch (problem) {
      setError((problem as Error).message);
    } finally {
      setPending("");
    }
  }

  function pick(example: (typeof EXAMPLES)[number]) {
    if (STATIC) {
      setActive(0);
      setResult(data?.saved?.find((r) => r.question === example.q) ?? null);
      return;
    }
    setQuestion(example.q);
    setBrand(example.brand);
    setBand(example.band);
    void ask(example.q, example.brand, example.band);
  }

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void ask(question);
  };

  return (
    <>
      <header className="sticky top-0 z-30 border-b bg-background/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-5 py-3.5">
          <a href="#ask" className="flex items-center gap-2.5 text-sm font-medium">
            <span className="size-2.5 rounded-full bg-accent shadow-[0_0_12px_var(--color-accent)]" />
            Haircare Review Intelligence
          </a>
          <nav aria-label="Sections" className="flex gap-6 text-[13px] text-muted-foreground">
            {[["#brands", "Brands"], ["#trends", "Trends"], ["#quality", "Accuracy"], [REPO, "Code"]].map(([href, text]) => (
              <a key={href} href={href} className="transition-colors hover:text-foreground">{text}</a>
            ))}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5">
        <section id="ask" className="scroll-mt-20 pt-16 pb-10">
          <h1 className="max-w-[18ch] text-4xl leading-[1.05] font-medium tracking-[-0.03em] text-balance min-[700px]:text-6xl">
            What do {data ? data.total_reviews.toLocaleString("en-US") : "thousands of"} haircare reviews actually say?
          </h1>
          <p className="mt-5 max-w-[58ch] leading-7 text-muted-foreground">
            {STATIC ? "Pick a question about" : "Ask about"} Head &amp; Shoulders, Pantene or Herbal Essences. Answers are written from real Amazon reviews, with numbered links back to them.
          </p>

          {!STATIC && (
          <form onSubmit={submit} className="mt-9">
            <div className="flex gap-2 rounded-xl border bg-surface p-1.5 shadow-[0_0_60px_-20px_rgb(110_231_216/0.35)] focus-within:border-accent/60">
              <label htmlFor="question" className="sr-only">Your question</label>
              <input
                id="question"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                maxLength={300}
                autoComplete="off"
                placeholder="What do shoppers say about dandruff?"
                className="min-w-0 flex-1 bg-transparent px-3 text-base outline-none placeholder:text-muted-foreground"
              />
              <button type="submit" disabled={Boolean(pending)} className="rounded-lg bg-foreground px-5 py-2.5 text-sm font-medium text-background transition-opacity hover:opacity-85 disabled:opacity-50">
                Ask
              </button>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <Segmented label="Brand" name="brand" value={brand} onChange={setBrand} options={[["", "All brands"], ...(data?.brands.map((b) => [b.name, b.name]) ?? [])]} />
              <Segmented label="Stars" name="band" value={band} onChange={setBand} options={BANDS} />
            </div>
          </form>
          )}

          <ul className={`${STATIC ? "mt-9" : "mt-6"} flex flex-wrap gap-x-6 gap-y-2 text-sm`}>
            {EXAMPLES.map((example) => (
              <li key={example.q}>
                <button
                  type="button"
                  aria-pressed={STATIC ? result?.question === example.q : undefined}
                  className="text-left text-muted-foreground underline decoration-border underline-offset-4 transition-colors hover:text-foreground hover:decoration-accent aria-pressed:text-foreground aria-pressed:decoration-accent"
                  onClick={() => pick(example)}
                >
                  {example.q}
                </button>
              </li>
            ))}
          </ul>

          {STATIC && (
            <p className="mt-7 text-sm text-muted-foreground">
              <a href={LIVE_APP} className="mr-3 inline-block rounded-lg bg-foreground px-4 py-2 font-medium text-background transition-opacity hover:opacity-85">
                Ask your own question
              </a>
              Opens the live app.
            </p>
          )}
        </section>

        <Answer result={result} pending={pending} error={error} active={active} onCite={setActive} />

        {data && (
          <>
            <Section id="brands" title="Three brands, side by side" note="Star ratings are nearly the same everywhere. What low-star reviewers mention differs more.">
              <div className="rounded-xl border bg-surface">
                <div className="grid divide-y border-b min-[760px]:grid-cols-3 min-[760px]:divide-x min-[760px]:divide-y-0">
                  {data.brands.map((b) => (
                    <div key={b.name} className="px-6 py-5">
                      <p className="flex items-center gap-2 text-sm">
                        <span className="size-2 rounded-full" style={{ background: brandInfo(b.name).color }} />
                        {b.name}
                      </p>
                      <p className="mt-3 text-4xl font-medium tracking-tight tabular-nums">
                        {b.mean_rating.toFixed(2)}
                        <span className="ml-2 text-sm font-normal tracking-normal text-muted-foreground">average stars</span>
                      </p>
                      <p className="mt-1 text-sm text-muted-foreground">{b.reviews.toLocaleString("en-US")} reviews, {Math.round(b.stars[0])}% one-star</p>
                    </div>
                  ))}
                </div>
                <div className="p-5">
                  <h3 className="mb-4 text-sm font-medium">Percent of 1–2★ reviews that mention each word</h3>
                  <WordsChart data={data} />
                </div>
              </div>
            </Section>

            <Section id="trends" title="How reviews changed over time" note={`${data.first_year} to ${data.last_year}. Click a brand in a legend to isolate it.`}>
              <div className="rounded-xl border bg-surface">
                <div className="p-5">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                    <h3 className="text-sm font-medium">{measure === "reviews" ? "Reviews per year" : "Average stars per year"}</h3>
                    <Segmented label="Yearly measure" name="measure" value={measure} onChange={(v) => setMeasure(v as "reviews" | "rating")} options={[["reviews", "Volume"], ["rating", "Average stars"]]} />
                  </div>
                  <YearChart data={data} measure={measure} />
                  <p className="mt-3 text-xs leading-5 text-muted-foreground">
                    {measure === "reviews"
                      ? `${data.last_year} is a part year. Spikes may reflect launches or review campaigns, which this data cannot confirm.`
                      : `The axis starts at 3 stars. Years with fewer than 30 reviews for a brand are left out. ${data.last_year} is a part year.`}
                  </p>
                </div>
                <div className="border-t p-5">
                  <h3 className="mb-4 text-sm font-medium">Share of reviews by star rating</h3>
                  <StarsChart data={data} />
                </div>
              </div>
              <Tables data={data} />
            </Section>

            {data.evaluation && (
              <Section id="quality" title="How accurate is it?" note={`Measured on ${data.evaluation.questions} hand-written test questions. That is a small set, so read these as a check, not a guarantee.`}>
                <Scores evaluation={data.evaluation} />
                <p className="mt-5 max-w-[68ch] text-sm leading-6 text-muted-foreground">
                  It still fails in places. A brand name in the question can crowd out reviews that are on topic, and reading only six reviews per question can overstate how common something is.{" "}
                  <a href={`${REPO}/blob/main/eval/results.md`} className="text-foreground underline underline-offset-4">Read the full evaluation</a>
                </p>
              </Section>
            )}
          </>
        )}
      </main>

      <footer className="mt-24 border-t">
        <p className="mx-auto max-w-6xl px-5 py-8 text-xs leading-6 text-muted-foreground">
          Built by Joshua Alvarez with sentence-transformers, ChromaDB and Groq. Charts from{" "}
          <a href="https://evilcharts.com" className="underline underline-offset-4">EvilCharts</a>. Reviews come from the public{" "}
          <a href="https://arxiv.org/abs/2403.03952" className="underline underline-offset-4">Amazon Reviews 2023</a> dataset and are not a sample of all shoppers.
        </p>
      </footer>
    </>
  );
}
