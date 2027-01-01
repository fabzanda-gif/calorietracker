import type { AppLocale } from "@/components/i18n/I18nProvider";
import type { HomeSummaryResponse } from "@/lib/api/day";
import styles from "./HomeLite.module.css";

const COPY = {
  it: {
    title: "Come si calcola il budget", bmr: "Metabolismo basale (stima)", actual: "Attività registrate oggi (stima)",
    average: "Attività media degli ultimi 7 giorni (stima)", extra: "Attività pianificate e/o margine del giorno (stima)",
    movement: "Movimento quotidiano previsto (stima)", planned: "Allenamenti pianificati (stima)", maintenance: "Mantenimento stimato", goal: "Correzione per l’obiettivo", adapted: "Adeguamento del budget",
    budget: "Budget di oggi", consumed: "Pasti registrati oggi", remaining: "Calorie rimaste",
    note: "Valori stimati e arrotondati. Il budget è una stima, non un limite da rispettare a ogni costo.",
  },
  en: {
    title: "How the budget is calculated", bmr: "Basal metabolic rate (estimate)", actual: "Activity logged today (estimate)",
    average: "Average activity over the last 7 days (estimate)", extra: "Planned activity and/or daily allowance (estimate)",
    movement: "Expected everyday movement (estimate)", planned: "Planned workouts (estimate)", maintenance: "Estimated maintenance", goal: "Goal adjustment", adapted: "Budget adaptation",
    budget: "Today’s budget", consumed: "Meals logged today", remaining: "Calories remaining",
    note: "Estimated, rounded values. The budget is an estimate, not a limit that must be met at all costs.",
  },
  nl: {
    title: "Hoe het budget wordt berekend", bmr: "Basaal metabolisme (schatting)", actual: "Vandaag geregistreerde activiteit (schatting)",
    average: "Gemiddelde activiteit afgelopen 7 dagen (schatting)", extra: "Geplande activiteit en/of dagmarge (schatting)",
    movement: "Verwachte dagelijkse beweging (schatting)", planned: "Geplande training (schatting)", maintenance: "Geschat onderhoud", goal: "Aanpassing voor doel", adapted: "Budgetbijstelling",
    budget: "Budget van vandaag", consumed: "Vandaag geregistreerde maaltijden", remaining: "Resterende calorieën",
    note: "Geschatte, afgeronde waarden. Het budget is een schatting, geen limiet die je koste wat kost moet halen.",
  },
  fr: {
    title: "Comment le budget est calculé", bmr: "Métabolisme basal (estimation)", actual: "Activité enregistrée aujourd’hui (estimation)",
    average: "Activité moyenne des 7 derniers jours (estimation)", extra: "Activité prévue et/ou marge du jour (estimation)",
    movement: "Mouvement quotidien prévu (estimation)", planned: "Entraînement prévu (estimation)", maintenance: "Maintien estimé", goal: "Ajustement selon l’objectif", adapted: "Ajustement du budget",
    budget: "Budget du jour", consumed: "Repas enregistrés aujourd’hui", remaining: "Calories restantes",
    note: "Valeurs estimées et arrondies. Le budget est une estimation, pas une limite à respecter à tout prix.",
  },
} as const;

export function BudgetBreakdown({ summary, locale, localeTag }: {
  summary: HomeSummaryResponse;
  locale: AppLocale;
  localeTag: string;
}) {
  const budget = summary.budget;
  if (!budget) return null;
  const copy = COPY[locale];
  const format = (value: number, signed = false, rounded = false) => {
    const n = rounded ? Math.round(value) : Math.round(value * 100) / 100;
    return `${n.toLocaleString(localeTag, { maximumFractionDigits: rounded ? 0 : 2, signDisplay: signed ? "always" : "auto" })} kcal`;
  };
  const bmr = summary.profile_goal.bmr;
  const details = summary.activity_breakdown;
  const actual = summary.activities.reduce((sum, item) => sum + Number(item.burned_calories || 0), 0);
  // Home uses actual activity if positive, otherwise the historical mean.
  // Planned activity and the daily buffer aren't individually exposed by
  // this endpoint; the combined remainder follows from maintenance − BMR.
  const activity = actual > 0 ? actual : summary.meta.average_activity_kcal_7d;
  const extra = bmr == null ? 0 : budget.maintenance_kcal - bmr - activity;
  const showComponents = bmr != null && Number.isFinite(bmr) && Number.isFinite(activity) && activity >= 0 && extra >= -0.02;
  const base = budget.base_daily_budget_kcal ?? budget.daily_budget_kcal;
  const adjustment = base - budget.maintenance_kcal;
  const adaptation = budget.daily_budget_kcal - base;
  return (
    <details className={styles.budgetDetails}>
      <summary className={styles.budgetToggle}>
        {copy.title}<span aria-hidden="true" className={styles.budgetChevron} />
      </summary>
      <dl className={styles.budgetLedger}>
        {details && bmr != null ? (
          <>
            <div><dt>{copy.bmr}</dt><dd>{format(bmr)}</dd></div>
            <div><dt>{copy.actual}</dt><dd>{format(details.actual_kcal, true)}</dd></div>
            {details.historical_kcal > 0 && <div><dt>{copy.average}</dt><dd>{format(details.historical_kcal, true)}</dd></div>}
            <div><dt>{copy.movement}</dt><dd>{format(details.daily_movement_kcal, true)}</dd></div>
            <div><dt>{copy.planned}</dt><dd>{format(details.planned_kcal, true)}</dd></div>
          </>
        ) : showComponents && (
          <>
            <div><dt>{copy.bmr}</dt><dd>{format(bmr)}</dd></div>
            <div><dt>{actual > 0 ? copy.actual : copy.average}</dt><dd>{format(activity, true)}</dd></div>
            {extra > 0.02 && <div><dt>{copy.extra}</dt><dd>{format(extra, true)}</dd></div>}
          </>
        )}
        <div className={styles.budgetSubtotal}><dt>{copy.maintenance}</dt><dd>{format(budget.maintenance_kcal)}</dd></div>
        <div><dt>{copy.goal}</dt><dd>{format(adjustment, true)}</dd></div>
        {Math.abs(adaptation) > 0.02 && <div><dt>{copy.adapted}</dt><dd>{format(adaptation, true)}</dd></div>}
        <div className={styles.budgetSubtotal}><dt>{copy.budget}</dt><dd>{format(budget.daily_budget_kcal)}</dd></div>
        <div><dt>{copy.consumed}</dt><dd>{format(-budget.consumed_kcal, true)}</dd></div>
        <div className={styles.budgetResult}><dt>{copy.remaining}</dt><dd>{format(budget.available_kcal, false, true)}</dd></div>
      </dl>
      <p className={styles.budgetNote}>{copy.note}</p>
    </details>
  );
}
