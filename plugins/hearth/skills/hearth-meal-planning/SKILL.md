---
name: hearth-meal-planning
description: Build an ingredient-efficient weekly meal plan in Hearth via MCP — prioritizing oldest fridge items, unscheduled meal kits, real recipe ingredient accounting, bulk/perishable overlap, weekly batch preps, and multi-day leftovers.
---

# Hearth Meal Planning

Use this skill when building, updating, or auditing a household meal plan using the Hearth MCP server.

## 1. Gather Real Kitchen Context First

Before proposing any meals, call these Hearth MCP tools so every decision is grounded in actual data (never guess recipe ingredients from titles):

1. `get_household_state` — returns household memory (dietary preferences, pantry staples, appliances, schedule rules), active fridge/pantry/freezer items (sorted oldest-first with `freshnessTone`), the weekly meal plan & batch preps, recent dinners for leftovers, active/unscheduled meal kits, and open groceries in a single call.
2. `audit_meal_plan` — deterministic breakdown of urgent fridge items, on-hand fridge/pantry recipe matches, shared overlaps, stranded single-use perishables with Recipe Box pairings, and top Recipe Box overlap clusters.
3. `get_recipes` (pass `limit: 100`, or filter by `ingredients`, `wantToCookOnly`, `favoritesOnly`, `maxMinutes`) — read real recipe ingredients, `buyIngredients`, tags, `wantToCook`, and `lastMadeAt`. Pass `recipeId` for any candidate where you want full notes or instructions.

## 2. Prioritization Rules

Follow this order when filling out the week:

1. **Protect already-confirmed plans.** Never overwrite `planned` or `cooked` meals, date nights, or scheduled meal kits unless the user explicitly asks to replace them (`force: true`). Default new suggestions to `status: "draft"` unless asked to lock them in as `"planned"`.
2. **Fridge-first & oldest-first.** Prioritize active fridge items marked `urgent` (`Check freshness`, 4d+ cooked / 14d+ sauces) and `soon` (`Eat soon`, 3d+ cooked / 7d+ sauces) before new cooking. Build meals that consume fridge sauces/components (e.g., pesto, rotisserie chicken) and tracked pantry/freezer items (e.g., tortilla chips, croutons, canned beans).
3. **Place unscheduled meal kits next.** Schedule active meal kits (e.g., Hello Fresh) onto the best-fitting open nights via `manage_meal_plan` (`action: "plan_meal"`, `mealKitId`, `status: "draft"`):
   - Never schedule before `deliveryDate`.
   - Match cook time to weeknight schedule limits.
   - Put seafood and delicate greens earlier in the week.
   - Meal kits are pre-portioned and skipped in groceries—do not assume leftover ingredients from them.
4. **Account for actual recipe ingredients & maximize bulk/perishable overlap.**
   - Pair dinners and weekly preps so ingredients bought in larger bunches, heads, cartons, or packs get used across **2+ meals** instead of spoiling:
     - **Fresh herbs:** dill, cilantro, parsley, basil, sage, rosemary, thyme, mint, chives.
     - **Bunched / head produce:** celery, carrots, scallions/green onions, kale, spinach, arugula, cabbage, lemons, limes, ginger, chiles, mushrooms.
     - **Refrigerated dairy:** buttermilk, heavy cream, sour cream, crème fraîche, yogurt, ricotta, feta, goat cheese.
     - **Multi-unit bakery & opened cans/cartons:** tortillas, buns, sourdough/bread, broth/stock, tomato paste, coconut milk, chipotles, miso, tahini.
   - Use `audit_meal_plan` with `candidateRecipeIds` or `matchIngredients` to find exact Recipe Box pairings.
5. **Balance variety & household rhythm.**
   - Vary proteins and cuisines across the week.
   - Favor `wantToCook` and `isFavorite` recipes when they fit; avoid repeating dishes with a very recent `lastMadeAt` unless asked.
   - Typical household cadence: **1–2 batch breakfast preps** and **1–2 batch lunch preps** (`manage_meal_plan` with `action: "plan_prep"`), nightly dinners, **multi-day dinner leftovers as lunches** (`manage_meal_plan` with `action: "plan_meal"`, `slot: "lunch"`, and `leftoverFromPlanId`, bumping the source dinner `scale` to `1.5` or `2` when stretching 2+ days), and **kid-specific preps / daycare lunches** tagged with `forWhom` (e.g., `"Kids"`) and `addToSlot: true` so slots hold multiple items without collisions.

## 3. Draft, Audit, and Refine

1. Write drafts using `manage_meal_plan` (`action: "plan_meal"` and `action: "plan_prep"`, keeping `prepNote` concise without `"Drafted by..."` prefixes).
2. **Audit before finishing:** Call `audit_meal_plan` on the drafted week (`includeDrafts: true`).
   - Check `fridgeUrgentItems` to verify urgent/eat-soon items are addressed.
   - Check `singleUsePerishables` — if a drafted meal buys a single-use herb bunch, carton, or head with a clean `suggestedPairingRecipes` match, consider swapping a draft or adding a matching weekly prep.
3. Only build/update groceries if asked (`manage_lists` with `action: "build_groceries_from_week"`), and save any new lasting rules/preferences with `save_household_memory`.

## 4. Present the Plan

Keep the summary concise and practical. Explicitly call out:
- Which older fridge / pantry items the plan uses up.
- Which bulk/perishable ingredients overlap across multiple meals.
- Any open decisions or swaps the user might want before confirming drafts.
