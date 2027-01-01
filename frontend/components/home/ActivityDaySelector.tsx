"use client";

import { useState } from "react";
import type { AppLocale } from "@/components/i18n/I18nProvider";
import type { DailyActivityPlan } from "@/lib/api/day";
import styles from "./HomeLite.module.css";

const COPY = {
  it: { title: "Movimento previsto oggi", auto: "Auto", rest: "Tranquilla", moderate: "Moderata", active: "Attiva", hint: "Solo movimento quotidiano: bici, camminate e spostamenti. Gli allenamenti sono calcolati a parte.", saving: "Aggiornamento…", error: "Non è stato possibile confermare il nuovo budget. Riprova.", locked: "Giornata orientata al recupero." },
  en: { title: "Expected movement today", auto: "Auto", rest: "Quiet", moderate: "Moderate", active: "Active", hint: "Everyday movement: cycling, walking and commuting. Workouts are calculated separately.", saving: "Updating…", error: "Could not confirm the new budget. Try again.", locked: "Recovery day." },
  nl: { title: "Verwachte beweging vandaag", auto: "Auto", rest: "Rustig", moderate: "Matig", active: "Actief", hint: "Dagelijkse beweging: fietsen, wandelen en reizen. Trainingen worden apart berekend.", saving: "Bijwerken…", error: "Het nieuwe budget kon niet worden bevestigd. Probeer opnieuw.", locked: "Hersteldag." },
  fr: { title: "Mouvement prévu aujourd’hui", auto: "Auto", rest: "Calme", moderate: "Modérée", active: "Active", hint: "Mouvement quotidien : vélo, marche et trajets. Les entraînements sont calculés séparément.", saving: "Mise à jour…", error: "Impossible de confirmer le nouveau budget. Réessayez.", locked: "Journée de récupération." },
} as const;

export function ActivityDaySelector({ value, locked, locale, onSave }: {
  value: DailyActivityPlan; locked?: boolean; locale: AppLocale;
  onSave: (plan: DailyActivityPlan) => Promise<void>;
}) {
  const copy = COPY[locale];
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const options = [null, "rest", "moderate", "active"] as const;
  async function choose(next: DailyActivityPlan) {
    if (saving || locked || next === value) return;
    setSaving(true);
    setError(false);
    try { await onSave(next); }
    catch { setError(true); }
    finally { setSaving(false); }
  }
  return (
    <div className={styles.activityDay}>
      <div className={styles.activityDayHeader}>
        <strong id="activity-day-title">{copy.title}</strong>
        <div className={styles.activityDayOptions} role="group" aria-labelledby="activity-day-title">
          {options.map((option) => (
            <button type="button" key={option ?? "auto"} aria-pressed={option === value}
              disabled={saving || locked} onClick={() => void choose(option)}>
              {copy[option ?? "auto"]}
            </button>
          ))}
        </div>
      </div>
      <p>{locked ? copy.locked : copy.hint}</p>
      {saving && <p role="status">{copy.saving}</p>}
      {error && <p role="alert">{copy.error}</p>}
    </div>
  );
}
