import { apiRequest } from "./client";

export interface NutritionProgressItem {
  date: string;
  consumed_kcal: number;
  budget_kcal: number | null;
  difference_kcal: number | null;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  activity_kcal: number;
  breakfast_kcal: number;
  lunch_kcal: number;
  dinner_kcal: number;
  other_kcal: number;
  meal_count: number;
  activity_count: number;
}

export interface NutritionProgressSummary {
  logged_days: number;
  average_consumed_kcal: number;
  average_budget_kcal: number | null;
  days_within_budget: number;
  days_with_budget: number;
}

export interface NutritionProgressResponse {
  start_date: string;
  end_date: string;
  count: number;
  summary: NutritionProgressSummary;
  items: NutritionProgressItem[];
}

export function getNutritionProgress(
  startDate: string,
  endDate: string,
  accessToken?: string | null,
  signal?: AbortSignal,
): Promise<NutritionProgressResponse> {
  const params = new URLSearchParams({
    start_date: startDate,
    end_date: endDate,
  });

  return apiRequest<NutritionProgressResponse>(
    `/progress/nutrition?${params.toString()}`,
    {
      accessToken,
      signal,
    },
  );
}

export async function getAllNutritionProgress(
  endDate: string,
  accessToken: string,
  signal?: AbortSignal,
): Promise<NutritionProgressResponse> {
  const bounds = await apiRequest<{ start_date: string | null }>("/progress/history-start", { accessToken, signal });
  const shift = (value: string, days: number) => {
    const date = new Date(value + "T00:00:00Z");
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
  };
  const startDate = bounds.start_date && bounds.start_date <= endDate ? bounds.start_date : shift(endDate, -6);
  const items: NutritionProgressItem[] = [];
  // The backend deliberately limits each request to a year; fetch pages
  // sequentially only on Progress, keeping Render's memory usage bounded.
  for (let cursor = startDate; cursor <= endDate;) {
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    const pageEnd = [shift(cursor, 365), endDate].sort()[0];
    const page = await getNutritionProgress(cursor, pageEnd, accessToken, signal);
    items.push(...page.items);
    cursor = shift(pageEnd, 1);
  }
  const logged = items.filter(item => item.meal_count > 0);
  const comparable = logged.filter(item => item.budget_kcal != null);
  const average = (rows: NutritionProgressItem[], field: "consumed_kcal" | "budget_kcal") =>
    rows.length ? rows.reduce((sum, item) => sum + Number(item[field]), 0) / rows.length : 0;
  return {
    start_date: startDate, end_date: endDate, count: items.length, items,
    summary: {
      logged_days: logged.length,
      average_consumed_kcal: average(logged, "consumed_kcal"),
      average_budget_kcal: comparable.length ? average(comparable, "budget_kcal") : null,
      days_with_budget: comparable.length,
      days_within_budget: comparable.filter(item => item.consumed_kcal <= Number(item.budget_kcal)).length,
    },
  };
}
