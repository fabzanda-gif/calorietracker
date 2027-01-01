"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { AppNav } from "@/components/navigation/AppNav";
import { useAuth } from "@/components/auth/AuthProvider";
import { getNutritionProgress, type NutritionProgressResponse } from "@/lib/api/progress";
import { getWeightHistoryRange, type WeightEntry } from "@/lib/api/weight";

import styles from "./InsightsPage.module.css";

type RangeKey = "7" | "30";

function isoDate(value: Date): string {
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
}

function rangeBounds(days: number) {
  const end = new Date();
  const start = new Date(end);
  start.setDate(end.getDate() - days + 1);
  return {
    startDate: isoDate(start),
    endDate: isoDate(end),
  };
}

function fmt(value: number, digits = 0): string {
  return value.toLocaleString("it-IT", {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  });
}

export default function InsightsPage() {
  const { accessToken } = useAuth();
  const [range, setRange] = useState<RangeKey>("30");
  const [nutrition, setNutrition] = useState<NutritionProgressResponse | null>(null);
  const [weights, setWeights] = useState<WeightEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!accessToken) return;

    const { startDate, endDate } = rangeBounds(Number(range));
    let active = true;

    setLoading(true);
    setError(null);

    Promise.all([
      getNutritionProgress(startDate, endDate, accessToken),
      getWeightHistoryRange(startDate, endDate, accessToken),
    ])
      .then(([nutritionResponse, weightResponse]) => {
        if (!active) return;
        setNutrition(nutritionResponse);
        setWeights(weightResponse.items);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Impossibile caricare gli insight.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [accessToken, range]);

  const stats = useMemo(() => {
    const items = nutrition?.items ?? [];
    const today = nutrition?.end_date ?? isoDate(new Date());
    const logged = items.filter((item) => item.meal_count > 0);
    // Today is still in progress; missing entries are not zero intake.
    const pastLogged = logged.filter((item) => item.date < today);
    const pastDays = Math.max(0, Number(range) - 1);
    const minimumDays = Math.max(3, Math.ceil(pastDays / 2));
    const hasNutritionTrend = pastLogged.length >= minimumDays;
    const comparable = pastLogged.filter((item) => item.budget_kcal != null);
    const avgCalories = pastLogged.length ? pastLogged.reduce((sum, item) => sum + item.consumed_kcal, 0) / pastLogged.length : 0;
    const avgProtein = pastLogged.length ? pastLogged.reduce((sum, item) => sum + item.protein_g, 0) / pastLogged.length : 0;
    const avgBudget = comparable.length >= minimumDays ? comparable.reduce((sum, item) => sum + Number(item.budget_kcal), 0) / comparable.length : null;
    const adherence = comparable.length >= minimumDays
      ? Math.round(comparable.filter((item) => item.consumed_kcal <= Number(item.budget_kcal)).length / comparable.length * 100)
      : null;
    const totalBalance = comparable.reduce((sum, item) => sum + item.consumed_kcal - Number(item.budget_kcal), 0);

    const weightByDate = new Map([...weights].sort((a, b) => a.date.localeCompare(b.date)).map((item) => [item.date, item]));
    const measurements = [...weightByDate.values()];
    const firstWeight = measurements[0]?.weight ?? null;
    const latestWeight = measurements.at(-1)?.weight ?? null;
    const weightChange = measurements.length >= 2 && firstWeight != null && latestWeight != null
      ? Number(latestWeight) - Number(firstWeight) : null;

    const activeItems = items.filter((item) => item.activity_count > 0 || item.activity_kcal > 0);
    const activityTotal = activeItems.reduce((sum, item) => sum + Number(item.activity_kcal || 0), 0);
    const activityCount = activeItems.reduce((sum, item) => sum + Number(item.activity_count || 0), 0);
    const maxActivity = Math.max(1, ...activeItems.map((item) => Number(item.activity_kcal || 0)));
    return {
      loggedDays: logged.length, pastLoggedDays: pastLogged.length, pastDays, minimumDays,
      hasNutritionTrend, avgCalories, avgProtein, avgBudget, adherence, totalBalance,
      firstWeight, latestWeight, weightChange, measurementCount: measurements.length,
      activeItems, activityTotal, activityCount, maxActivity,
    };
  }, [nutrition, weights, range]);

  return (
    <>
      <AppNav />
      <main className={styles.page}>
        <header className={styles.header}>
          <div>
            <span className={styles.eyebrow}>INSIGHTS</span>
            <h1>Come sta andando</h1>
            <p>
              Peso, alimentazione e movimento nel periodo selezionato.
            </p>
          </div>

          <div className={styles.rangeSwitch} aria-label="Periodo insight">
            <button
              type="button"
              aria-pressed={range === "7"}
              className={range === "7" ? styles.activeRange : undefined}
              onClick={() => setRange("7")}
            >
              7 giorni
            </button>
            <button
              type="button"
              aria-pressed={range === "30"}
              className={range === "30" ? styles.activeRange : undefined}
              onClick={() => setRange("30")}
            >
              30 giorni
            </button>
          </div>
        </header>

        {loading ? <div className={styles.loading}>Caricamento insight…</div> : null}
        {error ? <div className={styles.error}>{error}</div> : null}

        {!loading && !error ? (
          <>
            {!stats.hasNutritionTrend && (
              <section className={styles.returnCard} aria-label="Copertura del diario">
                <div>
                  <h2>{stats.loggedDays > 0 ? "Ripartiamo da qui" : "Il tuo diario è ancora vuoto"}</h2>
                  <p>Hai registrato pasti in {stats.loggedDays} {stats.loggedDays === 1 ? "giorno" : "giorni"} su {range}. Per mostrare medie utili servono almeno {stats.minimumDays} giorni precedenti con pasti registrati.</p>
                  <p>Oggi non entra nelle medie. I dati del movimento restano disponibili.</p>
                </div>
                <div className={styles.coverage}>
                  <strong>{stats.loggedDays}<span> / {range}</span></strong>
                  <div className={styles.barTrack} role="progressbar" aria-label="Giorni con pasti registrati" aria-valuenow={stats.loggedDays} aria-valuemax={Number(range)} aria-valuemin={0}>
                    <div className={styles.coverageFill} style={{ width: `${stats.loggedDays / Number(range) * 100}%` }} />
                  </div>
                  <Link href="/food">Apri diario alimentare</Link>
                </div>
              </section>
            )}
            {stats.hasNutritionTrend && (
              <section className={styles.summaryGrid}>
                <article className={styles.metricCard}>
                  <span className={styles.metricLabel}>Giorni con pasti</span>
                  <strong className={styles.metricValue}>{stats.loggedDays} / {range}</strong>
                  <span className={styles.metricHint}>Medie su {stats.pastLoggedDays} giorni precedenti; oggi escluso</span>
                </article>
                <article className={styles.metricCard}>
                  <span className={styles.metricLabel}>Calorie registrate</span>
                  <strong className={styles.metricValue}>{fmt(stats.avgCalories)} kcal</strong>
                  <span className={styles.metricHint}>Media dei giorni con pasti registrati</span>
                </article>
                <article className={styles.metricCard}>
                  <span className={styles.metricLabel}>Proteine registrate</span>
                  <strong className={styles.metricValue}>{fmt(stats.avgProtein)} g</strong>
                  <span className={styles.metricHint}>Media dei giorni con pasti registrati</span>
                </article>
                <article className={styles.metricCard}>
                  <span className={styles.metricLabel}>Budget medio</span>
                  <strong className={styles.metricValue}>{stats.avgBudget == null ? "—" : `${fmt(stats.avgBudget)} kcal`}</strong>
                  <span className={styles.metricHint}>Solo giorni confrontabili. Il diario può essere incompleto.</span>
                </article>
              </section>
            )}

            <section className={styles.contentGrid}>
              <article className={styles.panel}>
                <div className={styles.panelHeader}>
                  <h2>Peso e direzione</h2>
                  <span>{stats.measurementCount} {stats.measurementCount === 1 ? "misurazione" : "misurazioni"}</span>
                </div>
                {stats.latestWeight == null ? (
                  <div className={styles.empty}>Nessuna misurazione nel periodo.</div>
                ) : stats.weightChange == null ? (
                  <div className={styles.trendStat}>
                    <strong>{fmt(Number(stats.latestWeight), 1)} kg</strong>
                    <span>Ultima misurazione. Servono almeno 2 giorni con una pesata per calcolare la variazione.</span>
                  </div>
                ) : (
                  <div className={styles.weightTrend}>
                    <div className={styles.trendStat}>
                      <strong>{fmt(Number(stats.firstWeight), 1)} kg</strong>
                      <span>prima misura</span>
                    </div>
                    <div className={styles.trendStat}>
                      <strong>{fmt(Number(stats.latestWeight), 1)} kg</strong>
                      <span>ultima misura</span>
                    </div>
                    <div className={styles.trendStat}>
                      <strong>{stats.weightChange > 0 ? "+" : ""}{fmt(stats.weightChange, 1)} kg</strong>
                      <span>variazione</span>
                    </div>
                  </div>
                )}
              </article>

              <article className={styles.panel}>
                <div className={styles.panelHeader}>
                  <h2>Attività</h2>
                  <span>{stats.activeItems.length} giorni con attività</span>
                </div>
                {stats.activeItems.length === 0 ? (
                  <div className={styles.empty}>Nessuna attività registrata nel periodo.</div>
                ) : (
                  <div className={styles.activitySummary}>
                    <div className={styles.trendStat}>
                      <strong>{stats.activityCount}</strong>
                      <span>sessioni registrate nel periodo</span>
                    </div>
                    <div className={styles.trendStat}>
                      <strong>{stats.activityTotal > 0 ? `${fmt(stats.activityTotal)} kcal` : "—"}</strong>
                      <span>dispendio energetico registrato (stima)</span>
                    </div>
                  </div>
                )}
              </article>

              <article className={styles.panel}>
                <div className={styles.panelHeader}>
                  <h2>Attività giorno per giorno</h2>
                  <span>solo giorni con attività registrate</span>
                </div>
                {stats.activeItems.length === 0 ? (
                  <div className={styles.empty}>Nessun dato da mostrare.</div>
                ) : (
                  <div className={styles.activityBars}>
                    {stats.activeItems.map((item) => (
                      <div className={styles.barRow} key={item.date}>
                        <span>{item.date.slice(8)}/{item.date.slice(5, 7)}</span>
                        <div className={styles.barTrack}>
                          <div className={styles.barFill} style={{ width: `${(Number(item.activity_kcal || 0) / stats.maxActivity) * 100}%` }} />
                        </div>
                        <strong>{item.activity_kcal > 0 ? `${fmt(item.activity_kcal)} kcal` : "—"}</strong>
                      </div>
                    ))}
                  </div>
                )}
              </article>
              {stats.hasNutritionTrend && stats.adherence != null && (
                <article className={styles.panel}>
                  <div className={styles.panelHeader}><h2>Confronto con il budget</h2></div>
                  <p>{stats.adherence}% dei giorni confrontabili con calorie registrate entro il budget.</p>
                  <p>Scostamento registrato: {stats.totalBalance > 0 ? "+" : ""}{fmt(stats.totalBalance)} kcal.</p>
                  <p>Il confronto riguarda solo i pasti inseriti, non necessariamente tutto ciò che hai mangiato.</p>
                </article>
              )}
            </section>

            <section className={styles.ctaCard}>
              <div>
                <h3>Vuoi il dettaglio completo?</h3>
                <p>Consulta lo storico completo e la distribuzione dei pasti.</p>
              </div>
              <Link href="/progress">Apri analisi completa</Link>
            </section>
          </>
        ) : null}
      </main>
    </>
  );
}
