import { expect, test, type Page } from "@playwright/test";
import type { HomeSummaryResponse } from "../lib/api/day";

// Real AuthProvider, Supabase SDK, AuthGate and UI; mocked network boundaries.
// These tests always run in CI without production accounts or secrets.
const user = {
  id: "00000000-0000-0000-0000-000000000001", aud: "authenticated",
  role: "authenticated", email: "test@sanosync.example",
  app_metadata: { provider: "email" }, user_metadata: { name: "Test" },
  created_at: "2026-01-01T00:00:00Z",
};
const accessToken = [
  { alg: "HS256", typ: "JWT" },
  { sub: user.id, exp: 4102444800, role: "authenticated", aud: "authenticated" },
].map((value) => Buffer.from(JSON.stringify(value)).toString("base64url")).join(".") + ".test-signature";

const renewedAccessToken = accessToken.replace(".test-signature", ".renewed-signature");

function summary(withMeal: boolean): HomeSummaryResponse {
  return {
    date: "2026-11-08", context: null, activity_plan: null,
    engagement: { state: "active", days_since_last_meal: 0 }, special_period: null,
    hero: { kind: "normal", title: "La tua giornata", message: "Tutto aggiornato", icon: "✓" },
    budget: { daily_budget_kcal: 2000, consumed_kcal: withMeal ? 300 : 0,
      available_kcal: withMeal ? 1700 : 2000, maintenance_kcal: 2200,
      protein_consumed_g: 20, protein_target_g: 100, protein_remaining_g: 80 },
    profile_goal: { goal_mode: "loss", goal_adjustment_kcal: 200, bmr: 1600,
      protein_target_g: 100, profile_complete_for_budget: true },
    latest_weight: null,
    meals: withMeal ? [{ id: "meal-1", meal_type: "Colazione", name: "Yogurt di prova", calories: 300 }] : [],
    activities: [], planned_today: [], planned_tomorrow: [],
    meta: { history_days_used: 7, ai_calls: 0, average_activity_kcal_7d: 450 },
  };
}

async function mockServices(page: Page, options: { failActivityOnce?: boolean; previewError?: boolean; loggedMealType?: string } = {}) {
  let aiMealLogged = false;
  let failActivity = options.failActivityOnce ?? false;
  const activity = { id: "activity-1", date: new Date().toISOString().slice(0, 10),
    activity_name: "Corsa del parco", activity_type: "Corsa", burned_calories: 300,
    duration_seconds: 1800, distance_meters: 5000, route_points: [], series_points: [] };
  let withMeal = true;
  let dayPlan: HomeSummaryResponse['activity_plan'] = null;
  const routine: Record<string, string> = { monday: "home" };
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/rest/v1/strength_load_profiles**", (route) => route.fulfill({ json: [] }));
  await page.route("**/rest/v1/meals?**", async (route) => {
    const params = new URL(route.request().url()).searchParams;
    expect(params.get("user_id")).toBe(`eq.${user.id}`);
    expect(params.get("select")).toBe("date");
    const today = params.getAll("date").find((value) => value.startsWith("lte."))!.slice(4);
    const previous = (days: number) => {
      const date = new Date(`${today}T00:00:00Z`);
      date.setUTCDate(date.getUTCDate() - days);
      return date.toISOString().slice(0, 10);
    };
    const dates = [...(withMeal || aiMealLogged ? [today, today] : []), previous(1), previous(3)];
    await route.fulfill({ json: dates.map((date) => ({ date })) });
  });
  await page.route("**/auth/v1/**", async (route) => {
    if (route.request().url().includes("/logout")) {
      await route.fulfill({ status: 204 });
      return;
    }
    await route.fulfill({ json: route.request().url().includes("/token") ? {
      access_token: accessToken, refresh_token: "test-refresh-token",
      token_type: "bearer", expires_in: 3600, user,
    } : user });
  });
  await page.route("http://localhost:8000/**", async (route) => {
    expect([`Bearer ${accessToken}`, `Bearer ${renewedAccessToken}`]).toContain(route.request().headers().authorization);
    const path = new URL(route.request().url()).pathname;
    let json: unknown;
    if (path === "/profile") json = { id: user.id, metadata: user.user_metadata };
    else if (path === "/onboarding/status") json = { completed: true, preferred_days: [], priority_muscles: [] };
    else if (path.startsWith("/home-summary/")) {
      const home = summary(withMeal);
      home.activity_plan = dayPlan;
      if (dayPlan && home.budget) {
        const movement = dayPlan === 'moderate' ? 150 : dayPlan === 'active' ? 300 : 0;
        home.activity_breakdown = { actual_kcal: 0, historical_kcal: 0, daily_movement_kcal: movement, planned_kcal: 0 };
        home.budget.maintenance_kcal = 1600 + movement;
        home.budget.daily_budget_kcal = home.budget.maintenance_kcal - 200;
        home.budget.available_kcal = home.budget.daily_budget_kcal - home.budget.consumed_kcal;
      }
      if (options.loggedMealType) home.meals = home.meals.map((meal) => ({ ...meal, meal_type: options.loggedMealType! }));
      if (aiMealLogged) home.meals.push({ id: "ai-meal", meal_type: "Pranzo", name: "Pasta al pomodoro", calories: 500 });
      json = home;
    }
    else if (path.startsWith("/daily-logs/") && route.request().method() === "PATCH") {
      const body = route.request().postDataJSON();
      expect(Object.keys(body)).toEqual(["activity_plan"]);
      dayPlan = body.activity_plan;
      json = { updated: true, item: { activity_plan: dayPlan } };
    }
    else if (path === "/meals/conversational/day-preview") {
      if (options.previewError) { await route.fulfill({ status: 503, json: { detail: "AI unavailable" } }); return; }
      json = { status: "preview", needs_review: false, requires_confirmation: true, actions: [
        { id: "meal-ai", kind: "meal", date: "2026-11-08", meal_type: "Pranzo", items: [{ name: "Pasta al pomodoro", calories: 500, protein: 15, carbs: 80, fat: 10 }], totals: { calories: 500 }, requires_confirmation: true },
        { id: "activity-ai", kind: "activity", date: "2026-11-08", activity_name: "Corsa AI", activity_type: "Corsa", burned_calories: 250, duration_seconds: 1800, distance_meters: 5000, requires_confirmation: true },
        { id: "weight-ai", kind: "weight", date: "2026-11-08", weight_kg: 77, requires_confirmation: true },
      ] };
    }
    else if (path === "/meals/conversational/confirm") { aiMealLogged = true; json = { created: true, item: {} }; }
    else if (path === "/activities" && route.request().method() === "POST") {
      if (failActivity) { failActivity = false; await route.fulfill({ status: 503, json: { detail: "Try again" } }); return; }
      json = { created: true, item: {} };
    }
    else if (path === "/weight" && route.request().method() === "POST") json = { created: true, item: {} };
    else if (path === "/meals/meal-1" && route.request().method() === "DELETE") {
      withMeal = false;
      json = { deleted: true };
    } else if (path === "/weekly-schedule") {
      if (route.request().method() === "PUT") {
        const labels = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
        for (const day of route.request().postDataJSON().days) routine[labels[day.day_of_week - 1]] = day.context;
      }
      json = { days: routine, items: [], week_start: "2026-11-02" };
    }
    else if (path === "/progress/history-start") json = { start_date: null };
    else if (path === "/progress/nutrition") json = { items: [], summary: {
      logged_days: 0, average_consumed_kcal: 0, days_within_budget: 0, days_with_budget: 0,
    } };
    else if (path === "/activities/overview") json = { items: [activity], energy_days: [], summary: {} };
    else if (path === "/activities/range") json = { items: [activity], count: 1 };
    else if (path === "/activities/comment") json = { comment: "Attività registrata.", source: "fallback" };
    else if (path === "/activities/training-plans" || path === "/strength/plans") json = { items: [], count: 0 };
    else if (path.startsWith("/activities/movement/")) json = { total_steps: 0, net_daily_steps: 0, estimated_training_steps: 0, applied_step_offset: 0, step_calories: 0 };
    else if (path === "/coach/reconcile") json = { policy: "balanced", load_events: [], adjustments: [], history: [], summary: { events: 0, proposed: 0, auto_applied: 0 } };
    else if (path === "/coach/preferences") json = { priority: "balanced" };
    else if (path === "/weight/latest") json = { item: null };
    else if (path.endsWith("/status") && path.startsWith("/integrations/")) json = { connected: false, configured: false };
    else if (path === "/auth-events/login") json = { notified: true };
    else if (path === "/notifications/vapid-public-key") json = { public_key: "test" };
    else if (["/activities/planned", "/special-periods", "/weight"].includes(path)) json = { items: [], count: 0 };
    else throw new Error(`Missing API fixture: ${route.request().method()} ${path}`);
    await route.fulfill({ json });
  });
  return errors;
}

