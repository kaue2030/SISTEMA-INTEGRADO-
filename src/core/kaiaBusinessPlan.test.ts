import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkPricingFloorWarning,
  evaluateControlDashboardAlarms,
  KAIA_DIVISIONS,
  KAIA_FUNNEL_BENCHMARKS,
  KAIA_PLAN_TARGETS_2026,
  KAIA_SERVICE_CATALOG,
  KAIA_WEEKLY_TIME_BLOCKS,
} from './kaiaBusinessPlan';

test('Grupo KAIA business plan constants match canonical 2026 unit economics', () => {
  const totalDivWeight = KAIA_DIVISIONS.reduce((sum, d) => sum + d.weightPct, 0);
  assert.equal(totalDivWeight, 100);

  const totalWeeklyHours = KAIA_WEEKLY_TIME_BLOCKS.reduce((sum, b) => sum + b.hoursPerWeek, 0);
  assert.equal(totalWeeklyHours, KAIA_PLAN_TARGETS_2026.maxWeeklyHours);

  assert.equal(KAIA_SERVICE_CATALOG.length, 8);
  assert.equal(KAIA_FUNNEL_BENCHMARKS.length, 5);
  assert.equal(KAIA_PLAN_TARGETS_2026.initialInvestmentEur, 4530);
  assert.equal(KAIA_PLAN_TARGETS_2026.revenueTargetYear1Eur, 28700);
  assert.equal(KAIA_PLAN_TARGETS_2026.fixedCostMonthlyEur, 215.64);
});

test('checkPricingFloorWarning flags quotes below 450 EUR floor or 38 EUR/h effective rate', () => {
  assert.deepEqual(checkPricingFloorWarning({ baseImponible: 1090, tarifa: 60 }), []);
  const both = checkPricingFloorWarning({ baseImponible: 390, tarifa: 25 });
  assert.equal(both.length, 2);
});

test('evaluateControlDashboardAlarms triggers Anexo VI alarms cleanly', () => {
  const rows = evaluateControlDashboardAlarms({
    weeklyContacts: 16,
    weeklyProposals: 2,
    monthlySignedProjects: 2,
    mrrEur: 1200,
    mrrStagnantMonths: 0,
    avgCollectionDays: 10,
    billableHoursPct: 58,
    monthlyFixedCostEur: 215.64,
    availableCashEur: 4500,
  });
  assert.equal(rows.every((r) => r.status === 'ok'), true);

  const alarmed = evaluateControlDashboardAlarms({
    weeklyContacts: 5,
    weeklyProposals: 0,
    monthlySignedProjects: 0,
    mrrEur: 300,
    mrrStagnantMonths: 2,
    avgCollectionDays: 35,
    billableHoursPct: 42,
    monthlyFixedCostEur: 270,
    availableCashEur: 1500,
  });
  assert.equal(alarmed.filter((r) => r.status === 'alarm').length >= 6, true);
});
