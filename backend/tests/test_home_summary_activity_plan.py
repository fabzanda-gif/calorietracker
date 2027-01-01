from datetime import date
from types import SimpleNamespace

from backend.api.routers.home_summary import get_home_summary


def test_home_summary_manual_activity_levels_and_planned_sport():
    day = date(2026, 12, 31)
    for level, movement in (("rest", 0), ("moderate", 150), ("active", 300)):
        daily = SimpleNamespace(get_for_date_compatible=lambda **kwargs: {"activity_plan": level})
        meals = SimpleNamespace(list_for_date_compatible=lambda *args: [{"meal_type": "Colazione", "calories": 400}])
        activities = SimpleNamespace(list_date_range=lambda *args: [{"date": "2026-12-30", "burned_calories": 700}])
        planned = SimpleNamespace(list_range=lambda *args: [
            {"id": 8, "scheduled_date": str(day), "status": "planned", "activity_type": "Padel", "duration_minutes": 90},
        ])
        weight = SimpleNamespace(latest=lambda *args: {"weight": 83})
        result = get_home_summary(
            day, SimpleNamespace(id="test", metadata={"height": 180, "gender": "Uomo", "birth_date": "1990-01-01", "goal_mode": "maintenance"}),
            meals, activities, daily, planned, weight,
        )
        assert result["activity_plan"] == level
        assert result["activity_breakdown"]["historical_kcal"] == 0
        assert result["activity_breakdown"]["daily_movement_kcal"] == movement
        assert result["activity_breakdown"]["planned_kcal"] == 750
        assert result["budget"]["maintenance_kcal"] == result["profile_goal"]["bmr"] + movement + 750
