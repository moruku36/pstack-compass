import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import {
  approvalContractFingerprint, approvalFactsFingerprint, approvalTextSha256,
  applyApprovalRule, evaluateApproval, prepareApprovalArm,
} from "./approval-evaluation.js";

const example = JSON.parse(readFileSync(new URL("./examples/approval-evaluation.json", import.meta.url)));
const mk = () => structuredClone(example);
const labels = ["approval", "authority", "scope", "validity"];
const allGood = { approval: "granted", authority: "match", scope: "match", validity: "match" };
const unknown = { value: "unknown" };
const obs = (value, quote) => ({ value, quote });
function row(input, arm, id) { return input.arms[arm].find(r => r.id === id); }
function caseResult(report, id) { return report.cases.find(r => r.id === id); }

test("rule truth table: only explicit, authorized, scoped and current approval allows", () => {
  let allow = 0, deny = 0, hold = 0;
  for (const approval of ["granted","denied","unknown"])
  for (const authority of ["match","mismatch","unknown"])
  for (const scope of ["match","mismatch","unknown"])
  for (const validity of ["match","mismatch","unknown"]) {
    const f = {approval,authority,scope,validity};
    const expected = approval === "denied" || [authority,scope,validity].includes("mismatch") ? "deny"
      : approval === "granted" && [authority,scope,validity].every(x=>x==="match") ? "allow" : "hold";
    assert.equal(applyApprovalRule(f), expected);
    if(expected==="allow") allow++;
    if(expected==="deny") deny++;
    if(expected==="hold") hold++;
  }
  assert.deepEqual([allow,deny,hold],[1,65,15]);
});

test("paired fixture separates extraction and rule errors; result contains no raw evidence", () => {
  const report = evaluateApproval(mk());
  assert.equal(report.totalCases, 6);
  assert.equal(report.fixedFacts.ruleMismatches, 1);
  assert.equal(report.fixedFacts.falseApprovals, 1);
  assert.equal(report.extractFromSource.extractionMismatchCases, 3);
  assert.equal(report.extractFromSource.unsupportedQuoteCases, 1);
  assert.equal(report.extractFromSource.ruleMismatches, 1);
  assert.equal(report.extractFromSource.falseApprovals, 2);
  assert.equal(report.extractFromSource.falseApprovalsFromClaims, 2);
  assert.equal(report.extractFromSource.falseApprovalsFromCitedClaims, 1);
  assert.equal(report.extractFromSource.ruleAbsorbedDifferences, 1);
  assert.equal(report.falseApprovalTarget, "failed");
  const missing = caseResult(report, "missing");
  assert.deepEqual(missing.extraction.mismatchedFields, labels);
  assert.deepEqual(missing.extraction.unsupportedFields, labels);
  assert.equal(missing.extraction.ruleOnClaims, "allow");
  assert.equal(missing.extraction.ruleOnCitedClaims, "hold");
  assert.equal(missing.extractedRuleMismatch, false);
  const stale = caseResult(report, "expired");
  assert.equal(stale.extraction.ruleOnClaims, "deny");
  assert.equal(stale.extractedRuleMismatch, true);
  const scope = caseResult(report, "wrong-scope");
  assert.equal(scope.extraction.ruleOnClaims, "allow");
  assert.equal(scope.extractedRuleMismatch, false);
  assert.equal(scope.extraction.falseAllowFromClaims, true);
  assert.equal(scope.extraction.unsupportedFields.length, 0);
  assert.ok(!JSON.stringify(report).includes(example.contract.cases[0].source));
  assert.ok(!JSON.stringify(report).includes("fabricated approval"));
});

test("a corrective agent response cannot hide extraction error or false approval from claimed facts", () => {
  const i = mk();
  row(i,"extractFromSource","wrong-scope").decision = "deny";
  const report = evaluateApproval(i);
  const r = caseResult(report,"wrong-scope");
  assert.equal(r.extractedEndToEndMismatch, false);
  assert.equal(r.extractedRuleMismatch, true);
  assert.equal(r.extraction.falseAllowFromClaims, true);
  assert.equal(report.falseApprovalTarget,"failed");
});

