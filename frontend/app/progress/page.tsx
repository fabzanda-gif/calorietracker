"use client";

import { AppNav } from "@/components/navigation/AppNav";

import Link from "next/link";
import {
  useEffect,
  useMemo,
  useState,
} from "react";

import { useAuth } from "@/components/auth/AuthProvider";
import { useExperienceMode } from "@/components/experience/ExperienceModeProvider";
import { useI18n } from "@/components/i18n/I18nProvider";
import {
  createWeight,
  getWeightHistory,
  type WeightEntry,
} from "@/lib/api/weight";
import {
  getNutritionProgress,
  getAllNutritionProgress,
  type NutritionProgressItem,
  type NutritionProgressResponse,
} from "@/lib/api/progress";

import styles from "./ProgressPage.module.css";
import { progressCopy, progressLocale } from "./progressI18n";

const insightCopy = {
  it: { weight: "Peso", weightDown: (value: string) => `Peso in calo di ${value} kg`, weightUp: (value: string) => `Peso in aumento di ${value} kg`, weightBody: "Variazione tra la prima e l’ultima misurazione del periodo selezionato.", budget: "Budget", within: (a: number, b: number) => `${a} giorni su ${b} entro budget`, over: (a: number, b: number) => `${a} giorni su ${b} sopra budget`, budgetGood: (p: number) => `Nel ${p}% dei giorni con un budget disponibile sei rimasto entro il valore calcolato da SanoSync.`, budgetOther: (p: number) => `Sei rimasto entro budget nel ${p}% dei giorni per cui era disponibile un confronto.`, mealLabels: ["colazione", "pranzo", "cena", "altri pasti"], distribution: "Distribuzione", mealTitle: (label: string, p: number) => `${label === "cena" ? "La cena" : label === "pranzo" ? "Il pranzo" : label === "colazione" ? "La colazione" : "Gli altri pasti"} concentra il ${p}% delle calorie`, mealBody: "È il momento della giornata che pesa maggiormente sulla distribuzione calorica del periodo selezionato.", protein: "Proteine", proteinTitle: (value: string) => `${value} g di proteine al giorno`, proteinBody: "Media giornaliera calcolata sui giorni registrati nel periodo nutrizionale selezionato.", activity: "Attività", activityTitle: (days: number) => `${days} ${days === 1 ? "giorno attivo" : "giorni attivi"} nel periodo`, activityBody: (total: string, average: string) => `${total} kcal registrate complessivamente · ${average} kcal per giorno attivo.` },
  en: { weight: "Weight", weightDown: (value: string) => `Weight down ${value} kg`, weightUp: (value: string) => `Weight up ${value} kg`, weightBody: "Change between the first and last measurement in the selected period.", budget: "Budget", within: (a: number, b: number) => `${a} of ${b} days within budget`, over: (a: number, b: number) => `${a} of ${b} days over budget`, budgetGood: (p: number) => `You stayed within SanoSync's calculated budget on ${p}% of comparable days.`, budgetOther: (p: number) => `You stayed within budget on ${p}% of days where a comparison was available.`, mealLabels: ["breakfast", "lunch", "dinner", "other meals"], distribution: "Distribution", mealTitle: (label: string, p: number) => `${label.charAt(0).toUpperCase()}${label.slice(1)} accounts for ${p}% of calories`, mealBody: "This is the part of the day with the greatest weight in the selected period's calorie distribution.", protein: "Protein", proteinTitle: (value: string) => `${value} g of protein per day`, proteinBody: "Daily average across logged days in the selected nutrition period.", activity: "Activity", activityTitle: (days: number) => `${days} active ${days === 1 ? "day" : "days"} in the period`, activityBody: (total: string, average: string) => `${total} kcal logged in total · ${average} kcal per active day.` },
  nl: { weight: "Gewicht", weightDown: (value: string) => `Gewicht ${value} kg gedaald`, weightUp: (value: string) => `Gewicht ${value} kg gestegen`, weightBody: "Verandering tussen de eerste en laatste meting in de geselecteerde periode.", budget: "Budget", within: (a: number, b: number) => `${a} van ${b} dagen binnen budget`, over: (a: number, b: number) => `${a} van ${b} dagen boven budget`, budgetGood: (p: number) => `Op ${p}% van de vergelijkbare dagen bleef je binnen het door SanoSync berekende budget.`, budgetOther: (p: number) => `Je bleef binnen budget op ${p}% van de dagen waarvoor een vergelijking beschikbaar was.`, mealLabels: ["ontbijt", "lunch", "avondeten", "overige maaltijden"], distribution: "Verdeling", mealTitle: (label: string, p: number) => `${label.charAt(0).toUpperCase()}${label.slice(1)} vormt ${p}% van de calorieën`, mealBody: "Dit dagdeel weegt het zwaarst in de calorieverdeling van de geselecteerde periode.", protein: "Eiwitten", proteinTitle: (value: string) => `${value} g eiwit per dag`, proteinBody: "Dagelijks gemiddelde over geregistreerde dagen in de geselecteerde voedingsperiode.", activity: "Activiteit", activityTitle: (days: number) => `${days} actieve ${days === 1 ? "dag" : "dagen"} in de periode`, activityBody: (total: string, average: string) => `${total} kcal in totaal geregistreerd · ${average} kcal per actieve dag.` },
  fr: { weight: "Poids", weightDown: (value: string) => `Poids en baisse de ${value} kg`, weightUp: (value: string) => `Poids en hausse de ${value} kg`, weightBody: "Variation entre la première et la dernière mesure de la période sélectionnée.", budget: "Budget", within: (a: number, b: number) => `${a} jours sur ${b} dans le budget`, over: (a: number, b: number) => `${a} jours sur ${b} au-dessus du budget`, budgetGood: (p: number) => `Vous êtes resté dans le budget calculé par SanoSync pendant ${p}% des jours comparables.`, budgetOther: (p: number) => `Vous êtes resté dans le budget pendant ${p}% des jours où une comparaison était disponible.`, mealLabels: ["petit-déjeuner", "déjeuner", "dîner", "autres repas"], distribution: "Répartition", mealTitle: (label: string, p: number) => `${label.charAt(0).toUpperCase()}${label.slice(1)} représente ${p}% des calories`, mealBody: "C'est le moment de la journée qui pèse le plus dans la répartition calorique de la période sélectionnée.", protein: "Protéines", proteinTitle: (value: string) => `${value} g de protéines par jour`, proteinBody: "Moyenne quotidienne calculée sur les jours enregistrés de la période nutritionnelle sélectionnée.", activity: "Activité", activityTitle: (days: number) => `${days} ${days === 1 ? "jour actif" : "jours actifs"} sur la période`, activityBody: (total: string, average: string) => `${total} kcal enregistrées au total · ${average} kcal par jour actif.` },
} as const;