async function signIn(page: Page) {
  await page.goto("/");
  await page.getByLabel("Email").fill(user.email);
  await page.getByLabel("Password").fill("test-password");
  await page.getByRole("button", { name: "Accedi", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Test");
  await expect(page.getByText("Yogurt di prova", { exact: true })).toBeVisible();
}

test("login and public legal pages remain accessible", async ({ page }) => {
  await mockServices(page);
  await page.goto("/");
  await expect(page.getByLabel("Email")).toBeVisible();
  await expect(page.getByRole("button", { name: "Accedi", exact: true })).toBeVisible();
  for (const path of ["/privacy", "/terms"]) {
    await page.goto(path);
    await expect(page.getByLabel("Password")).toHaveCount(0);
    await expect(page.locator("main")).toBeVisible();
  }
});

test("signed-in users can navigate the current primary areas", async ({ page }) => {
  const errors = await mockServices(page);
  await signIn(page);
  for (const path of ["/activities", "/food", "/insights", "/"]) {
    await page.locator(`a[href="${path}"]`).first().click();
    await expect(page).toHaveURL(new RegExp(path === "/" ? "/$" : `${path}$`));
    await expect(page.locator("main h1")).toBeVisible();
  }
  expect(errors).toEqual([]);
});


test("session renewal keeps the Home mounted and avoids repeated onboarding calls", async ({ page }) => {
  const errors = await mockServices(page);
  const calls: string[] = [];
  page.on("request", (request) => {
    if (request.url().startsWith("http://localhost:8000/"))
      calls.push(new URL(request.url()).pathname);
  });
  await signIn(page);
  const input = page.getByLabel("Pasti, attività o peso", { exact: true });
  await input.fill("Bozza da conservare durante il rinnovo");

  // Supabase broadcasts auth changes across tabs using its storage key.
  // A new User object and a rotated token must not remount the app.
  const refresh = page.waitForRequest((request) =>
    new URL(request.url()).pathname.startsWith("/home-summary/") &&
    request.headers().authorization === `Bearer ${renewedAccessToken}`,
  );
  await page.evaluate((token) => {
    const key = Object.keys(localStorage).find((name) => name.startsWith("sb-") && name.endsWith("-auth-token"));
    if (!key) throw new Error("Missing Supabase session");
    const session = JSON.parse(localStorage.getItem(key)!);
    const channel = new BroadcastChannel(key);
    channel.postMessage({ event: "SIGNED_IN", session });
    channel.postMessage({ event: "TOKEN_REFRESHED", session: { ...session, access_token: token } });
    channel.close();
  }, renewedAccessToken);
  await refresh;
  await expect(input).toHaveValue("Bozza da conservare durante il rinnovo");
  await expect(page.getByText("Yogurt di prova", { exact: true })).toBeVisible();
  expect(calls.filter((path) => path === "/onboarding/status")).toHaveLength(1);
  expect(calls.filter((path) => path === "/profile")).toHaveLength(1);
  expect(calls.filter((path) => path === "/auth-events/login")).toHaveLength(1);
  expect(errors).toEqual([]);
});

test("Home meal streak counts dates once and survives deleting today's last meal", async ({ page }) => {
  const errors = await mockServices(page);
  await signIn(page);
  const streak = page.getByRole("status", { name: "Streak pasti" });
  await expect(streak).toContainText("2 giorni di fila");
  page.on("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Elimina", exact: true }).click();
  await expect(streak).toContainText("1 giorno di fila");
  expect(errors).toEqual([]);
});

test("meal deletion updates the current home and survives reload", async ({ page }) => {
  const errors = await mockServices(page);
  await signIn(page);
  page.on("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Elimina", exact: true }).click();
  await expect(page.getByText("Yogurt di prova", { exact: true })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Test");
  await expect(page.getByRole("heading", { name: "Giornata sotto controllo", exact: true })).toBeVisible();
  await expect(page.getByText("Yogurt di prova", { exact: true })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("logout removes access to authenticated pages", async ({ page }) => {
  await mockServices(page);
  await signIn(page);
  await page.getByRole("button", { name: /Esci/i }).click();
  await expect(page.getByLabel("Password")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Password")).toBeVisible();
});


for (const viewport of [{ name: "desktop", width: 1280, height: 900 }, { name: "mobile", width: 390, height: 844 }]) {
  test(`activity recap and nested programs on ${viewport.name}`, async ({ page }, testInfo) => {
    await page.setViewportSize(viewport);
    const errors = await mockServices(page);
    const futureCalls: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes("/activities/planned")) futureCalls.push(request.url());
    });
    await signIn(page);
    await page.locator('a[href="/activities"]:visible').first().click();
    await expect(page.getByRole("heading", { name: "Attività", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Ultimi 30 giorni", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Attività registrate", exact: true })).toBeVisible();
    await expect(page.getByText("Corsa del parco", { exact: true }).first()).toBeVisible();
    await expect(page.getByRole("tab", { name: "Palestra", exact: true })).toHaveCount(0);
    await expect(page.locator('a[href="/plan"]')).toHaveCount(0);
    expect(futureCalls).toEqual([]);
    await page.screenshot({ path: testInfo.outputPath(`activity-recap-${viewport.name}.png`), fullPage: false });
    await page.getByRole("link", { name: "Programmi di allenamento →", exact: true }).click();
    await expect(page).toHaveURL(/\/activities\/programs$/);
    await expect(page.getByRole("heading", { name: "Programmi", exact: true })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Corsa", exact: true })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("heading", { name: "Attività registrate", exact: true })).toHaveCount(0);
    await page.getByRole("tab", { name: "Palestra", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Il tuo programma in palestra", exact: true })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Palestra", exact: true })).toHaveAttribute("aria-selected", "true");
    await page.getByRole("tab", { name: "Palestra", exact: true }).press("ArrowLeft");
    await expect(page.getByRole("tab", { name: "Corsa", exact: true })).toHaveAttribute("aria-selected", "true");
    await page.getByRole("tab", { name: "Corsa", exact: true }).press("ArrowRight");
    await expect(page.getByRole("tab", { name: "Palestra", exact: true })).toHaveAttribute("aria-selected", "true");
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: testInfo.outputPath(`activity-programs-${viewport.name}.png`), fullPage: false });
    await page.getByRole("link", { name: "← Attività", exact: true }).click();
    await expect(page).toHaveURL(/\/activities$/);
    expect(errors).toEqual([]);
  });
}