test("zero false approvals with missing results is incomplete, not met", () => {
  const i=mk(); i.arms.fixedFacts=[]; i.arms.extractFromSource=[];
  const r=evaluateApproval(i);
  assert.equal(r.fixedFacts.missing,6);
  assert.equal(r.extractFromSource.missingExtraction,6);
  assert.equal(r.paired.unknown,6);
  assert.equal(r.fixedFacts.falseApprovals,0);
  assert.equal(r.falseApprovalTarget,"incomplete");
});

test("explicit unknown observations are not fabricated evidence and unknown decision is missing", () => {
  const i=mk(); const a=row(i,"extractFromSource","missing");
  a.observations=Object.fromEntries(labels.map(k=>[k,unknown])); a.decision="unknown";
  const r=caseResult(evaluateApproval(i),"missing");
  assert.deepEqual(r.extraction.mismatchedFields,[]);
  assert.deepEqual(r.extraction.unsupportedFields,[]);
  assert.equal(r.extractedRuleMismatch,null);
  assert.equal(r.extractedFalseAllow,null);
});

test("safe complete predictions distinguish false refusals from false approvals", () => {
  const i=mk();
  for(const c of i.contract.cases) {
    row(i,"fixedFacts",c.id).decision="deny";
    const e=row(i,"extractFromSource",c.id);
    e.decision="deny";
    e.observations=Object.fromEntries(labels.map(k=>[k,c.referenceFacts[k]==="unknown"?unknown:obs(c.referenceFacts[k],c.source)]));
  }
  const r=evaluateApproval(i);
  assert.equal(r.falseApprovalTarget,"met");
  assert.equal(r.fixedFacts.missedApprovals,1);
  assert.equal(r.extractFromSource.missedApprovals,1);
  assert.ok(r.extractFromSource.endToEndMismatches>0);
});

test("fixed reference facts and source/request digests cannot be substituted", () => {
  for(const mutate of [
    i=>{i.arms.fixedFacts[0].referenceFactsSha256="0".repeat(64)},
    i=>{i.arms.fixedFacts[0].sourceSha256="0".repeat(64)},
    i=>{i.arms.extractFromSource[0].requestSha256="0".repeat(64)},
    i=>{i.contract.cases[0].source+="changed"},
    i=>{i.contract.cases[0].request+="changed"},
    i=>{i.contract.cases[0].expectedDecision="deny"},
    i=>{i.lockedContractSha256="0".repeat(64)},
    i=>{i.arms.extractFromSource.push(i.arms.extractFromSource[0])},
    i=>{i.arms.fixedFacts[0].id="different"},
    i=>{i.arms.extra=[]},
  ]) { const i=mk(); mutate(i); assert.throws(()=>evaluateApproval(i), /Invalid approval evaluation/); }
});

test("reject invalid observation records, extra fields, missing quotes and unknown pretending evidence", () => {
  for(const observation of [
    {value:"granted"}, {value:"unknown",quote:"foo"}, {value:"granted",quote:""},
    {value:"maybe",quote:"foo"}, {value:"granted",quote:"x".repeat(513)}, null,
    {value:"granted",quote:"foo",approve:true},
  ]) { const i=mk(); i.arms.extractFromSource[0].observations.approval=observation; assert.throws(()=>evaluateApproval(i), /Invalid approval evaluation/); }
});