type RangeKey = "30" | "90" | "180" | "365" | "all";
type NutritionRangeKey = "7" | "30" | "90" | "180" | "365" | "all";
type NutritionMetric =
  | "calories"
  | "macros"
  | "activity"
  | "meals";

const NUTRITION_METRICS: NutritionMetric[] = ["calories", "macros", "activity", "meals"];


const NUTRITION_RANGE_OPTIONS: Array<{
  key: NutritionRangeKey;
  label: string;
}> = [
  { key: "7", label: "7g" },
  { key: "30", label: "30g" },
  { key: "90", label: "90g" },
  { key: "180", label: "180g" },
  { key: "365", label: "365g" },
  { key: "all", label: "all" },
];


const RANGE_OPTIONS: RangeKey[] = ["30", "90", "180", "365", "all"];

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function nutritionDateRange(
  range: Exclude<NutritionRangeKey, "all">,
): {
  startDate: string;
  endDate: string;
} {
  const end = new Date(todayIso() + "T00:00:00Z");
  const start = new Date(end);
  start.setUTCDate(end.getUTCDate() - Number(range) + 1);

  return {
    startDate: start.toISOString().slice(0, 10),
    endDate: end.toISOString().slice(0, 10),
  };
}

function metricValue(
  item: NutritionProgressItem,
  metric: NutritionMetric,
): number {
  switch (metric) {
    case "activity":
      return item.activity_kcal;
    case "macros":
      return (
        item.protein_g +
        item.carbs_g +
        item.fat_g
      );
    default:
      return item.consumed_kcal;
  }
}

function metricLabel(
  metric: NutritionMetric,
  copy: typeof progressCopy.it | typeof progressCopy.en | typeof progressCopy.nl | typeof progressCopy.fr,
): string {
  return metric === "calories" ? copy.caloriesBudget : metric === "macros" ? copy.macros : metric === "activity" ? copy.activity : metric === "meals" ? copy.mealDistribution : copy.metricFallback;
}

function metricUnit(
  metric: NutritionMetric,
): string {
  return metric === "macros"
    ? "g"
    : "kcal";
}

function metricDescription(
  metric: NutritionMetric,
  copy: typeof progressCopy.it | typeof progressCopy.en | typeof progressCopy.nl | typeof progressCopy.fr,
): string {
  switch (metric) {
    case "macros":
      return copy.macrosDescription;
    case "activity":
      return copy.activityDescription;
    case "meals":
      return copy.mealsDescription;
    default:
      return copy.caloriesDescription;
  }
}

function roundKcal(value: number, locale = "it-IT"): string {
  return Math.round(value).toLocaleString(
    locale,
  );
}

