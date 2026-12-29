/-!
A hand-written model of the decision rule in `bin/pstack-evidence`, for Lean 4.19.
It needs no other files: `lean Evidence.lean`.

It starts from input that has already been accepted. Parsing, limits, the sum of
the test counts, agent IDs and output are not modelled, and nothing here is
derived from the JavaScript.
-/

namespace Evidence

inductive Status where
  | pass
  | fail
  | unknown
  deriving DecidableEq, Repr

inductive Kind where
  | recorded
  | repair
  | inspect
  deriving DecidableEq, Repr

def Kind.name : Kind → String
  | .recorded => "recorded"
  | .repair => "repair"
  | .inspect => "inspect"

abbrev Revision := String

structure Tests where
  revision : Revision
  total : Nat
  passed : Nat
  failed : Nat
  skipped : Nat
  exitCode : Nat

structure Review where
  revision : Revision
  independent : Bool
  status : Status

/-- `axiomAudit` and `agreement` are `axioms` and `match` in the JSON. -/
structure LeanRun where
  revision : Revision
  exitCode : Nat
  axiomAudit : Status
  agreement : Status
  negative : Status

structure Input where
  target : Revision
  tests : Option Tests
  reviews : List Review
  lean : Option LeanRun
  permission : Option Status

/-- Evidence for another revision can still fail, but it can never pass. -/
def onTarget (target revision : Revision) (status : Status) : Status :=
  if status = Status.pass ∧ revision ≠ target then Status.unknown else status

def testsStatus (target : Revision) : Option Tests → Status
  | none => Status.unknown
  | some t =>
    if t.failed > 0 ∨ t.exitCode ≠ 0 then Status.fail
    else if t.total = 0 ∨ t.skipped > 0 ∨ t.revision ≠ target then Status.unknown
    else Status.pass

def reviewStatus (target : Revision) (reviews : List Review) : Status :=
  if reviews.any (fun r => decide (r.status = Status.fail)) then Status.fail
  else if reviews.isEmpty then Status.unknown
  else if reviews.all (fun r =>
      r.independent && decide (r.revision = target) && decide (r.status = Status.pass)) then
    Status.pass
  else Status.unknown

def proofStatus (target : Revision) : Option LeanRun → Status
  | none => Status.unknown
  | some l =>
    if l.exitCode ≠ 0 then Status.fail else onTarget target l.revision l.axiomAudit

def claimStatus (target : Revision) (claim : LeanRun → Status) : Option LeanRun → Status
  | none => Status.unknown
  | some l => onTarget target l.revision (claim l)

/-- The revision of every piece of evidence that was supplied. -/
def revisions (i : Input) : List Revision :=
  (i.tests.map (fun t => t.revision)).toList
    ++ (i.lean.map (fun l => l.revision)).toList
    ++ i.reviews.map (fun r => r.revision)

def mismatched (i : Input) : Bool :=
  (revisions i).any (fun r => decide (r ≠ i.target))

def revisionStatus (i : Input) : Status :=
  if mismatched i then Status.fail
  else if (revisions i).isEmpty then Status.unknown
  else Status.pass

/-- The seven checks, in workflow order. -/
def statuses (i : Input) : List Status :=
  [ testsStatus i.target i.tests,
    reviewStatus i.target i.reviews,
    i.permission.getD Status.unknown,
    revisionStatus i,
    proofStatus i.target i.lean,
    claimStatus i.target (fun l => l.agreement) i.lean,
    claimStatus i.target (fun l => l.negative) i.lean ]

def decideKind (l : List Status) : Kind :=
  if Status.fail ∈ l then Kind.repair
  else if Status.unknown ∈ l then Kind.inspect
  else Kind.recorded

def kind (i : Input) : Kind :=
  decideKind (statuses i)

/-- One failure decides the result, however many checks are unknown. -/
theorem fail_dominates_unknown {l : List Status} (h : Status.fail ∈ l) :
    decideKind l = Kind.repair := by
  simp [decideKind, h]

theorem recorded_iff (l : List Status) :
    decideKind l = Kind.recorded ↔ Status.fail ∉ l ∧ Status.unknown ∉ l := by
  by_cases hf : Status.fail ∈ l <;> by_cases hu : Status.unknown ∈ l <;>
    simp [decideKind, hf, hu]

theorem unknown_never_recorded {l : List Status} (h : Status.unknown ∈ l) :
    decideKind l ≠ Kind.recorded :=
  fun hk => ((recorded_iff l).mp hk).2 h

/-- Leaving out any section rules out `recorded`. -/
theorem missing_never_recorded (i : Input)
    (h : i.tests = none ∨ i.reviews = [] ∨ i.lean = none ∨ i.permission = none) :
    kind i ≠ Kind.recorded := by
  refine unknown_never_recorded (l := statuses i) ?_
  rcases h with h | h | h | h <;>
    simp [statuses, testsStatus, reviewStatus, proofStatus, h]

/-- Any supplied evidence for another revision forces `repair`. -/
theorem mismatch_repairs (i : Input) (r : Revision)
    (hr : r ∈ revisions i) (hne : r ≠ i.target) : kind i = Kind.repair := by
  have hm : mismatched i = true := by
    unfold mismatched
    exact List.any_eq_true.mpr ⟨r, hr, by simp [hne]⟩
  have hs : revisionStatus i = Status.fail := by
    simp [revisionStatus, hm]
  exact fail_dominates_unknown (l := statuses i) (by simp [statuses, hs])

theorem mismatch_never_recorded (i : Input) (r : Revision)
    (hr : r ∈ revisions i) (hne : r ≠ i.target) : kind i ≠ Kind.recorded := by
  simp [mismatch_repairs i r hr hne]

#print axioms fail_dominates_unknown
#print axioms missing_never_recorded
#print axioms mismatch_never_recorded

/-! The inputs of the first three tests in `test-evidence.js`, in the same order. -/

def sampleRevision : Revision := "0123456789abcdef0123456789abcdef01234567"

def passingTests : Tests :=
  { revision := sampleRevision, total := 42, passed := 42, failed := 0, skipped := 0, exitCode := 0 }

def passingLean : LeanRun :=
  { revision := sampleRevision, exitCode := 0, axiomAudit := Status.pass,
    agreement := Status.pass, negative := Status.pass }

def reviewWith (status : Status) : Review :=
  { revision := sampleRevision, independent := true, status := status }

def completeInput : Input :=
  { target := sampleRevision, tests := some passingTests,
    reviews := [reviewWith Status.pass, reviewWith Status.pass],
    lean := some passingLean, permission := some Status.pass }

def conflictingInput : Input :=
  { target := sampleRevision, tests := some passingTests,
    reviews := [reviewWith Status.pass, reviewWith Status.fail],
    lean := some passingLean, permission := none }

def missingInput : Input :=
  { target := sampleRevision, tests := none, reviews := [], lean := none, permission := none }

def outcomes : List String :=
  [completeInput, conflictingInput, missingInput].map (fun i => (kind i).name)

#eval outcomes

-- Makes `lean` exit with an error if an outcome changes; `#eval` alone would not.
#guard outcomes == ["recorded", "repair", "inspect"]

end Evidence