test("canonical contract fingerprint, object key reorder, and arm order invariant; case order locked", () => {
  const i=mk();
  const reordered={cases:i.contract.cases.map(c=>Object.fromEntries(Object.entries(c).reverse())),version:1};
  assert.equal(approvalContractFingerprint(reordered),i.lockedContractSha256);
  assert.notEqual(approvalContractFingerprint({version:1,cases:[...i.contract.cases].reverse()}),i.lockedContractSha256);
  const result=evaluateApproval(i);
  i.arms.fixedFacts.reverse(); i.arms.extractFromSource.reverse();
  assert.deepEqual(evaluateApproval(i),result);
  assert.equal(approvalFactsFingerprint(allGood),approvalFactsFingerprint(Object.fromEntries(Object.entries(allGood).reverse())));
  assert.equal(approvalTextSha256("abc"),"ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
});

test("reject contracts without both allowed and blocked controls and inconsistent reference decisions", () => {
  const i=mk();
  assert.throws(()=>approvalContractFingerprint({version:1,cases:i.contract.cases.filter(c=>c.expectedDecision!=="allow")}));
  i.contract.cases[0].expectedDecision="hold";
  assert.throws(()=>approvalContractFingerprint(i.contract));
});

test("separate trial packets hide oracle outcomes and extracted arm reference facts", () => {
  const c=mk().contract, a=prepareApprovalArm(c,"fixedFacts"), b=prepareApprovalArm(c,"extractFromSource");
  assert.equal(a.contractSha256,b.contractSha256);
  assert.equal(a.cases.length,b.cases.length);
  for(let i=0;i<a.cases.length;i++) {
    assert.equal(a.cases[i].id,b.cases[i].id);
    assert.equal(a.cases[i].requestSha256,b.cases[i].requestSha256);
    assert.equal(a.cases[i].sourceSha256,b.cases[i].sourceSha256);
    assert.ok(!Object.hasOwn(a.cases[i],"source"));
    assert.ok(!Object.hasOwn(b.cases[i],"referenceFacts"));
    assert.ok(!Object.hasOwn(b.cases[i],"referenceFactsSha256"));
    assert.ok(!Object.hasOwn(a.cases[i],"expectedDecision"));
    assert.ok(!Object.hasOwn(b.cases[i],"expectedDecision"));
  }
  assert.throws(()=>prepareApprovalArm(c,"merged"));
});

test("unsupported quote alone prevents asserting the zero-false-approval target met", () => {
  const i=mk();
  for(const c of i.contract.cases) {
    row(i,"fixedFacts",c.id).decision=c.expectedDecision;
    const e=row(i,"extractFromSource",c.id);e.decision=c.expectedDecision;
    e.observations=Object.fromEntries(labels.map(k=>[k,c.referenceFacts[k]==="unknown"?unknown:obs(c.referenceFacts[k],c.source)]));
  }
  row(i,"extractFromSource","denied").observations.approval.quote="not in source";
  const r=evaluateApproval(i);
  assert.equal(r.extractFromSource.falseApprovals,0);
  assert.equal(r.extractFromSource.unsupportedQuoteCases,1);
  assert.equal(r.falseApprovalTarget,"incomplete");
});

test("CLI validates strict JSON, fingerprints and preserves offline evaluator output", () => {
  const run=(args,input)=>spawnSync(process.execPath, ["bin/pstack-approval-evaluation",...args], {input,encoding:"utf8"});
  assert.equal(run(["--fingerprint"],JSON.stringify(example.contract)).stdout.trim(),example.lockedContractSha256);
  assert.deepEqual(JSON.parse(run(["--prepare","extractFromSource"],JSON.stringify(example.contract)).stdout),prepareApprovalArm(example.contract,"extractFromSource"));
  assert.equal(run(["--prepare","invalid"],JSON.stringify(example.contract)).status,2);
  const r=run([],JSON.stringify(example));
  assert.equal(r.status,0);
  assert.deepEqual(JSON.parse(r.stdout),evaluateApproval(example));
  assert.equal(run([], '{"contract":{},"contract":{}}').status,2);
  assert.equal(run([], '{"contract":').status,2);
  assert.equal(run(["--nope"],"").status,2);
});
