import type { ChartConfig } from "@/registry/ui/recharts-chart";

// Dark-surface steps of the project's blue / orange / aqua brand colours.
export const BRANDS = {
  "Head & Shoulders": { key: "hs", color: "#3987e5" },
  Pantene: { key: "pantene", color: "#d95926" },
  "Herbal Essences": { key: "herbal", color: "#199e70" },
} as const;

export const brandInfo = (name: string) => BRANDS[name as keyof typeof BRANDS];

export const chartConfig = Object.fromEntries(
  Object.entries(BRANDS).map(([label, { key, color }]) => [key, { label, colors: { light: [color], dark: [color] } }]),
) satisfies ChartConfig;