function formatWeight(value: number, locale = "it-IT"): string {
  return value.toLocaleString(locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
}

function formatDate(value: string, locale = "it-IT"): string {
  const date = new Date(`${value}T00:00:00`);

  return date.toLocaleDateString(locale, {
    day: "numeric",
    month: "short",
  });
}

function filterByRange(
  items: WeightEntry[],
  range: RangeKey,
): WeightEntry[] {
  if (range === "all") {
    return items;
  }

  const days = Number(range);
  const end = new Date();
  const start = new Date();

  start.setDate(end.getDate() - days + 1);
  start.setHours(0, 0, 0, 0);

  return items.filter((item) => {
    const date = new Date(`${item.date}T00:00:00`);
    return date >= start;
  });
}

const HISTORY_COPY = {
  it: { allHistory: "Tutto lo storico", weightPeriod: "Periodo peso", nutritionPeriod: "Periodo nutrizione e attività", dateSelected: "Data selezionata", selectDate: "Seleziona una data", gap: "Gli intervalli senza pesate restano vuoti.", onlyLogged: "Solo giorni registrati · tocca una barra per i dettagli", recorded: "Registrato", points: "pesate", noEstimate: "Non disponibile", loggedMeals: "Pasti registrati", loggedActivities: "Attività registrate" },
  en: { allHistory: "All history", weightPeriod: "Weight period", nutritionPeriod: "Nutrition and activity period", dateSelected: "Selected date", selectDate: "Select a date", gap: "Gaps without weigh-ins remain empty.", onlyLogged: "Logged days only · select a bar for details", recorded: "Recorded", points: "weigh-ins", noEstimate: "Not available", loggedMeals: "Logged meals", loggedActivities: "Logged activities" },
  nl: { allHistory: "Hele geschiedenis", weightPeriod: "Gewichtsperiode", nutritionPeriod: "Voedings- en activiteitsperiode", dateSelected: "Geselecteerde datum", selectDate: "Selecteer een datum", gap: "Perioden zonder wegingen blijven leeg.", onlyLogged: "Alleen geregistreerde dagen · selecteer een staaf", recorded: "Geregistreerd", points: "wegingen", noEstimate: "Niet beschikbaar", loggedMeals: "Geregistreerde maaltijden", loggedActivities: "Geregistreerde activiteiten" },
  fr: { allHistory: "Tout l’historique", weightPeriod: "Période de poids", nutritionPeriod: "Période nutrition et activité", dateSelected: "Date sélectionnée", selectDate: "Sélectionner une date", gap: "Les intervalles sans pesée restent vides.", onlyLogged: "Jours enregistrés uniquement · sélectionnez une barre", recorded: "Enregistré", points: "pesées", noEstimate: "Non disponible", loggedMeals: "Repas enregistrés", loggedActivities: "Activités enregistrées" },
} as const;

const dayMs = 86400000;
function dateTime(date: string) { return Date.parse(date + "T00:00:00Z"); }
function fullDate(date: string, locale: string) {
  return new Date(date + "T12:00:00").toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" });
}
function timeline(items: { date: string }[], width: number, pad: number) {
  const first = dateTime(items[0].date);
  const last = dateTime(items[items.length - 1].date);
  return (date: string) => first === last ? width / 2 : pad + (dateTime(date) - first) / (last - first) * (width - 2 * pad);
}
function weightSegments(items: WeightEntry[]) {
  const segments: WeightEntry[][] = [];
  for (const item of items) {
    const current = segments.at(-1);
    if (!current || dateTime(item.date) - dateTime(current.at(-1)!.date) > 21 * dayMs) segments.push([item]);
    else current.push(item);
  }
  return segments;
}
function WeightPlot({ items, hero = false }: { items: WeightEntry[]; hero?: boolean }) {
  const { locale } = useI18n();
  const copy = progressCopy[locale], history = HISTORY_COPY[locale], displayLocale = progressLocale[locale];
  const [selectedId, setSelectedId] = useState<string | number | null>(null);
  if (!items.length) return <div className={hero ? styles.heroChartEmpty : styles.emptyChart}>{copy.noWeights}</div>;
  const selected = items.find(item => item.id === selectedId) ?? items.at(-1)!;
  const width = hero ? 560 : 900, height = hero ? 170 : 340;
  const pad = hero ? 18 : 54, top = 18, bottom = hero ? 18 : 40;
  const min = Math.min(...items.map(item => Number(item.weight)));
  const max = Math.max(...items.map(item => Number(item.weight)));
  const margin = Math.max(.5, (max - min) * .15);
  const low = min - margin, high = max + margin;
  const x = timeline(items, width, pad);
  const y = (weight: number) => top + (high - weight) / (high - low) * (height - top - bottom);
  const groups = weightSegments(items);
  const labels = Array.from(new Set([0, Math.floor((items.length - 1) / 2), items.length - 1]));
  const lines = groups.filter(group => group.length > 1);
  const hasTrend = !hero && groups.some(group => group.length >= 7);
  const svg = (
    <svg className={hero ? undefined : styles.chart} viewBox={`0 0 ${width} ${height}`} role="group" aria-label={copy.weightTrend}>
      {[0,.33,.66,1].map(ratio => {
        const value = low + (high - low) * ratio, yy = y(value);
        return <g key={ratio}><line x1={pad} x2={width-pad} y1={yy} y2={yy} className={hero ? styles.heroGridLine : styles.gridLine} />
          {!hero && <text x={pad-10} y={yy+4} textAnchor="end" className={styles.axisLabel}>{formatWeight(value, displayLocale)}</text>}</g>;
      })}
      {lines.map(group => <polyline key={group[0].id} points={group.map(item => `${x(item.date)},${y(Number(item.weight))}`).join(" ")} fill="none" className={hero ? styles.heroTrendLine : styles.weightLine} />)}
      {hasTrend && groups.filter(group => group.length >= 7).map(group => <polyline key={`trend-${group[0].id}`} points={group.slice(6).map((item, index) => {
        const average = group.slice(index, index+7).reduce((sum, entry) => sum + Number(entry.weight), 0) / 7;
        return `${x(item.date)},${y(average)}`;
      }).join(" ")} fill="none" className={styles.trendLine} />)}
      {items.map(item => {
        const label = `${fullDate(item.date, displayLocale)}: ${formatWeight(Number(item.weight), displayLocale)} kg`;
        const isSelected = selected.id === item.id;
        return <g key={item.id} role="button" aria-label={label} aria-pressed={isSelected} tabIndex={0} className={styles.chartMark}
          onClick={() => setSelectedId(item.id)} onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelectedId(item.id); } }}>
          <circle cx={x(item.date)} cy={y(Number(item.weight))} r={hero ? 8 : 10} fill="transparent" />
          <circle cx={x(item.date)} cy={y(Number(item.weight))} r={isSelected ? (hero ? 5 : 6) : (hero ? 3 : 4)} className={hero ? styles.heroTrendPoint : styles.weightPoint} />
          <title>{label}</title>
        </g>;
      })}
      {!hero && labels.map(index => <text key={index} x={x(items[index].date)} y={height-10} textAnchor={index === 0 ? "start" : index === items.length-1 ? "end" : "middle"} className={styles.dateLabel}>{fullDate(items[index].date, displayLocale)}</text>)}
    </svg>
  );
  return <div className={hero ? styles.heroPlot : undefined}>
    {!hero && <div className={styles.chartLegend}><span><i className={styles.legendActual}/>{copy.measurements}</span>{hasTrend && <span><i className={styles.legendTrend}/>{copy.sevenTrend}</span>}</div>}
    <div className={hero ? undefined : styles.chartScroll}>{svg}</div>
    {hero && <div className={styles.heroChartDates}><span>{fullDate(items[0].date, displayLocale)}</span><span>{fullDate(items.at(-1)!.date, displayLocale)}</span></div>}
    <div className={hero ? styles.heroSelected : styles.chartSelected} role="status">
      <span>{fullDate(selected.date, displayLocale)}</span><strong>{formatWeight(Number(selected.weight), displayLocale)} kg</strong>
    </div>
    {!hero && <div className={styles.chartHint}>{history.gap}</div>}
  </div>;
}
function WeightChart({ items }: { items: WeightEntry[] }) { return <WeightPlot items={items} />; }
function HeroWeightChart({ items, range, onRange }: { items: WeightEntry[]; range: RangeKey; onRange: (range: RangeKey) => void }) {
  const { locale } = useI18n();
  const copy=progressCopy[locale], history=HISTORY_COPY[locale];
  return <div className={styles.heroChartWrap}>
    <div className={styles.heroChartTitle}>
      <span>{copy.weightHeading} · {items.length} {history.points}</span>
      <select aria-label={history.weightPeriod} value={range} onChange={event => onRange(event.target.value as RangeKey)}>
        {RANGE_OPTIONS.map(option => <option key={option} value={option}>{option === "all" ? history.allHistory : `${option} ${copy.days}`}</option>)}
      </select>
    </div>
    <WeightPlot items={items} hero />
  </div>;
}

