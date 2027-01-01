from __future__ import annotations

from typing import Any
from backend.services.activity_movement import normalize_activity_type

# Canonical values written by the Home selector. Legacy labels keep their
# previous automatic interpretation until a user makes a new selection.
DAILY_ALLOWANCES = {"rest": 0.0, "moderate": 150.0, "active": 300.0}


def explicit_daily_plan(value: Any) -> str | None:
    normalized = str(value or "").strip().casefold()
    return normalized if normalized in DAILY_ALLOWANCES else None


def _routine_movement(item: dict) -> bool:
    name = str(item.get("activity_name") or item.get("title") or "").casefold()
    return name.startswith(("passi", "steps")) or normalize_activity_type(
        item.get("activity_type") or name
    ) in {"Camminata", "Bicicletta"}


def manual_daily_energy(*, level: str, actual_kcal: float, actual_activities: list[dict], planned_energy: dict) -> dict:
    """Walking/cycling/steps already logged or planned consume the allowance.
    Other sessions are included separately; old workouts are not reused.
    """
    allowance = DAILY_ALLOWANCES[level]
    planned = max(0.0, float(planned_energy.get("estimated_kcal") or 0))
    actual = max(0.0, float(actual_kcal))
    routine_actual = sum(
        max(0.0, float(item.get("burned_calories") or 0))
        for item in actual_activities if _routine_movement(item)
    )
    routine_planned = sum(
        max(0.0, float(item.get("estimated_kcal") or 0))
        for item in planned_energy.get("items", []) if _routine_movement(item)
    )
    remaining_allowance = max(0.0, allowance - min(actual, routine_actual) - min(planned, routine_planned))
    return {
        "actual_kcal": round(actual, 2),
        "historical_kcal": 0.0,
        "daily_movement_kcal": round(remaining_allowance, 2),
        "planned_kcal": round(planned, 2),
        "activity_kcal": actual + remaining_allowance + planned,
    }
