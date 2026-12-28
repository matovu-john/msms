/* ==========================================================================
   MSMS — Smart Cash Allocator Module (js/allocator.js)
   Pure logic: calculates percentages, unit gains, and scores the best target.
   ========================================================================== */

/**
 * Evaluates a cash deposit against all active stuff items and returns
 * a ranked allocation plan ({ recommended, alternatives }).
 */
export function getDepositPlan(items, rawDepositAmount) {
  const deposit = Number(rawDepositAmount);
  if (!deposit || deposit <= 0) {
    return { recommended: null, alternatives: [] };
  }

  // 1. Keep only unbought items that still need money
  const activeItems = items.filter((item) => {
    if (item.is_bought) return false;
    const totalCost = Number(item.unit_price) * Number(item.quantity);
    return Number(item.saved_amount) < totalCost;
  });

  if (activeItems.length === 0) {
    return { recommended: null, alternatives: [] };
  }

  // 2. Simulate applying the deposit to each item
  const simulations = activeItems.map((item) => simulateItemAllocation(item, deposit));

  // 3. Sort simulations from highest score (best suggestion) to lowest
  simulations.sort((a, b) => b.score - a.score);

  return {
    recommended: simulations[0],
    alternatives: simulations.slice(1)
  };
}

/**
 * Computes exact before/after percentages, unit gains, and a priority score
 * for putting `deposit` onto a single `item`.
 */
function simulateItemAllocation(item, deposit) {
  const unitPrice = Number(item.unit_price);
  const quantity = Number(item.quantity);
  const currentSaved = Number(item.saved_amount);
  const totalCost = unitPrice * quantity;
  const remainingNeeded = Math.max(0, totalCost - currentSaved);

  // Cap the applied amount so you never accidentally overfund an item past 100%
  const depositApplied = Math.min(deposit, remainingNeeded);
  const newSaved = currentSaved + depositApplied;

  const oldPercent = formatPercent((currentSaved / totalCost) * 100);
  const newPercent = formatPercent((newSaved / totalCost) * 100);
  const percentGain = newPercent - oldPercent;

  // Calculate how many whole units (e.g., spoons) are covered before vs. after
  const oldUnitsCovered = Math.floor(currentSaved / unitPrice);
  const newUnitsCovered = Math.min(quantity, Math.floor(newSaved / unitPrice));
  const unitsGained = newUnitsCovered - oldUnitsCovered;

  const completesItem = newSaved >= totalCost;

  // 4. Score the item & generate a clear human-readable reason
  let score = 0;
  let reason = '';

  if (completesItem) {
    // Highest priority: Instant 100% completion!
    score = 1000 + percentGain;
    reason = 'Finishes this goal 100%!';
  } else if (quantity > 1 && unitsGained >= 1) {
    // Second priority: Covers at least 1 full unit (e.g., 4 spoons @ 500 UGX)
    score = 500 + unitsGained * 10 + percentGain;
    const unitWord = unitsGained === 1 ? 'unit' : 'units';
    reason = `Covers +${unitsGained} full ${unitWord} (${newUnitsCovered}/${quantity})`;
  } else {
    // Third priority: Biggest visible percentage boost (favors smaller goals like Basin over Computer)
    score = percentGain;
    reason = `Biggest progress jump (+${formatPercent(percentGain)}%)`;
  }

  return {
    item,
    depositApplied,
    totalCost,
    newSaved,
    oldPercent,
    newPercent,
    unitsGained,
    completesItem,
    score,
    reason
  };
}

// Rounds percentages to 1 decimal place cleanly (e.g., 13.3333 -> 13.3)
function formatPercent(value) {
  return Math.min(100, Math.round(value * 10) / 10);
}