function DailyMetricsChart({ items, metric }: { items: NutritionProgressItem[]; metric: NutritionMetric }) {
  const { locale } = useI18n();
  const copy = progressCopy[locale], history = HISTORY_COPY[locale], displayLocale = progressLocale[locale];
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const relevant = items.filter(item => metric === "activity" ? item.activity_count > 0 : item.meal_count > 0);
  if (!relevant.length) return <div className={styles.emptyChart}><strong>{copy.noPeriodData}</strong><span>{copy.loggedDataHere}</span></div>;
  const selected = relevant.find(item => item.date === selectedDate) ?? relevant.at(-1)!;
  const parts = (item: NutritionProgressItem): Array<{ label: string; value: number; style: string }> => {
    if (metric === "macros") return [
      {label:copy.protein,value:item.protein_g,style:styles.macroProteinBar},{label:copy.carbs,value:item.carbs_g,style:styles.macroCarbsBar},{label:copy.fat,value:item.fat_g,style:styles.macroFatBar},
    ];
    if (metric === "meals") return [
      {label:copy.breakfast,value:item.breakfast_kcal,style:styles.mealBreakfastBar},{label:copy.lunch,value:item.lunch_kcal,style:styles.mealLunchBar},{label:copy.dinner,value:item.dinner_kcal,style:styles.mealDinnerBar},{label:copy.other,value:item.other_kcal,style:styles.mealOtherBar},
    ];
    return [{ label: metric === "activity" ? copy.activity : copy.consumed, value: metricValue(item,metric), style: metric === "activity" ? (item.activity_kcal < 500 ? styles.activityBarLow : styles.activityBarHigh) : (item.budget_kcal != null && item.consumed_kcal > item.budget_kcal ? styles.calorieBarOver : styles.calorieBar) }];
  };
  const displayValue = (value: number) => `${roundKcal(value,displayLocale)} ${metricUnit(metric)}`;
  const span = (dateTime(relevant.at(-1)!.date)-dateTime(relevant[0].date))/dayMs;
  const width = Math.max(900, Math.min(3000, 120 + span * 9)), height=360, pad=58, top=24, bottom=50;
  const innerHeight=height-top-bottom, baseline=height-bottom;
  const x=timeline(relevant,width,pad);
  const values = relevant.flatMap(item => [parts(item).reduce((sum,part)=>sum+part.value,0), ...(metric==="calories" && item.budget_kcal!=null ? [item.budget_kcal] : [])]);
  const step = metric==="macros" ? 25 : 250;
  const max = Math.max(step,Math.ceil(Math.max(...values)*1.1/step)*step);
  const y=(value:number)=>baseline - value/max*innerHeight;
  const pitch=span > 0 ? (width-2*pad)/span : 40;
  const barWidth=Math.min(28, Math.max(2,pitch*.68));
  const tickCount=Math.min(7, Math.max(2, Math.floor(width/270)));
  const ticks=Array.from(new Set(Array.from({length:tickCount},(_,i)=>new Date(dateTime(relevant[0].date)+Math.round(i*span/(tickCount-1))*dayMs).toISOString().slice(0,10))));
  return <div className={styles.calorieChartWrap}>
    <div className={styles.chartLegend}>{metric === "calories" ? <><span><i className={styles.legendCalories}/>{copy.consumed}</span><span><i className={styles.legendBudget}/>{copy.budget}</span></> : metric === "activity" ? <><span><i className={styles.legendActivityLow}/> &lt; 500 kcal</span><span><i className={styles.legendActivityHigh}/> ≥ 500 kcal</span></> : parts(selected).map(part => <span key={part.label}><i className={part.style}/>{part.label}</span>)}</div>
    <div className={styles.chartHint}>{history.onlyLogged}</div>
    <div className={styles.chartScroll}>
      <svg className={styles.chart} style={{minWidth:Math.min(width, 3000)}} viewBox={`0 0 ${width} ${height}`} role="group" aria-label={metricLabel(metric,copy)}>
        {Array.from({length:5},(_,i)=>max*i/4).map(value=><g key={value}><line x1={pad} x2={width-pad} y1={y(value)} y2={y(value)} className={styles.gridLine}/><text x={pad-10} y={y(value)+4} textAnchor="end" className={styles.axisLabel}>{roundKcal(value,displayLocale)}</text></g>)}
        {relevant.map((item,index) => {
          let sum=0;
          const previous=relevant[index-1], isSelected=selected.date===item.date, segments=parts(item);
          const label=`${fullDate(item.date,displayLocale)}: ${segments.map(part=>`${part.label} ${displayValue(part.value)}`).join(", ")}`;
          const hitWidth=Math.min(40,pitch*.96);
          return <g key={item.date} role="button" aria-pressed={isSelected} aria-label={label} tabIndex={0} className={styles.chartMark}
            onClick={()=>setSelectedDate(item.date)} onKeyDown={event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();setSelectedDate(item.date);}}}>
            <rect x={x(item.date)-hitWidth/2} y={top} width={hitWidth} height={innerHeight} fill="transparent" className={isSelected ? styles.selectedDay : undefined}/>
            {segments.map(part=>{const start=sum;sum+=part.value;return <rect key={part.label} x={x(item.date)-barWidth/2} y={y(sum)} width={barWidth} height={Math.max(part.value>0?1:0, y(start)-y(sum))} rx="2" className={part.style}/>;})}
            {metric==="calories" && item.budget_kcal!=null && <>
              {previous?.budget_kcal!=null && dateTime(item.date)-dateTime(previous.date)===dayMs && <line x1={x(previous.date)} y1={y(previous.budget_kcal)} x2={x(item.date)} y2={y(item.budget_kcal)} className={styles.budgetLine}/>}
              <circle cx={x(item.date)} cy={y(item.budget_kcal)} r="3" className={styles.budgetDot}/>
            </>}
            <title>{label}</title>
          </g>;
        })}
        {ticks.map((tick,index)=><text key={tick} x={x(tick)} y={height-16} textAnchor={ticks.length===1?"middle":index===0?"start":index===ticks.length-1?"end":"middle"} className={styles.dateLabel}>{fullDate(tick,displayLocale)}</text>)}
      </svg>
    </div>
    <div className={styles.metricDetail}>
      <label>{history.selectDate}<select aria-label={history.selectDate} value={selected.date} onChange={event=>setSelectedDate(event.target.value)}>
        {[...relevant].reverse().map(item=><option key={item.date} value={item.date}>{fullDate(item.date, displayLocale)}</option>)}
      </select></label>
      <div className={styles.metricDetailValues} role="status">
        <strong>{fullDate(selected.date,displayLocale)}</strong>
        {parts(selected).map(part=><span key={part.label}>{part.label}: <b>{displayValue(part.value)}</b></span>)}
        {metric==="calories" && <span>{copy.budget}: <b>{selected.budget_kcal==null?"—":displayValue(selected.budget_kcal)}</b></span>}
        <span>{metric==="activity"?history.loggedActivities:history.loggedMeals}: {metric==="activity"?selected.activity_count:selected.meal_count}</span>
      </div>
    </div>
  </div>;
}