test("old Plan links redirect to Activities", async ({ page }) => {
  await mockServices(page);
  await signIn(page);
  await page.goto("/plan");
  await expect(page).toHaveURL(/\/activities$/);
  await expect(page.getByRole("heading", { name: "Attività", exact: true })).toBeVisible();
});

test("weekly exceptions and special periods stay in the profile", async ({ page }) => {
  const errors = await mockServices(page);
  await signIn(page);
  await page.goto("/profile#planning-settings");
  const weekly = page.locator("#planning-settings");
  await weekly.locator("summary").click();
  await weekly.getByLabel("Lunedì", { exact: true }).selectOption("office");
  await weekly.getByRole("button", { name: "Salva questa settimana", exact: true }).click();
  await expect(weekly.getByRole("status")).toContainText("Routine della settimana aggiornata");
  await expect(page.locator("#periodi-speciali")).toBeVisible();
  await page.reload();
  await weekly.locator("summary").click();
  await expect(weekly.getByLabel("Lunedì", { exact: true })).toHaveValue("office");
  expect(errors).toEqual([]);
});


for (const viewport of [{ name: "desktop", width: 1280, height: 900 }, { name: "mobile", width: 390, height: 844 }]) {
  test(`AI tile previews and saves from Home on ${viewport.name}`, async ({ page }, testInfo) => {
    await page.setViewportSize(viewport);
    const errors = await mockServices(page);
    const writes: string[] = [];
    page.on("request", (r) => { if (r.method() === "POST") writes.push(new URL(r.url()).pathname); });
    await signIn(page);
    await expect(page.locator('a[href="/ai"]')).toHaveCount(0);
    const tile = page.getByRole("region", { name: "SanoSync AI", exact: true });
    await tile.getByLabel("Pasti, attività o peso", { exact: true }).fill("Pasta a pranzo, corsa di 5 km e peso 77 kg");
    await tile.getByRole("button", { name: "Analizza con SanoSync AI", exact: true }).click();
    await expect(tile.getByRole("heading", { name: "Controlla prima di registrare", exact: true })).toBeVisible();
    expect(writes.filter((p) => ["/meals/conversational/confirm", "/activities", "/weight"].includes(p))).toEqual([]);
    await page.screenshot({ path: testInfo.outputPath(`home-ai-${viewport.name}.png`), fullPage: true });
    await tile.getByRole("button", { name: "Conferma e registra", exact: true }).click();
    await expect(tile.getByRole("status")).toHaveText("3 registrazioni completate.");
    await expect(page.getByText("Pasta al pomodoro", { exact: true })).toBeVisible();
    await expect(page).toHaveURL(/\/$/);
    expect(errors).toEqual([]);
  });
}

test("AI retry keeps only unsaved actions", async ({ page }) => {
  await mockServices(page, { failActivityOnce: true });
  const mealWrites: string[] = [];
  page.on("request", (r) => { if (r.url().endsWith("/meals/conversational/confirm")) mealWrites.push(r.url()); });
  await signIn(page);
  const tile = page.getByRole("region", { name: "SanoSync AI", exact: true });
  await tile.getByLabel("Pasti, attività o peso", { exact: true }).fill("Pasta, corsa e peso");
  await tile.getByRole("button", { name: "Analizza con SanoSync AI", exact: true }).click();
  await tile.getByRole("button", { name: "Conferma e registra", exact: true }).click();
  await expect(tile.getByRole("status")).toContainText("Ho registrato 1 elemento");
  await tile.getByRole("button", { name: "Conferma e registra", exact: true }).click();
  await expect(tile.getByRole("status")).toHaveText("2 registrazioni completate.");
  expect(mealWrites).toHaveLength(1);
});

test("AI errors leave the message editable and old AI links open the home tile", async ({ page }) => {
  await mockServices(page, { previewError: true });
  await signIn(page);
  await page.goto("/ai");
  await expect(page).toHaveURL(/\/#home-ai$/);
  const tile = page.getByRole("region", { name: "SanoSync AI", exact: true });
  await tile.getByLabel("Pasti, attività o peso", { exact: true }).fill("Messaggio da conservare");
  await tile.getByRole("button", { name: "Analizza con SanoSync AI", exact: true }).click();
  await expect(tile.getByRole("status")).toBeVisible();
  await expect(tile.getByLabel("Pasti, attività o peso", { exact: true })).toHaveValue("Messaggio da conservare");
  await expect(tile.getByRole("button", { name: "Analizza con SanoSync AI", exact: true })).toBeEnabled();
});


for (const scenario of [
  { name: "morning without breakfast", hour: 8, logged: "Pranzo", expected: "Colazione" },
  { name: "morning after breakfast", hour: 9, logged: "Colazione", expected: "Snack" },
  { name: "lunchtime", hour: 12, logged: "Colazione", expected: "Pranzo" },
  { name: "afternoon", hour: 16, logged: "Pranzo", expected: "Snack" },
  { name: "evening", hour: 20, logged: "Colazione", expected: "Cena" },
  { name: "after dinner", hour: 21, logged: "Cena", expected: "Snack" },
]) {
  test(`AI infers the unspecified meal: ${scenario.name}`, async ({ page }) => {
    await page.clock.setFixedTime(new Date(2026, 10, 8, scenario.hour));
    await mockServices(page, { loggedMealType: scenario.logged });
    await signIn(page);
    const tile = page.getByRole("region", { name: "SanoSync AI", exact: true });
    await expect(tile.getByRole("combobox")).toHaveCount(0);
    await expect(tile.getByText("Pasto predefinito", { exact: true })).toHaveCount(0);
    await tile.getByLabel("Pasti, attività o peso", { exact: true }).fill("Ho mangiato yogurt e cereali");
    const request = page.waitForRequest((r) => r.url().endsWith("/meals/conversational/day-preview"));
    await tile.getByRole("button", { name: "Analizza con SanoSync AI", exact: true }).click();
    expect((await request).postDataJSON().default_meal_type).toBe(scenario.expected);
    await expect(tile.getByRole("heading", { name: "Controlla prima di registrare", exact: true })).toBeVisible();
  });
}

async function mockGuidedStrength(page: Page, failSave = false, uncalibrated = false) {
  const exercise = (id: string, name: string, position: number, pattern: string) => ({
    id, exercise_id: `${id}-library`, exercise_key: id, exercise_name: name, position, movement_pattern: pattern,
    strength_workout_id: "workout-1", target_sets: 1, target_reps_min: 6, target_reps_max: 10,
    target_rir: 2, rest_seconds: 90, prescribed_load_kg: null,
  });
  const exercises = [exercise("bench", "Bench Press", 2, "horizontal_push"), exercise("squat", "Back Squat", 1, "squat")];
  const plan = { id: "plan-1", goal: "hypertrophy", experience_level: "beginner", program_style: "full_body", sessions_per_week: 3, start_date: "2026-11-08", total_weeks: 8, status: "active" };
  const workouts = Array.from({ length: 24 }, (_, index) => ({ id: `workout-${index + 1}`, strength_plan_id: plan.id, scheduled_date: new Date(Date.UTC(2026, 10, 8 + Math.floor(index / 3) * 7 + index % 3 * 2)).toISOString().slice(0, 10), training_week: Math.floor(index / 3) + 1, workout_index: index + 1, title: "Full Body A", focus: "full_body", status: "planned", workout_kind: "planned", estimated_duration_minutes: 45, exercises }));
  const profiles: Array<Record<string, unknown>> = uncalibrated ? [] : ["squat", "bench"].map((id) => ({ user_id: user.id, exercise_ref: `library:${id}-library`, exercise_name: id, one_rep_max_kg: null, working_load_kg: id === "squat" ? 30 : 20, reference_reps: 8, reserve_reps: 2, source: "guided_test", updated_at: "2026-11-08T08:00:00Z" }));
  await page.route("**/rest/v1/strength_load_profiles**", async (route) => {
    expect(route.request().headers().authorization).toBe(`Bearer ${accessToken}`);
    if (route.request().method() === "POST") {
      const profile = route.request().postDataJSON();
      expect(profile.user_id).toBe(user.id);
      const index = profiles.findIndex((item) => item.exercise_ref === profile.exercise_ref);
      if (index >= 0) profiles[index] = profile; else profiles.push(profile);
      await route.fulfill({ status: 201, json: [] });
    } else await route.fulfill({ json: profiles });
  });
  await page.route("http://localhost:8000/exercises/*", async (route) => {
    const language = new URL(route.request().url()).searchParams.get("language");
    await route.fulfill({ json: { id: "squat-library", name: language === "it" ? "Squat con bilanciere" : "Barbell Back Squat", instructions: language === "it" ? "Mantieni il busto stabile e la schiena neutra." : "Keep your torso stable and your back neutral.", steps: language === "it" ? ["Piega anche e ginocchia."] : ["Bend your hips and knees."], media: [] } });
  });
  let sessionStarts = 0;
  let completions = 0;
  const saved = new Map<string, Record<string, unknown>>();
  await page.route("http://localhost:8000/strength/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    let json: unknown;
    if (path === "/strength/plans") json = { items: [plan], count: 1 };
    else if (path === "/strength/plans/plan-1") json = { plan, workouts, workout_count: 24 };
    else if (path.endsWith("/history")) json = { items: [], count: 0 };
    else if (path.endsWith("/session")) {
      sessionStarts++;
      json = { status: "draft", workout: workouts[0], workout_log: { id: "log-1", notes: null, duration_minutes: null }, exercises, sets: [...saved.values()] };
    } else if (/\/sets\/1$/.test(path)) {
      if (failSave) { await route.fulfill({ status: 503, json: { detail: "Salvataggio non disponibile" } }); return; }
      const id = path.split("/")[5];
      const item = { ...route.request().postDataJSON(), strength_workout_exercise_id: id, set_index: 1 };
      saved.set(id, item);
      json = { saved: true, workout_log_id: "log-1", set: item };
    } else if (path.endsWith("/complete")) { completions++; json = { completed: true }; }
    else if (path.endsWith("/outcome")) json = { status: "evaluated", outcome: { outcome: "on_target", message: "Allenamento salvato", exercises: [] } };
    else if (path.endsWith("/progression-preview")) json = { proposals: [] };
    else throw new Error(`Missing strength fixture: ${path}`);
    await route.fulfill({ json });
  });
  return { sessionStarts: () => sessionStarts, completions: () => completions, saved, profiles };
}

