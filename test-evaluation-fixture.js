import assert from "node:assert/strict";
import { test } from "node:test";
import { evaluatePlaybook, listPstack } from "./playbook.js";

// Synthetic prices in integer cents. The contract is fixed independently:
// apply a coupon at 1,000 cents or more, never return a negative total.
const clean = (subtotal, coupon) =>
  subtotal >= 1000 ? Math.max(0, subtotal - coupon) : subtotal;
const targetFault = (subtotal, coupon) =>
  subtotal > 1000 ? Math.max(0, subtotal - coupon) : subtotal;
const unrelatedFault = (subtotal, coupon) =>
  subtotal >= 1000 ? subtotal - coupon : subtotal;

const boundarySuite = [
  { args: [999, 100], expected: 999 },
  { args: [1000, 100], expected: 900 },
];
const broaderSuite = [
  ...boundarySuite,
  { args: [1200, 1500], expected: 0 },
];

// Count only wrong return values, not crashes or failures to run.
// The same suite and expected values are used for all three variants.
const mismatches = (suite, implementation) =>
  suite.filter(({ args, expected }) => implementation(...args) !== expected).length;

function measure(suite) {
  const cleanPass = mismatches(suite, clean) === 0;
  return {
    cleanPass,
    targetDetected: cleanPass ? mismatches(suite, targetFault) > 0 : null,
    unrelatedDetected: cleanPass ? mismatches(suite, unrelatedFault) > 0 : null,
  };
}

test("the independent fixture distinguishes the two seeded faults", () => {
  assert.deepEqual([clean(1000, 100), targetFault(1000, 100), unrelatedFault(1000, 100)], [900, 1000, 900]);
  assert.deepEqual([clean(1200, 1500), targetFault(1200, 1500), unrelatedFault(1200, 1500)], [0, 0, -300]);
});

test("the boundary-only suite detects the intended defect but misses the other one", () => {
  assert.deepEqual(measure(boundarySuite), {
    cleanPass: true, targetDetected: true, unrelatedDetected: false,
  });
});

test("the broader suite detects both defects without failing the clean control", () => {
  assert.deepEqual(measure(broaderSuite), {
    cleanPass: true, targetDetected: true, unrelatedDetected: true,
  });
});

test("a failing clean control cannot count as fault detection", () => {
  assert.deepEqual(measure([{ args: [1000, 100], expected: -1 }]), {
    cleanPass: false, targetDetected: null, unrelatedDetected: null,
  });
});

test("reported playbook completion is not evidence of fault detection", () => {
  const { steps } = listPstack("en").playbooks.find(({ name }) => name === "bug-fix");
  const checks = Object.fromEntries(steps.map(({ key }) => [key, "pass"]));
  const report = evaluatePlaybook({ playbook: "bug-fix", language: "en", checks });
  assert.equal(report.kind, "recorded");
  assert.match(report.notice, /Self-report only/);
  assert.equal(measure(boundarySuite).unrelatedDetected, false);
  assert.equal(measure(broaderSuite).unrelatedDetected, true);
});
