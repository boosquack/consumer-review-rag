export type YearRow = { year: number; reviews: number; rating: number | null; partial: boolean };
export type Brand = {
  name: string;
  reviews: number;
  mean_rating: number;
  stars: number[];
  themes: { word: string; pct: number }[];
  years: YearRow[];
};
export type Source = {
  number: number;
  brand: string;
  rating: number;
  date: string;
  product: string;
  text: string;
  cited: boolean;
};
export type Result = {
  question: string;
  status: string;
  text: string;
  uncited?: boolean;
  sources: Source[];
  run_date?: string;
};
type Ratio = { n: number; of: number };
export type Overview = {
  total_reviews: number;
  first_year: number;
  last_year: number;
  brands: Brand[];
  evaluation: { questions: number; found: Ratio; declined: Ratio; supported: Ratio; cited: Ratio } | null;
  sample: Result | null;
  // Only in the GitHub Pages build: recorded answers to the example questions.
  saved?: Result[];
};

// GitHub Pages serves files only, so that build reads a committed snapshot and
// sends new questions to the Streamlit app.
export const STATIC = import.meta.env.MODE === "pages";
export const LIVE_APP = "https://consumer-review-rag.streamlit.app/";

export async function getOverview(): Promise<Overview> {
  if (STATIC) return (await import("./snapshot.json")).default as Overview;
  const response = await fetch("/api/overview");
  if (!response.ok) throw new Error(String(response.status));
  return response.json();
}

export async function askQuestion(question: string, brand: string, band: string): Promise<Result> {
  let response: Response;
  try {
    response = await fetch("/api/ask", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question, brand: brand || null, rating_band: band || null }),
    });
  } catch {
    throw new Error("Could not reach the server. Check your connection and try again.");
  }
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(typeof body.detail === "string" ? body.detail : "Something went wrong. Try again.");
  }
  return body;
}