for (const viewport of [{ name: "desktop", width: 1440, height: 1100 }, { name: "mobile", width: 390, height: 844 }]) {
  test(`gym program stays compact and workout is guided on ${viewport.name}`, async ({ page }, testInfo) => {
    await page.setViewportSize(viewport);
    const errors = await mockServices(page);
    const strength = await mockGuidedStrength(page);
    await signIn(page);
    await page.goto("/activities/programs#palestra");
    await expect(page.getByText("3 allenamenti a settimana per 8 settimane", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Giorni del programma").getByRole("button")).toHaveCount(24);
    await expect(page.getByLabel("Scheda del giorno").getByRole("cell", { name: /1\. Back Squat/ })).toBeVisible();
    await expect(page.getByText("Full Body A", { exact: true })).toHaveCount(0);
    await expect(page.getByRole("group", { name: "Come è andata la serie 1?" })).toHaveCount(0);
    expect(strength.sessionStarts()).toBe(0);
    await page.screenshot({ path: testInfo.outputPath(`gym-compact-${viewport.name}.png`), fullPage: true });
    await page.getByRole("link", { name: "Inizia allenamento", exact: true }).click();
    await expect(page).toHaveURL(/\/activities\/workout\/plan-1\/workout-1$/);
    await expect(page.getByRole("heading", { name: "Back Squat", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Bench Press", exact: true })).toHaveCount(0);
    expect(strength.sessionStarts()).toBe(1);
    await page.getByRole("button", { name: "Salva e prossimo esercizio →" }).click();
    await expect(page.getByText(/Indica le ripetizioni/)).toBeVisible();
    await page.getByLabel("Ripetizioni serie 1").fill("8");
    await page.getByLabel("Peso in kg serie 1").fill("30");
    await page.getByRole("button", { name: "Giusto", exact: true }).click();
    await expect.poll(() => strength.saved.size).toBe(1);
    await page.screenshot({ path: testInfo.outputPath(`gym-guided-${viewport.name}.png`), fullPage: true });
    await page.getByRole("button", { name: "Salva e prossimo esercizio →" }).click();
    await expect(page.getByRole("heading", { name: "Bench Press", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Back Squat", exact: true })).toHaveCount(0);
    await page.getByLabel("Ripetizioni serie 1").fill("9");
    await page.getByLabel("Peso in kg serie 1").fill("20");
    await page.getByRole("button", { name: "Facile", exact: true }).click();
    await expect.poll(() => strength.saved.size).toBe(2);
    await page.getByRole("button", { name: "Riepilogo allenamento →" }).click();
    await expect(page.getByRole("heading", { name: "Hai finito gli esercizi" })).toBeVisible();
    await page.getByRole("button", { name: "Completa seduta", exact: true }).click();
    await expect(page.getByText("Seduta completata e salvata.", { exact: true })).toBeVisible();
    expect(strength.completions()).toBe(1);
    expect(errors).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
}

test("failed set saves keep the current exercise and cannot complete the workout", async ({ page }) => {
  await mockServices(page);
  const strength = await mockGuidedStrength(page, true);
  await signIn(page);
  await page.goto("/activities/workout/plan-1/workout-1");
  await page.getByLabel("Ripetizioni serie 1").fill("8");
  await page.getByRole("button", { name: "Giusto", exact: true }).click();
  await expect(page.getByText("Non riesco a salvare la serie. Controlla la connessione e riprova.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Salva e prossimo esercizio →" }).click();
  await expect(page.getByText(/Non tutte le serie sono state salvate/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Back Squat", exact: true })).toBeVisible();
  expect(strength.completions()).toBe(0);
});

test("workout resumes saved series and history remains a separate read-only page", async ({ page }) => {
  await mockServices(page);
  const strength = await mockGuidedStrength(page);
  await signIn(page);
  await page.goto("/activities/workout/history/plan-1");
  await expect(page.getByRole("heading", { name: "Sedute completate", exact: true })).toBeVisible();
  expect(strength.sessionStarts()).toBe(0);
  await page.goto("/activities/workout/plan-1/workout-1");
  await page.getByLabel("Ripetizioni serie 1").fill("8");
  await page.getByRole("button", { name: "Giusto", exact: true }).click();
  await expect.poll(() => strength.saved.size).toBe(1);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Bench Press", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "← Precedente", exact: true }).click();
  await expect(page.getByLabel("Ripetizioni serie 1")).toHaveValue("8");
  await expect(page.getByRole("button", { name: "Giusto", exact: true })).toHaveAttribute("aria-pressed", "true");
});

test("every scheduled day opens its sheet without starting a session, and known maximum persists", async ({ page }, testInfo) => {
  await mockServices(page);
  const strength = await mockGuidedStrength(page, false, true);
  await signIn(page);
  await page.goto("/activities/programs#palestra");
  const days = page.getByLabel("Giorni del programma").getByRole("button");
  await expect(days).toHaveCount(24);
  await days.nth(23).click();
  await expect(days.nth(23)).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByLabel("Scheda del giorno").getByRole("cell", { name: /1\. Back Squat/ })).toBeVisible();
  await expect(page.getByLabel("Scheda del giorno").getByRole("cell", { name: "1 × 8 Fascia 6–10", exact: true })).toHaveCount(2);
  expect(strength.sessionStarts()).toBe(0);
  await page.getByRole("button", { name: "Imposta massimale · Back Squat", exact: true }).click();
  await page.getByRole("button", { name: "Conosco già il mio massimale", exact: true }).click();
  await page.getByLabel("Massimale conosciuto (kg)").fill("100");
  await page.getByRole("button", { name: "Calcola e salva il peso consigliato", exact: true }).click();
  await expect(page.getByRole("cell", { name: "75 kg Dal tuo riferimento salvato", exact: true })).toBeVisible();
  expect(strength.profiles[0].one_rep_max_kg).toBe(100);
  expect(strength.saved.size).toBe(0);
  expect(strength.sessionStarts()).toBe(0);
  await page.screenshot({ path: testInfo.outputPath("all-days-with-loads.png"), fullPage: true });
  await page.getByRole("link", { name: /Inizia il prossimo allenamento/ }).click();
  await expect(page).toHaveURL(/\/workout\/plan-1\/workout-1$/);
  await expect(page.getByLabel("Peso in kg serie 1")).toHaveValue("75");
  await expect(page.getByLabel("Ripetizioni serie 1")).toHaveValue("8");
  await page.reload();
  await expect(page.getByLabel("Peso in kg serie 1")).toHaveValue("75");
});

test("first exercise guides a submaximal test, saves its reference and pre-fills the prescription", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockServices(page);
  const strength = await mockGuidedStrength(page, false, true);
  await signIn(page);
  await page.goto("/activities/workout/plan-1/workout-1");
  await expect(page.getByLabel("Troviamo il tuo peso iniziale")).toBeVisible();
  await expect(page.getByLabel("Peso in kg serie 1")).toHaveCount(0);
  await page.getByRole("button", { name: "Non lo conosco: guidami", exact: true }).click();
  await page.getByLabel("Peso provato (kg)").fill("20");
  await expect(page.getByLabel("Ripetizioni della prova")).toHaveValue("8");
  await page.getByRole("button", { name: "0–1", exact: true }).click();
  await expect(page.getByText(/Il carico è troppo impegnativo/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Usa questo peso nella scheda", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Dolore o tecnica instabile", exact: true }).click();
  await expect(page.getByText(/Interrompi la prova/)).toBeVisible();
  await page.getByLabel("Ripetizioni della prova").fill("6");
  await page.getByRole("button", { name: "2–3", exact: true }).click();
  await page.screenshot({ path: testInfo.outputPath("load-calibration-mobile.png"), fullPage: true });
  await page.getByRole("button", { name: "Usa questo peso nella scheda", exact: true }).click();
  await expect(page.getByLabel("Ripetizioni serie 1")).toHaveValue("8");
  await expect(page.getByLabel("Peso in kg serie 1")).toHaveValue("18.5");
  expect(strength.profiles[0].source).toBe("guided_test");
  expect(strength.profiles[0].one_rep_max_kg).toBeCloseTo(25.3, 1);
  expect(strength.saved.size).toBe(0); // Calibration is not falsely recorded as a completed work set.
  await page.getByRole("button", { name: "Giusto", exact: true }).click();
  await expect.poll(() => strength.saved.size).toBe(1);
  expect(strength.saved.get("squat")?.rir).toBe(2);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Bench Press", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "← Precedente", exact: true }).click();
  await expect(page.getByLabel("Peso in kg serie 1")).toHaveValue("18.5");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("exercise demo uses the selected language and Italian instructions", async ({ page }) => {
  await mockServices(page);
  await mockGuidedStrength(page);
  await signIn(page);
  await page.goto("/activities/workout/plan-1/workout-1");
  await page.getByRole("button", { name: "Demo", exact: true }).click();
  await expect(page.getByText("Mantieni il busto stabile e la schiena neutra.", { exact: true })).toBeVisible();
  await expect(page.getByText("Piega anche e ginocchia.", { exact: true })).toBeVisible();
  await page.evaluate(() => localStorage.setItem("sanosync-language", "en"));
  await page.reload();
  await page.getByRole("button", { name: "Demo", exact: true }).click();
  await expect(page.getByText("Keep your torso stable and your back neutral.", { exact: true })).toBeVisible();
});

async function startTrainingOnboarding(page: Page, sport: "strength" | "running", failSetupOnce = false) {
  await page.clock.install({ time: new Date("2026-11-08T10:00:00Z") });
  await mockServices(page);
  let completed = false;
  let created = 0;
  let failure = failSetupOnce;
  let program: Record<string, unknown> | null = null;
  let createInput: Record<string, unknown> | null = null;
  const workouts: Array<Record<string, unknown>> = [];
  const setupWrites: Array<Record<string, unknown>> = [];
  await page.route("http://localhost:8000/onboarding/**", async (route) => {
    if (route.request().method() === "PUT") {
      if (failure) { failure = false; await route.fulfill({ status: 503, json: { detail: "Setup unavailable" } }); return; }
      setupWrites.push(route.request().postDataJSON()); completed = true;
    }
    await route.fulfill({ json: { completed, next_step: completed ? null : "training_setup", preferences: { primary_goal: "hypertrophy", food_enabled: false, training_enabled: true }, preferred_days: [], priority_muscles: [] } });
  });
  await page.route("http://localhost:8000/strength/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    let json: unknown;
    if (path === "/strength/plans" && route.request().method() === "POST") {
      created++; createInput = route.request().postDataJSON();
      program = { ...createInput, id: "onboard-plan", status: "active", program_style: "full_body" };
      const count = Number(createInput!.sessions_per_week);
      for (let week = 0; week < Number(createInput!.total_weeks); week++) for (let index = 0; index < count; index++) {
        const date = new Date(`${createInput!.start_date}T12:00:00`); date.setDate(date.getDate() + week * 7 + index * 3);
        workouts.push({ id: `onboard-${week}-${index}`, scheduled_date: date.toISOString().slice(0, 10), training_week: week + 1, workout_index: index + 1, exercises: [], status: "planned", title: "Full Body A", focus: "full_body", estimated_duration_minutes: 45 });
      }
      json = { plan: program, workouts, workout_count: workouts.length };
    } else if (path === "/strength/plans") json = { items: program && sport === "strength" ? [program] : [], count: program ? 1 : 0 };
    else if (path.endsWith("/history")) json = { items: [], count: 0 };
    else json = { plan: program, workouts, workout_count: workouts.length };
    await route.fulfill({ json });
  });
  await page.route("**/rest/v1/strength_workouts**", async (route) => {
    const id = new URL(route.request().url()).searchParams.get("id")!.slice(3);
    const row = workouts.find((workout) => workout.id === id)!;
    Object.assign(row, route.request().postDataJSON());
    await route.fulfill({ json: { id } });
  });
  await page.route(/^http:\/\/localhost:8000\/activities\/training-plans(?:\/.*)?$/, async (route) => {
    if (route.request().method() === "POST") {
      created++; createInput = route.request().postDataJSON();
      program = { ...createInput, id: "onboard-run", sport: "running", status: "active", total_weeks: 8 };
      await route.fulfill({ json: { created: true, plan: program, session_count: 24, sessions: [] } });
    } else await route.fulfill({ json: { items: program && sport === "running" ? [program] : [], count: program ? 1 : 0 } });
  });
  await page.goto("/");
  await page.getByLabel("Email").fill(user.email);
  await page.getByLabel("Password").fill("test-password");
  await page.getByRole("button", { name: "Accedi", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Creiamo il tuo programma.", exact: true })).toBeVisible();
  await page.getByLabel("Come vuoi allenarti?").selectOption(sport);
  await page.getByLabel("Quando vuoi iniziare?").fill("2026-11-16");
  return { created: () => created, input: () => createInput!, workouts, setupWrites };
}

test("gym onboarding creates the dated fixed-day program and retry does not duplicate it", async ({ page }) => {
  const result = await startTrainingOnboarding(page, "strength", true);
  await page.getByLabel("Sedute a settimana").selectOption("2");
  await page.getByLabel("I tuoi giorni").selectOption("fixed");
  await page.getByRole("button", { name: "Ven", exact: true }).click();
  await page.getByRole("button", { name: "Crea il mio programma", exact: true }).click();
  await expect(page.getByText(/503/)).toBeVisible();
  expect(result.created()).toBe(1);
  expect(result.setupWrites).toHaveLength(0);
  await page.getByRole("button", { name: "Crea il mio programma", exact: true }).click();
  await expect(page.getByText("Il tuo programma è stato creato. Puoi già consultare tutte le sedute.", { exact: true })).toBeVisible();
  expect(result.created()).toBe(1);
  expect(result.input()).toMatchObject({ start_date: "2026-11-16", sessions_per_week: 2, total_weeks: 8, goal: "hypertrophy" });
  expect(result.workouts[0].scheduled_date).toBe("2026-11-16");
  expect(result.workouts[1].scheduled_date).toBe("2026-11-18");
  expect(result.workouts[2].scheduled_date).toBe("2026-11-23");
  await page.getByRole("button", { name: "Apri il mio programma", exact: true }).click();
  await expect(page).toHaveURL(/\/activities\/programs#palestra$/);
  await expect(page.getByRole("heading", { name: "Il tuo programma palestra", exact: true })).toBeVisible();
  await expect(page.getByLabel("Giorni del programma").getByRole("button")).toHaveCount(16);
});

test("running onboarding creates a program from the chosen start, frequency and current ability", async ({ page }) => {
  const result = await startTrainingOnboarding(page, "running");
  await page.getByLabel("Sedute a settimana").selectOption("4");
  await page.getByLabel("Quanto corri oggi (km)?").fill("5");
  await page.getByLabel("Obiettivo distanza (km)").fill("10");
  await page.getByRole("button", { name: "Crea il mio programma", exact: true }).click();
  await expect(page.getByText("Il tuo programma è stato creato. Puoi già consultare tutte le sedute.", { exact: true })).toBeVisible();
  expect(result.input()).toMatchObject({ start_date: "2026-11-16", target_date: "2027-01-11", sessions_per_week: 4, current_distance_meters: 5000, target_distance_meters: 10000, current_pace_seconds_per_km: 360 });
  expect(result.created()).toBe(1);
  expect(result.setupWrites).toHaveLength(1);
});

for (const width of [360, 390, 430]) test(`program calendar and exercise sheet fit mobile width ${width}`, async ({ page }, testInfo) => {
  await page.setViewportSize({ width, height: 844 });
  await mockServices(page);
  await mockGuidedStrength(page);
  await signIn(page);
  await page.goto("/activities/programs#palestra");
  await expect(page.getByLabel("Scheda del giorno")).toBeVisible();
  await page.addStyleTag({ content: "html { font-size: 20px; }" });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const days = page.getByLabel("Giorni del programma").getByRole("button");
  await expect(days).toHaveCount(24);
  const bounds = await days.evaluateAll((buttons) => buttons.every((button) => button.getBoundingClientRect().right <= window.innerWidth && button.getBoundingClientRect().left >= 0));
  expect(bounds).toBe(true);
  await days.nth(23).click();
  await expect(page.getByLabel("Scheda del giorno").getByRole("cell", { name: /1\. Back Squat/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath(`program-mobile-${width}.png`), fullPage: true });
});

for (const width of [390, 1440]) test(`gym preview requires a chosen start and shows each exercise before confirmation at ${width}px`, async ({ page }, testInfo) => {
  await page.clock.install({ time: new Date("2026-11-08T10:00:00Z") });
  await page.setViewportSize({ width, height: 900 });
  await mockServices(page);
  const previews: Array<Record<string, unknown>> = [];
  const creates: Array<Record<string, unknown>> = [];
  await page.route("http://localhost:8000/strength/plans/preview", async (route) => {
    const input = route.request().postDataJSON(); previews.push(input);
    const workouts = Array.from({ length: input.total_weeks * input.sessions_per_week }, (_, index) => ({
      scheduled_date: new Date(Date.UTC(2026, 10, 16 + index * 2)).toISOString().slice(0, 10), title: "Full Body A", focus: "full_body", training_week: Math.floor(index / input.sessions_per_week) + 1, workout_index: index % input.sessions_per_week + 1, estimated_duration_minutes: 45,
      exercises: [{ position: 1, exercise_key: index === 0 ? "back_squat" : "lat_pulldown", exercise_name: index === 0 ? "Back Squat" : "Lat Pulldown", movement_pattern: index === 0 ? "squat" : "vertical_pull", target_sets: 3, target_reps_min: 6, target_reps_max: 10, rest_seconds: 120, prescribed_load_kg: null, target_rir: 2 }],
    }));
    await route.fulfill({ json: { preview: true, plan: { ...input, workout_count: workouts.length, workouts } } });
  });
  await page.route("http://localhost:8000/strength/plans", async (route) => {
    if (route.request().method() === "POST") { creates.push(route.request().postDataJSON()); await route.fulfill({ status: 201, json: { plan: { id: "preview-plan" } } }); }
    else await route.fulfill({ json: { items: [], count: 0 } });
  });
  await signIn(page);
  await page.goto("/activities/programs#palestra");
  await expect(page.getByLabel("Quando vuoi iniziare?", { exact: true })).toHaveValue("");
  await page.getByRole("button", { name: "Mostra l’anteprima del programma", exact: true }).click();
  await expect(page.getByText("Scegli il giorno in cui vuoi iniziare, da oggi in poi.", { exact: true })).toBeVisible();
  expect(previews).toHaveLength(0);
  await page.getByLabel("Quando vuoi iniziare?", { exact: true }).fill("2026-11-16");
  await page.getByRole("button", { name: "Mostra l’anteprima del programma", exact: true }).click();
  const preview = page.getByLabel("Anteprima delle schede");
  await expect(preview.getByRole("heading", { name: "Il programma che stai per creare", exact: true })).toBeVisible();
  await expect(preview.getByText("Back Squat", { exact: true })).toBeVisible();
  await expect(preview.getByText("3 serie × 6–10 ripetizioni", { exact: true })).toBeVisible();
  await expect(preview.getByText(/Recupero 120 secondi/)).toBeVisible();
  expect(creates).toHaveLength(0);
  await page.getByLabel("Seduta da consultare", { exact: true }).selectOption("1");
  await expect(preview.getByText("Lat Pulldown", { exact: true })).toBeVisible();
  await expect(preview.getByText("Back Squat", { exact: true })).toHaveCount(0);
  await page.getByRole("combobox", { name: "Sedute / settimana", exact: true }).selectOption("2");
  await expect(page.getByRole("button", { name: "Conferma programma", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Mostra l’anteprima del programma", exact: true }).click();
  await expect(preview.getByText("Back Squat", { exact: true })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath(`readable-preview-${width}.png`), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole("button", { name: "Conferma programma", exact: true }).click();
  await expect.poll(() => creates.length).toBe(1);
  expect(creates[0]).toMatchObject({ start_date: "2026-11-16", sessions_per_week: 2 });
});

test("running builder uses the selected start date rather than today", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-11-08T10:00:00Z") });
  await mockServices(page);
  let input: Record<string, unknown> | null = null;
  await page.route("http://localhost:8000/activities/training-plans/running/preview", async (route) => {
    input = route.request().postDataJSON();
    await route.fulfill({ json: { preview: true, total_weeks: 8, session_count: 1, sessions: [{ id: "run-preview", scheduled_date: input!.start_date, title: "Corsa facile", activity_type: "Corsa", status: "planned", intensity: "easy" }] } });
  });
  await signIn(page);
  await page.goto("/activities/programs");
  await page.getByRole("button", { name: "Genera anteprima", exact: true }).click();
  await expect(page.getByText(/Scegli il giorno di inizio/)).toBeVisible();
  expect(input).toBeNull();
  await page.getByLabel("Quando vuoi iniziare?", { exact: true }).fill("2026-11-16");
  await page.getByLabel("Data obiettivo", { exact: true }).fill("2027-01-11");
  await page.getByRole("button", { name: "Genera anteprima", exact: true }).click();
  await expect.poll(() => input).not.toBeNull();
  expect(input).toMatchObject({ start_date: "2026-11-16", target_date: "2027-01-11" });
});

test("an incomplete gym preview cannot be confirmed blindly", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-11-08T10:00:00Z") });
  await mockServices(page);
  await page.route("http://localhost:8000/strength/plans/preview", async (route) => {
    await route.fulfill({ json: { preview: true, plan: { ...route.request().postDataJSON(), workouts: [{ scheduled_date: "2026-11-16", title: "Full Body A" }], workout_count: 1 } } });
  });
  await signIn(page);
  await page.goto("/activities/programs#palestra");
  await page.getByLabel("Quando vuoi iniziare?", { exact: true }).fill("2026-11-16");
  await page.getByRole("button", { name: "Mostra l’anteprima del programma", exact: true }).click();
  await expect(page.getByText("L’anteprima non contiene le schede degli esercizi. Riprova prima di confermare.", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Conferma programma", exact: true })).toHaveCount(0);
});

test("one gym program focuses Activities and hides other-sport creation and the combined coach", async ({ page }) => {
  await mockServices(page); await mockGuidedStrength(page); await signIn(page);
  await page.goto("/activities");
  await expect(page.getByRole("heading", { level: 1, name: "Palestra", exact: true })).toBeVisible();
  await expect(page.getByLabel("Giorni del programma")).toBeVisible();
  await expect(page.getByRole("tab", { name: "Corsa", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Bilanciato", exact: true })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Attività registrate", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Crea un programma corsa", exact: true })).not.toBeVisible();
  await page.getByText("Altri programmi", { exact: true }).click();
  await page.getByRole("button", { name: "Crea un programma corsa", exact: true }).click();
  await expect(page.getByLabel("Distanza attuale")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "Palestra", exact: true })).toBeVisible();
});

test("set maximum opens a focused dialog immediately, closes with Escape, and saves without logging a set", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockServices(page); const strength = await mockGuidedStrength(page); await signIn(page);
  await page.goto("/activities/programs");
  const trigger = page.getByRole("button", { name: "Imposta massimale · Back Squat", exact: true });
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "Imposta il massimale", exact: true });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("Massimale conosciuto (kg)")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await trigger.click();
  await dialog.getByLabel("Massimale conosciuto (kg)").fill("100");
  await expect(dialog.getByRole("button", { name: "Calcola e salva il peso consigliato", exact: true })).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: testInfo.outputPath("maximum-dialog-mobile.png"), fullPage: false });
  await dialog.getByRole("button", { name: "Calcola e salva il peso consigliato", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  expect(strength.profiles.find((profile) => profile.exercise_ref === "library:squat-library")?.one_rep_max_kg).toBe(100);
  expect(strength.saved.size).toBe(0);
});

async function mockRunningActive(page: Page) {
  await page.route("http://localhost:8000/activities/training-plans", (route) => route.fulfill({ json: { items: [{ id: "active-run", sport: "running", status: "active", start_date: "2026-11-08", target_date: "2027-01-03", current_distance_meters: 5000, target_distance_meters: 10000, current_pace_seconds_per_km: 360, target_pace_seconds_per_km: 360, sessions_per_week: 3, total_weeks: 8, long_run_weekday: 6 }], count: 1 } }));
  await page.route("http://localhost:8000/activities/training-plans/active-run/sessions", (route) => route.fulfill({ json: { items: [], count: 0 } }));
}

test("running-only workspace hides gym and folds the new-plan form", async ({ page }) => {
  await mockServices(page); await mockRunningActive(page); await signIn(page);
  await page.goto("/activities/programs#palestra");
  await expect(page.getByRole("heading", { level: 1, name: "Corsa", exact: true })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Palestra", exact: true })).toHaveCount(0);
  await expect(page.getByLabel("Distanza attuale")).not.toBeVisible();
  await expect(page.getByText("Modifica o sostituisci il programma", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Bilanciato", exact: true })).toHaveCount(0);
});

test("sport tabs and combined priorities appear only with both active programs", async ({ page }) => {
  await mockServices(page); await mockGuidedStrength(page); await mockRunningActive(page); await signIn(page);
  await page.goto("/activities/programs#palestra");
  await expect(page.getByRole("tab", { name: "Corsa", exact: true })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Palestra", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Bilanciato", exact: true })).toBeVisible();
  await page.getByRole("tab", { name: "Corsa", exact: true }).click();
  await expect(page.getByLabel("Distanza attuale")).not.toBeVisible();
});

test("Insights separates sparse meal logs, single weigh-in and recorded activities", async ({ page }) => {
  const errors = await mockServices(page);
  await signIn(page);
  const localDate = await page.evaluate(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  });
  const previous = (days: number) => {
    const d = new Date(localDate + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() - days);
    return d.toISOString().slice(0, 10);
  };
  await page.route("**/progress/nutrition?**", route => {
    const url = new URL(route.request().url());
    const item = (date: string, meals: number, calories: number, activities: number, activityCalories: number) => ({
      date, meal_count: meals, consumed_kcal: calories, protein_g: 13,
      budget_kcal: 2000, difference_kcal: calories - 2000, activity_count: activities, activity_kcal: activityCalories,
    });
    return route.fulfill({ json: {
      start_date: url.searchParams.get("start_date"), end_date: url.searchParams.get("end_date"), count: 3,
      summary: { logged_days: 1, average_consumed_kcal: 443, days_within_budget: 1, days_with_budget: 1 },
      items: [item(previous(2), 0, 0, 1, 0), item(previous(1), 0, 0, 2, 1058), item(localDate, 2, 443, 0, 0)],
    } });
  });
  await page.route("**/weight?**", route => route.fulfill({ json: {
    count: 1, items: [{ id: 1, date: localDate, weight: 83 }],
  } }));
  await page.goto("/insights");
  await page.getByRole("button", { name: "7 giorni", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Ripartiamo da qui" })).toBeVisible();
  await expect(page.getByText("Hai registrato pasti in 1 giorno su 7.", { exact: false })).toBeVisible();
  await expect(page.getByText("83,0 kg", { exact: true })).toBeVisible();
  await expect(page.getByText("0,0 kg", { exact: true })).toHaveCount(0);
  await expect(page.getByText("443 kcal", { exact: true })).toHaveCount(0);
  await expect(page.getByText("100%", { exact: true })).toHaveCount(0);
  await expect(page.getByText("2 giorni con attività", { exact: true })).toBeVisible();
  await expect(page.getByText("sessioni registrate nel periodo", { exact: true })).toBeVisible();
  await expect(page.getByText(/^1[.\u00a0\u202f]?058 kcal$/).first()).toBeVisible();
  expect(errors).toEqual([]);
});

test("Home budget disclosure reconciles the server budget without a new request", async ({ page }) => {
  const errors = await mockServices(page);
  await signIn(page);
  const toggle = page.getByText("Come si calcola il budget", { exact: true });
  const result = page.getByText("Calorie rimaste", { exact: true });
  await expect(toggle).toBeVisible();
  await expect(result).toBeHidden();
  const budgetRequests: string[] = [];
  page.on("request", (request) => {
    if (/\/home-summary\/|\/budget(?:\?|$)/.test(request.url())) budgetRequests.push(request.url());
  });
  await toggle.click();
  const ledger = page.locator("dl").filter({ hasText: "Metabolismo basale" });
  await expect(ledger.getByText("Metabolismo basale (stima)", { exact: true })).toBeVisible();
  await expect(ledger.getByText("Attività media degli ultimi 7 giorni (stima)", { exact: true })).toBeVisible();
  await expect(ledger.getByText("+450 kcal", { exact: true })).toBeVisible();
  await expect(ledger.getByText("+150 kcal", { exact: true })).toBeVisible();
  await expect(ledger.getByText("Mantenimento stimato", { exact: true })).toBeVisible();
  await expect(ledger.getByText(/^-200 kcal$/)).toBeVisible();
  await expect(ledger.getByText(/^-300 kcal$/)).toBeVisible();
  await expect(ledger.getByText(/^1[.\u00a0\u202f]?700 kcal$/)).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(result).toBeVisible();
  await toggle.click();
  await expect(result).toBeHidden();
  expect(budgetRequests).toEqual([]);
  expect(errors).toEqual([]);
});

test("daily movement selection updates the budget and persists across reload", async ({ page }) => {
  const errors = await mockServices(page);
  await signIn(page);
  const group = page.getByRole("group", { name: "Movimento previsto oggi" });
  await expect(group.getByRole("button", { name: "Auto", exact: true })).toHaveAttribute("aria-pressed", "true");
  await group.getByRole("button", { name: "Moderata", exact: true }).click();
  await expect(group.getByRole("button", { name: "Moderata", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByText("Come si calcola il budget", { exact: true }).click();
  await expect(page.getByText("Movimento quotidiano previsto (stima)", { exact: true })).toBeVisible();
  await expect(page.getByText("+150 kcal", { exact: true })).toBeVisible();
  await page.reload();
  await expect(group.getByRole("button", { name: "Moderata", exact: true })).toHaveAttribute("aria-pressed", "true");
  await group.getByRole("button", { name: "Tranquilla", exact: true }).click();
  await expect(group.getByRole("button", { name: "Tranquilla", exact: true })).toHaveAttribute("aria-pressed", "true");
  await group.getByRole("button", { name: "Auto", exact: true }).click();
  await expect(group.getByRole("button", { name: "Auto", exact: true })).toHaveAttribute("aria-pressed", "true");
  expect(errors).toEqual([]);
});

test("Progress shows whole history and opens exact dates from bars and weigh-ins", async ({ page }) => {
  const errors = await mockServices(page);
  await signIn(page);
  const requests: string[] = [];
  await page.route("**/progress/history-start", route => route.fulfill({ json: { start_date: "2025-01-01" } }));
  await page.route("**/progress/nutrition?**", route => {
    const url = new URL(route.request().url());
    const start = url.searchParams.get("start_date")!;
    const end = url.searchParams.get("end_date")!;
    requests.push(start);
    const allItems = ["2025-01-01", "2026-08-10", "2026-10-23"].map((date,index) => ({
      date, meal_count: 2, consumed_kcal: 850 + index*100, budget_kcal: 2000, difference_kcal: -100,
      protein_g: 40, carbs_g: 80, fat_g: 25, activity_kcal: 0, activity_count: 0,
      breakfast_kcal: 250, lunch_kcal: 600, dinner_kcal: 0, other_kcal: 0,
    }));
    return route.fulfill({ json: { start_date: start, end_date: end, count: allItems.length, items: allItems.filter(item => item.date >= start && item.date <= end), summary: { logged_days: 0, days_within_budget: 0, days_with_budget: 0, average_consumed_kcal: 0 } } });
  });
  await page.route("**/weight", route => route.fulfill({ json: { count: 3, items: [
    {id: 1, date:"2026-04-25",weight:81},
    {id: 2, date:"2026-05-01",weight:80},
    {id: 3, date:"2026-11-02",weight:79},
  ] } }));
  await page.goto("/progress");
  await expect(page.getByRole("combobox", { name: "Periodo peso" })).toHaveValue("all");
  const hero = page.getByRole("group", { name: "Andamento del peso", exact: true }).first();
  const oldWeight = hero.getByRole("button", { name: /25 apr 2026/ });
  await expect(oldWeight).toBeVisible();
  await oldWeight.focus();
  await oldWeight.press("Enter");
  await expect(oldWeight).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("combobox", { name: "Periodo nutrizione e attività" })).toHaveValue("all");
  const chart = page.getByRole("group", { name: "Calorie & budget", exact: true });
  const bar = chart.getByRole("button", { name: /10 ago 2026/ });
  await expect(bar).toBeVisible();
  await bar.click();
  await expect(page.getByRole("combobox", { name: "Seleziona una data" })).toHaveValue("2026-08-10");
  await expect(bar).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("combobox", { name: "Seleziona una data" }).selectOption("2025-01-01");
  await expect(chart.getByRole("button", { name: /1 gen 2025/ })).toHaveAttribute("aria-pressed", "true");
  expect(requests).toContain("2025-01-01");
  expect(requests).toContain("2026-01-02");
  await page.setViewportSize({ width:390, height:844 });
  await expect(page.getByRole("combobox", { name: "Seleziona una data" })).toBeVisible();
  await page.getByRole("combobox", { name: "Periodo nutrizione e attività" }).selectOption("180");
  await expect(page.getByRole("combobox", { name: "Periodo nutrizione e attività" })).toHaveValue("180");
  expect(errors).toEqual([]);
});