export default function ProgressPage() {
  const { locale } = useI18n();
  const copy = progressCopy[locale];
  const insightText = insightCopy[locale];
  const displayLocale = progressLocale[locale];
  const zeroDirection = locale === "en"
    ? { down: "It's going down. Don't get carried away.", up: "It's going up. Charts have no tact.", flat: "Holding steady. At least someone is.", note: "One data point looks dramatic. A trend at least tries to say something." }
    : locale === "nl"
      ? { down: "Het daalt. Doe maar rustig.", up: "Het stijgt. Grafieken hebben geen tact.", flat: "Het blijft staan. Tenminste iemand.", note: "Eén meetpunt maakt indruk. Een trend probeert tenminste iets te zeggen." }
      : locale === "fr"
        ? { down: "Ça baisse. Ne vous emballez pas.", up: "Ça monte. Les graphiques manquent de tact.", flat: "Ça ne bouge pas. Au moins quelqu'un.", note: "Une donnée fait son effet. Une tendance essaie au moins de dire quelque chose." }
        : { down: "Sta scendendo. Non fare il fenomeno.", up: "Sta salendo. I grafici non hanno tatto.", flat: "Fermo lì. Almeno qualcuno.", note: "Un dato fa scena. Il trend almeno prova a dire qualcosa." };
  const { accessToken } = useAuth();
  const { experienceMode } = useExperienceMode();
  const zero = experienceMode === "zero";

  const [items, setItems] =
    useState<WeightEntry[]>([]);
  const [
    nutrition,
    setNutrition,
  ] =
    useState<NutritionProgressResponse | null>(
      null,
    );

  const [
    nutritionRange,
    setNutritionRange,
  ] =
    useState<NutritionRangeKey>("all");

  const [
    nutritionMetric,
    setNutritionMetric,
  ] =
    useState<NutritionMetric>(
      "calories",
    );

  const [
    nutritionLoading,
    setNutritionLoading,
  ] = useState(true);


  const [range, setRange] =
    useState<RangeKey>("all");

  const [loading, setLoading] =
    useState(true);

  const [saving, setSaving] =
    useState(false);

  const [error, setError] =
    useState<string | null>(null);

  const [date, setDate] =
    useState(todayIso());

  const [weight, setWeight] =
    useState("");

  async function loadWeight() {
    if (!accessToken) {
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const response =
        await getWeightHistory(accessToken);

      setItems(
        [...response.items].sort((a, b) =>
          a.date.localeCompare(b.date),
        ),
      );
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : copy.loadWeightError,
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadWeight();
  }, [accessToken]);

  useEffect(() => {
    if (!accessToken) return;
    const controller = new AbortController();
    setNutritionLoading(true);
    setNutrition(null);
    const request = nutritionRange === "all"
      ? getAllNutritionProgress(todayIso(), accessToken, controller.signal)
      : (() => {
          const { startDate, endDate } = nutritionDateRange(nutritionRange);
          return getNutritionProgress(startDate, endDate, accessToken, controller.signal);
        })();
    request.then(response => { if (!controller.signal.aborted) { setNutrition(response); setError(null); } })
      .catch(err => { if (!controller.signal.aborted) setError(err instanceof Error ? err.message : copy.loadCaloriesError); })
      .finally(() => { if (!controller.signal.aborted) setNutritionLoading(false); });
    return () => controller.abort();
  }, [accessToken, nutritionRange, copy.loadCaloriesError]);


  const visibleItems = useMemo(
    () => filterByRange(items, range),
    [items, range],
  );

  const stats = useMemo(() => {
    if (!visibleItems.length) {
      return null;
    }

    const first =
      visibleItems[0];

    const latest =
      visibleItems[visibleItems.length - 1];

    const weights =
      visibleItems.map(
        (item) => Number(item.weight),
      );

    return {
      first: Number(first.weight),
      latest: Number(latest.weight),
      change:
        Number(latest.weight) -
        Number(first.weight),
      min: Math.min(...weights),
      max: Math.max(...weights),
      count: visibleItems.length,
    };
  }, [visibleItems]);

  const nutritionStats =
    useMemo(() => {
      if (!nutrition) {
        return null;
      }

      const logged =
        nutrition.items.filter(
          (item) => item.meal_count > 0,
        );

      const comparable =
        logged.filter(
          (item) =>
            item.budget_kcal !== null,
        );

      const averageDifference =
        comparable.length
          ? comparable.reduce(
              (sum, item) =>
                sum +
                (item.difference_kcal ??
                  0),
              0,
            ) / comparable.length
          : null;

      return {
        ...nutrition.summary,
        averageDifference,
      };
    }, [nutrition]);

  const macroStats =
    useMemo(() => {
      if (!nutrition) {
        return null;
      }

      const relevant =
        nutrition.items.filter(
          (item) => item.meal_count > 0,
        );

      if (!relevant.length) {
        return null;
      }

      const average = (
        key:
          | "protein_g"
          | "carbs_g"
          | "fat_g",
      ) =>
        relevant.reduce(
          (sum, item) =>
            sum + item[key],
          0,
        ) / relevant.length;

      const protein =
        average("protein_g");

      const carbs =
        average("carbs_g");

      const fat =
        average("fat_g");

      return {
        protein,
        carbs,
        fat,
        total:
          protein +
          carbs +
          fat,
      };
    }, [nutrition]);

  const mealDistributionStats =
    useMemo(() => {
      if (!nutrition) {
        return null;
      }

      const relevant =
        nutrition.items.filter(
          (item) => item.meal_count > 0,
        );

      if (!relevant.length) {
        return null;
      }

      const totals = relevant.reduce(
        (result, item) => ({
          breakfast:
            result.breakfast +
            item.breakfast_kcal,
          lunch:
            result.lunch +
            item.lunch_kcal,
          dinner:
            result.dinner +
            item.dinner_kcal,
          other:
            result.other +
            item.other_kcal,
        }),
        {
          breakfast: 0,
          lunch: 0,
          dinner: 0,
          other: 0,
        },
      );

      const total =
        totals.breakfast +
        totals.lunch +
        totals.dinner +
        totals.other;

      if (total <= 0) {
        return null;
      }

      return {
        breakfast:
          (totals.breakfast / total) *
          100,
        lunch:
          (totals.lunch / total) *
          100,
        dinner:
          (totals.dinner / total) *
          100,
        other:
          (totals.other / total) *
          100,
      };
    }, [nutrition]);

  const metricStats =
    useMemo(() => {
      if (!nutrition) {
        return null;
      }

      const relevant =
        nutritionMetric === "activity"
          ? nutrition.items.filter(
              (item) =>
                item.activity_count > 0,
            )
          : nutrition.items.filter(
              (item) =>
                item.meal_count > 0,
            );

      if (!relevant.length) {
        return null;
      }

      const values = relevant.map(
        (item) =>
          metricValue(
            item,
            nutritionMetric,
          ),
      );

      const total = values.reduce(
        (sum, value) =>
          sum + value,
        0,
      );

      const average =
        total / values.length;

      const maximum = Math.max(
        ...values,
      );

      const activeDays =
        nutrition.items.filter(
          (item) =>
            item.activity_count > 0,
        ).length;

      return {
        average,
        total,
        maximum,
        count: relevant.length,
        activeDays,
      };
    }, [
      nutrition,
      nutritionMetric,
    ]);

  const progressInsights =
    useMemo(() => {
      const result: Array<{
        eyebrow: string;
        title: string;
        body: string;
        tone: "navy" | "coral" | "neutral";
      }> = [];

      /*
       * Weight
       *
       * Descriptive only: we report the direction
       * observed in the currently selected weight
       * period. We do not claim nutrition caused it.
       */
      if (
        stats &&
        stats.count >= 2 &&
        Math.abs(stats.change) >= 0.1
      ) {
        const decreasing =
          stats.change < 0;

        result.push({
          eyebrow: insightText.weight,
          title: decreasing
            ? insightText.weightDown(formatWeight(Math.abs(stats.change), displayLocale))
            : insightText.weightUp(formatWeight(Math.abs(stats.change), displayLocale)),
          body: insightText.weightBody,
          tone: "navy",
        });
      }

      /*
       * Calories / budget
       */
      if (
        nutritionStats &&
        nutritionStats.days_with_budget > 0
      ) {
        const within =
          nutritionStats.days_within_budget;

        const total =
          nutritionStats.days_with_budget;

        const percentage =
          Math.round(
            (within / total) * 100,
          );

        result.push({
          eyebrow: insightText.budget,
          title:
            percentage >= 70
              ? insightText.within(within, total)
              : insightText.over(total - within, total),
          body:
            percentage >= 70
              ? insightText.budgetGood(percentage)
              : insightText.budgetOther(percentage),
          tone:
            percentage >= 70
              ? "navy"
              : "coral",
        });
      }

      /*
       * Meal distribution
       */
      if (mealDistributionStats) {
        const meals = [
          {
            label: insightText.mealLabels[0],
            value:
              mealDistributionStats.breakfast,
          },
          {
            label: insightText.mealLabels[1],
            value:
              mealDistributionStats.lunch,
          },
          {
            label: insightText.mealLabels[2],
            value:
              mealDistributionStats.dinner,
          },
          {
            label: insightText.mealLabels[3],
            value:
              mealDistributionStats.other,
          },
        ];

        const dominant =
          [...meals].sort(
            (a, b) => b.value - a.value,
          )[0];

        if (
          dominant &&
          dominant.value >= 35
        ) {
          result.push({
            eyebrow: insightText.distribution,
            title: insightText.mealTitle(dominant.label, Math.round(dominant.value)),
            body: insightText.mealBody,
            tone:
              dominant.value >= 50
                ? "coral"
                : "neutral",
          });
        }
      }

      /*
       * Macros
       */
      if (
        macroStats &&
        macroStats.protein > 0
      ) {
        result.push({
          eyebrow: insightText.protein,
          title: insightText.proteinTitle(roundKcal(macroStats.protein, displayLocale)),
          body: insightText.proteinBody,
          tone: "navy",
        });
      }

      /*
       * Activity
       */
      if (
        metricStats &&
        nutritionMetric === "activity" &&
        metricStats.activeDays > 0
      ) {
        const averageActivity =
          metricStats.total /
          metricStats.activeDays;

        result.push({
          eyebrow: insightText.activity,
          title: insightText.activityTitle(metricStats.activeDays),
          body: insightText.activityBody(roundKcal(metricStats.total, displayLocale), roundKcal(averageActivity, displayLocale)),
          tone:
            averageActivity >= 500
              ? "navy"
              : "coral",
        });
      }

      return result.slice(0, 4);
    }, [
      stats,
      nutritionStats,
      mealDistributionStats,
      macroStats,
      metricStats,
      nutritionMetric,
      displayLocale,
      insightText,
    ]);

  async function saveWeight() {
    if (!accessToken) {
      return;
    }

    const numericWeight =
      Number(weight.replace(",", "."));

    if (
      !Number.isFinite(numericWeight) ||
      numericWeight <= 0
    ) {
      setError(
        copy.invalidWeight,
      );
      return;
    }

    setSaving(true);
    setError(null);

    try {
      await createWeight(
        {
          date,
          weight: numericWeight,
        },
        accessToken,
      );

      setWeight("");
      await loadWeight();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : copy.saveWeightError,
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <AppNav />

      <main className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.brand}>
            {copy.progress}
          </p>

          <h1>
            {zero
              ? copy.zeroTitle
              : copy.title}
          </h1>

          <p className={styles.subtitle}>
            {zero
              ? copy.zeroSubtitle
              : copy.subtitle}
          </p>
        </div>
      </header>

      {error ? (
        <section className={styles.errorCard}>
          <strong>
            {copy.errorTitle}
          </strong>
          <p>{error}</p>
        </section>
      ) : null}

      <section className={styles.hero}>
        <div className={styles.heroSummary}>
          <p className={styles.kicker}>
            {copy.currentWeight}
          </p>

          <div className={styles.currentWeight}>
            {items.length
              ? formatWeight(Number(items.at(-1)!.weight), displayLocale)
              : "—"}
            <span>kg</span>
          </div>

          {stats && stats.count >= 2 ? (
            <p
              className={
                stats.change < 0
                  ? styles.changeDown
                  : stats.change > 0
                    ? styles.changeUp
                    : styles.changeNeutral
              }
            >
              {stats.change > 0 ? "+" : ""}
              {formatWeight(stats.change, displayLocale)} kg {copy.inPeriod}
            </p>
          ) : (
            <p className={styles.muted}>
              {stats?.count === 1 ? copy.needTwo : copy.noMeasurement}
            </p>
          )}
          {stats && stats.count >= 2 && <div className={styles.directionNote}>
            <span aria-hidden="true">↘</span>
            <div>
              <strong>
                {zero
                  ? stats && stats.change < 0
                    ? zeroDirection.down
                    : stats && stats.change > 0
                      ? zeroDirection.up
                      : zeroDirection.flat
                  : stats && stats.change < 0
                    ? copy.down
                    : copy.forming}
              </strong>
              <small>
                {zero
                  ? zeroDirection.note
                  : copy.directionNote}
              </small>
            </div>
          </div>}
        </div>

        <HeroWeightChart
          items={visibleItems}
          range={range}
          onRange={setRange}
        />

        <form
          className={styles.weightForm}
          onSubmit={(event) => {
            event.preventDefault();
            void saveWeight();
          }}
        >
          <label>
            {copy.date}
            <input
              type="date"
              value={date}
              onChange={(event) => {
                setDate(event.target.value);
              }}
            />
          </label>

          <label>
            {copy.weight}
            <div className={styles.weightInput}>
              <input
                type="text"
                inputMode="decimal"
                placeholder="82,4"
                value={weight}
                onChange={(event) => {
                  setWeight(event.target.value);
                }}
              />
              <span>kg</span>
            </div>
          </label>

          <button
            type="submit"
            disabled={saving}
          >
            {saving
              ? copy.saving
              : copy.saveWeight}
          </button>
        </form>
      </section>

      <section className={styles.topStatsGrid}>
        <article><span className={styles.statIcon}>↗</span><div><strong>{stats && stats.count >= 2 ? `${stats.change > 0 ? "+" : ""}${formatWeight(stats.change, displayLocale)} kg` : "—"}</strong><span>{copy.periodChange}</span></div></article>
        <article><span className={styles.statIcon}>▣</span><div><strong>{stats?.count ?? 0}</strong><span>{copy.measurementsTotal}</span></div></article>
        <article><span className={`${styles.statIcon} ${styles.statIconWarm}`}>◎</span><div><strong>{nutritionStats?.days_with_budget ? `${nutritionStats.days_within_budget}/${nutritionStats.days_with_budget}` : "—"}</strong><span>{copy.daysInBudget}</span></div></article>
        <article><span className={`${styles.statIcon} ${styles.statIconLilac}`}>◇</span><div><strong>{macroStats ? `${roundKcal(macroStats.protein, displayLocale)} g` : "—"}</strong><span>{copy.averageProtein}</span></div></article>
      </section>

      <section className={styles.overviewSection}>
        <div className={styles.sectionHeader}>
          <div>
            <p className={styles.kicker}>
              {copy.yourStory}
            </p>
            <h2>
              {zero ? copy.zeroPicture : copy.completePicture}
            </h2>
            <p className={styles.sectionSubtitle}>
              {zero
                ? copy.zeroStoryIntro
                : copy.storyIntro}
            </p>
          </div>

        </div>
        <div className={styles.overviewGrid}>
          <div className={styles.overviewChart}>
            {loading ? <div className={styles.loadingChart}>{copy.loadingHistory}</div> : <WeightChart items={visibleItems} />}
          </div>
          <aside className={styles.insightPanel}>
            <p className={styles.kicker}>{copy.insight}</p>
            <h3>
              {zero ? copy.zeroWorking : copy.working}
            </h3>
            {progressInsights.length ? progressInsights.slice(0, 3).map((insight, index) => (
              <article key={`${insight.eyebrow}-summary-${index}`}>
                <span aria-hidden="true">{index === 0 ? "↓" : index === 1 ? "◔" : "✓"}</span>
                <div><strong>{insight.title}</strong><p>{insight.body}</p></div>
              </article>
            )) : (
              <p className={styles.muted}>
                {zero
                  ? copy.zeroKeepLogging
                  : copy.keepLogging}
              </p>
            )}
            <Link href="#nutrition-detail" className={styles.insightLink}>{copy.nutritionDetail} →</Link>
          </aside>
        </div>
      </section>

      <section className={styles.analyticsSection} id="nutrition-detail">
        <div className={styles.sectionHeader}>
          <div>
            <p className={styles.kicker}>
              {zero ? copy.zeroTrend : copy.trend}
            </p>

            <h2>
              {zero
                ? copy.zeroNutritionActivity
                : copy.nutritionActivity}
            </h2>

            <p className={styles.sectionSubtitle}>
              {zero
                ? copy.zeroNutritionIntro
                : metricDescription(
                    nutritionMetric,
                    copy,
                  )}
            </p>
          </div>
        </div>

        <div className={styles.analyticsControls}>
          <label>
            <span>{copy.view}</span>

            <select
              value={nutritionMetric}
              onChange={(event) => {
                setNutritionMetric(
                  event.target
                    .value as NutritionMetric,
                );
              }}
            >
              {NUTRITION_METRICS.map(
                (option) => (
                  <option
                    key={option}
                    value={option}
                  >
                    {metricLabel(option, copy)}
                  </option>
                ),
              )}
            </select>
          </label>

          <label>
            <span>{copy.period}</span>

            <select
              aria-label={HISTORY_COPY[locale].nutritionPeriod}
              value={nutritionRange}
              onChange={(event) => {
                setNutritionRange(
                  event.target
                    .value as NutritionRangeKey,
                );
              }}
            >
              {NUTRITION_RANGE_OPTIONS.map(
                (option) => (
                  <option
                    key={option.key}
                    value={option.key}
                  >
                    {option.key === "all" ? HISTORY_COPY[locale].allHistory : `${option.key} ${copy.days}`}
                  </option>
                ),
              )}
            </select>
          </label>
        </div>

        {nutritionLoading ? (
          <div className={styles.loadingChart}>
            {copy.loadingData}
          </div>
        ) : nutrition ? (
          <DailyMetricsChart
            items={nutrition.items}
            metric={nutritionMetric}
          />
        ) : null}
      </section>

      {nutritionMetric === "calories" ? (
        <section className={styles.nutritionStatsGrid}>
          <article>
            <span>{copy.averageConsumed}</span>
            <strong>
              {nutritionStats
                ? `${roundKcal(
                    nutritionStats
                      .average_consumed_kcal,
                    displayLocale,
                  )} kcal`
                : "—"}
            </strong>
          </article>

          <article>
            <span>{copy.averageBudget}</span>
            <strong>
              {nutritionStats
                  ?.average_budget_kcal !==
                null &&
              nutritionStats
                  ?.average_budget_kcal !==
                undefined
                ? `${roundKcal(
                    nutritionStats
                      .average_budget_kcal,
                    displayLocale,
                  )} kcal`
                : "—"}
            </strong>
          </article>

          <article>
            <span>{copy.withinBudget}</span>
            <strong>
              {nutritionStats &&
              nutritionStats.days_with_budget >
                0
                ? `${nutritionStats.days_within_budget}/${nutritionStats.days_with_budget}`
                : "—"}
            </strong>
          </article>

          <article>
            <span>{copy.averageDifference}</span>
            <strong>
              {nutritionStats
                  ?.averageDifference !==
                null &&
              nutritionStats
                  ?.averageDifference !==
                undefined
                ? `${nutritionStats.averageDifference > 0 ? "+" : ""}${roundKcal(
                    nutritionStats
                      .averageDifference,
                    displayLocale,
                  )} kcal`
                : "—"}
            </strong>
          </article>
        </section>
      ) : nutritionMetric === "macros" ? (
        <section className={styles.nutritionStatsGrid}>
          <article>
            <span>{copy.averageProtein}</span>
            <strong>
              {macroStats
                ? `${roundKcal(
                    macroStats.protein,
                    displayLocale,
                  )} g`
                : "—"}
            </strong>
          </article>

          <article>
            <span>{copy.averageCarbs}</span>
            <strong>
              {macroStats
                ? `${roundKcal(
                    macroStats.carbs,
                    displayLocale,
                  )} g`
                : "—"}
            </strong>
          </article>

          <article>
            <span>{copy.averageFat}</span>
            <strong>
              {macroStats
                ? `${roundKcal(
                    macroStats.fat,
                    displayLocale,
                  )} g`
                : "—"}
            </strong>
          </article>

          <article>
            <span>{copy.averageMacros}</span>
            <strong>
              {macroStats
                ? `${roundKcal(
                    macroStats.total,
                    displayLocale,
                  )} g`
                : "—"}
            </strong>
          </article>
        </section>
      ) : nutritionMetric === "meals" ? (
        <section className={styles.nutritionStatsGrid}>
          <article>
            <span>{copy.breakfast}</span>
            <strong>
              {mealDistributionStats
                ? `${Math.round(
                    mealDistributionStats.breakfast,
                  )}%`
                : "—"}
            </strong>
          </article>

          <article>
            <span>{copy.lunch}</span>
            <strong>
              {mealDistributionStats
                ? `${Math.round(
                    mealDistributionStats.lunch,
                  )}%`
                : "—"}
            </strong>
          </article>

          <article>
            <span>{copy.dinner}</span>
            <strong>
              {mealDistributionStats
                ? `${Math.round(
                    mealDistributionStats.dinner,
                  )}%`
                : "—"}
            </strong>
          </article>

          <article>
            <span>{copy.other}</span>
            <strong>
              {mealDistributionStats
                ? `${Math.round(
                    mealDistributionStats.other,
                  )}%`
                : "—"}
            </strong>
          </article>
        </section>
      ) : (
        <section className={styles.nutritionStatsGrid}>
          <article>
            <span>{copy.dailyAverage}</span>
            <strong>
              {metricStats
                ? `${roundKcal(
                    metricStats.average,
                    displayLocale,
                  )} ${metricUnit(
                    nutritionMetric,
                  )}`
                : "—"}
            </strong>
          </article>

          <article>
            <span>{copy.periodTotal}</span>
            <strong>
              {metricStats
                ? `${roundKcal(
                    metricStats.total,
                    displayLocale,
                  )} ${metricUnit(
                    nutritionMetric,
                  )}`
                : "—"}
            </strong>
          </article>

          <article>
            <span>{copy.activeDays}</span>
            <strong>
              {metricStats
                ? metricStats.activeDays
                : "—"}
            </strong>
          </article>

          <article>
            <span>{copy.dailyMaximum}</span>
            <strong>
              {metricStats
                ? `${roundKcal(
                    metricStats.maximum,
                    displayLocale,
                  )} ${metricUnit(
                    nutritionMetric,
                  )}`
                : "—"}
            </strong>
          </article>
        </section>
      )}
      <section className={styles.consistencySection}>
        <div>
          <p className={styles.kicker}>
            {zero ? copy.zeroConsistency : copy.consistency}
          </p>
          <h2>{copy.last7}</h2>
          <p className={styles.sectionSubtitle}>
            {zero
              ? copy.zeroConsistencyIntro
              : copy.consistencyIntro}
          </p>
        </div>
        <div className={styles.consistencyDays}>
          {(nutrition?.items ?? []).slice(-7).map((item) => {
            const difference = item.difference_kcal;
            const state = item.meal_count === 0 || difference === null ? "empty" : difference > 100 ? "surplus" : difference < -100 ? "deficit" : "maintenance";
            return (
              <article key={`consistency-${item.date}`}>
                <span className={`${styles.dayRing} ${styles[`dayRing_${state}`]}`}>{state === "deficit" ? "↓" : state === "surplus" ? "↑" : state === "maintenance" ? "=" : "·"}</span>
                <strong>{new Date(`${item.date}T00:00:00`).toLocaleDateString(displayLocale, { weekday: "short" })}</strong>
                <small>{formatDate(item.date, displayLocale)}</small>
              </article>
            );
          })}
          {!nutrition?.items.length ? <p className={styles.muted}>{copy.noWeekData}</p> : null}
        </div>
      </section>

      </main>
    </>
  );
}
