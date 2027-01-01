import { supabase } from "@/lib/supabase/client";

const PAGE_SIZE = 128;

function previousDay(isoDate: string): string {
  const utc = new Date(`${isoDate}T00:00:00Z`);
  utc.setUTCDate(utc.getUTCDate() - 1);
  return utc.toISOString().slice(0, 10);
}

/**
 * Query only the user's meal dates (not macros, meals, or photos).
 * Keep yesterday's streak alive until today's opportunity to log has ended.
 * Keyset pagination handles long streaks and multiple meals on one day.
 */
export async function getFoodLogStreak(
  userId: string,
  today: string,
  signal: AbortSignal,
): Promise<number> {
  const yesterday = previousDay(today);
  let expected = today;
  let count = 0;
  let before: string | null = null;
  let first = true;

  while (!signal.aborted) {
    let query = supabase
      .from("meals")
      .select("date")
      .eq("user_id", userId)
      .lte("date", today)
      .order("date", { ascending: false })
      .limit(PAGE_SIZE);
    if (before) query = query.lt("date", before);

    const { data, error } = await query.abortSignal(signal);
    if (error) throw error;
    if (!data?.length) return count;

    for (const row of data) {
      const date = String(row.date);
      if (first) {
        first = false;
        if (date !== today && date !== yesterday) return 0;
        expected = date;
      }

      // Multiple entries on a date count exactly once.
      if (date > expected) continue;
      if (date !== expected) return count;

      count += 1;
      expected = previousDay(expected);
    }

    if (data.length < PAGE_SIZE) return count;
    before = String(data[data.length - 1].date);
  }

  throw new Error("Food streak request cancelled");
}
