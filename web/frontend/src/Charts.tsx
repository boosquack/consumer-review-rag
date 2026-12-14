import { useEffect, useRef, useState, type ReactNode } from "react";
import { EvilAreaChart } from "@/registry/charts/recharts-area-chart";
import { EvilBarChart } from "@/registry/charts/recharts-bar-chart";
import { EvilLineChart } from "@/registry/charts/recharts-line-chart";
import type { Overview } from "./api";
import { brandInfo, chartConfig } from "./brands";

const KEYS = ["hs", "pantene", "herbal"] as const;

// Mounts a chart when it scrolls into view, so its intro animation is seen.
function WhenVisible({ children, height }: { children: ReactNode; height: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => entry.isIntersecting && setSeen(true), { rootMargin: "-60px" });
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  return <div ref={ref} className={`${height} flex flex-col`}>{seen && children}</div>;
}

const byBrand = (data: Overview, value: (brand: Overview["brands"][number]) => number | null) =>
  Object.fromEntries(data.brands.map((b) => [brandInfo(b.name).key, value(b)]));

export function WordsChart({ data }: { data: Overview }) {
  const rows = data.brands[0].themes
    .map((t) => t.word)
    .map((word) => ({ word, ...byBrand(data, (b) => b.themes.find((t) => t.word === word)!.pct) }))
    .sort((a, b) => sum(b) - sum(a)) as Record<string, string | number>[];
  return (
    <WhenVisible height="h-80">
      <EvilBarChart data={rows} config={chartConfig} className="h-full aspect-auto" barRadius={3} barCategoryGap={18} barGap={3}>
        <EvilBarChart.Grid />
        <EvilBarChart.XAxis dataKey="word" />
        <EvilBarChart.YAxis tickFormatter={(v: number) => `${v}%`} width={38} domain={[0, 25]} ticks={[0, 5, 10, 15, 20, 25]} />
        <EvilBarChart.Tooltip variant="frosted-glass" />
        <EvilBarChart.Legend isClickable />
        {KEYS.map((key) => <EvilBarChart.Bar key={key} dataKey={key} variant="default" isClickable />)}
      </EvilBarChart>
    </WhenVisible>
  );
}

const sum = (row: object) => Object.values(row).reduce<number>((t, v) => t + (typeof v === "number" ? v : 0), 0);

export function StarsChart({ data }: { data: Overview }) {
  const rows = [1, 2, 3, 4, 5].map((star) => ({ star: `${star}★`, ...byBrand(data, (b) => b.stars[star - 1]) })) as Record<string, string | number>[];
  return (
    <WhenVisible height="h-72">
      <EvilBarChart data={rows} config={chartConfig} className="h-full aspect-auto" barRadius={3} barCategoryGap={14} barGap={2}>
        <EvilBarChart.Grid />
        <EvilBarChart.XAxis dataKey="star" />
        <EvilBarChart.YAxis tickFormatter={(v: number) => `${v}%`} width={38} domain={[0, 80]} ticks={[0, 20, 40, 60, 80]} />
        <EvilBarChart.Tooltip variant="frosted-glass" />
        <EvilBarChart.Legend isClickable />
        {KEYS.map((key) => <EvilBarChart.Bar key={key} dataKey={key} isClickable />)}
      </EvilBarChart>
    </WhenVisible>
  );
}

export function YearChart({ data, measure }: { data: Overview; measure: "reviews" | "rating" }) {
  const rows = Array.from({ length: data.last_year - data.first_year + 1 }, (_, i) => data.first_year + i).map((year) => ({
    year: String(year),
    ...byBrand(data, (b) => {
      const row = b.years.find((r) => r.year === year);
      return measure === "reviews" ? (row?.reviews ?? 0) : (row?.rating ?? null);
    }),
  })) as Record<string, string | number>[];

  return (
    <WhenVisible height="h-80">
      {measure === "reviews" ? (
        <EvilAreaChart key="reviews" data={rows} config={chartConfig} className="h-full aspect-auto" curveType="monotone">
          <EvilAreaChart.Grid />
          <EvilAreaChart.XAxis dataKey="year" minTickGap={24} />
          <EvilAreaChart.YAxis width={38} domain={[0, 5000]} ticks={[0, 1000, 2000, 3000, 4000, 5000]} tickFormatter={(v: number) => (v >= 1000 ? `${v / 1000}k` : String(v))} />
          <EvilAreaChart.Tooltip variant="frosted-glass" />
          <EvilAreaChart.Legend isClickable />
          {KEYS.map((key) => (
            <EvilAreaChart.Area key={key} dataKey={key} variant="gradient" strokeVariant="solid" strokeWidth={1.6} isClickable>
              <EvilAreaChart.ActiveDot variant="colored-border" />
            </EvilAreaChart.Area>
          ))}
        </EvilAreaChart>
      ) : (
        // A line, not a filled area: the axis does not start at zero.
        <EvilLineChart key="rating" data={rows} config={chartConfig} className="h-full aspect-auto" curveType="monotone">
          <EvilLineChart.Grid />
          <EvilLineChart.XAxis dataKey="year" minTickGap={24} />
          <EvilLineChart.YAxis width={38} domain={[3, 5]} ticks={[3, 3.5, 4, 4.5, 5]} tickFormatter={(v: number) => v.toFixed(1)} />
          <EvilLineChart.Tooltip variant="frosted-glass" />
          <EvilLineChart.Legend isClickable />
          {KEYS.map((key) => (
            <EvilLineChart.Line key={key} dataKey={key} strokeVariant="solid" strokeWidth={1.8} isClickable>
              <EvilLineChart.Dot variant="colored-border" />
              <EvilLineChart.ActiveDot variant="colored-border" />
            </EvilLineChart.Line>
          ))}
        </EvilLineChart>
      )}
    </WhenVisible>
  );
}
