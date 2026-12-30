// What pstack ships, summarized in our own words for one checklist per playbook.
// `pstack-upstream.json` pins the upstream files these summaries were read from.
// After pstack changes, run `node tools/check-upstream.js <path to pstack>`.

const text = (ja, en) => ({ ja, en });
/** `uses` names the pstack skills that hold the full rule for the step. */
const step = (key, ja, en, ...uses) => ({ key, ...text(ja, en), uses });
const playbook = (name, title, summary, steps) => ({ name, title, summary, steps });
const principle = (name, group, ja, en) => ({ name, group, ...text(ja, en) });
const skill = (name, ja, en) => ({ name, ...text(ja, en) });

const openPr = step(
  "pr",
  "「PRを開く」(opening-a-pr)のプレイブックに進む。",
  "Continue with the opening-a-pr playbook.",
);

const autopilotFull = [
  step(
    "gates",
    "担当者が自分で判断すると決めた項目と、対象外のPRは、マージ可能な状態で止める。計画を尋ねられただけでは開始しない。",
    "Stop at merge-ready for items the operator kept and for PRs outside the queue. A request for the plan is not a go.",
  ),
  step(
    "owners",
    "PRごとに担当エージェントを1つ決め、作業をこまめにpushして記録し、途中で落ちても引き継げるようにする。",
    "Give each PR one owner, and push and log its work often enough that a replacement could take over.",
    "show-me-your-work",
    "no-comments",
  ),
  step(
    "parallel",
    "担当エージェントをtrunkから並行して進め、PR同士を積み重ねない。",
    "Run owners in parallel off trunk, never stacked.",
    "principle-separate-before-serializing-shared-state",
  ),
  step(
    "swarm",
    "コードが完成した版で、書いていない検証者たちに実物を動かして確かめてもらう。以後の小さな修正は検証者1人でよい。",
    "Have verifiers who did not write the code prove it live at the code-ready head. Later minor fixes need one verifier.",
    "swarm",
  ),
  step(
    "merge",
    "明示的な許可の範囲で、検証済みのパッチだけをマージする。直前にtrunkの変更が影響しないか確かめる。CIの成功だけでは足りない。",
    "Within explicit permission, merge only the verified patch, after checking whether trunk's changes affect it. Green CI alone is not enough.",
  ),
  step(
    "root",
    "全体の監督役が定期的に記録の漏れと停止したエージェントを調べる。確認を緩める変更には検証者の証明と監督役の承認を求める。",
    "Audit regularly for gaps in the record and stuck agents. Anything that loosens a gate needs a verifier's proof and a fresh countersign.",
    "ketchup",
  ),
  step(
    "standdown",
    "停止の指示があれば、すべての担当エージェントの書き込みを直ちに止め、現在地を報告させる。",
    "On a stop order, halt every owner's writes at once and have each report where it stands.",
  ),
];

// The upstream autopilot-stack is autopilot-full with these two steps replaced.
const autopilotStackSteps = {
  parallel: step(
    "stack",
    "別のPRの上に作る必要があるPRだけを積み重ねる。それ以外はtrunkから分ける。",
    "Stack a PR only when it builds on another PR. Branch every other PR from trunk.",
    "principle-separate-before-serializing-shared-state",
  ),
  merge: step(
    "handoff",
    "マージせず、検証済みでCIも成功したPRを担当者に渡す。渡した後は、許可なくpushしない。",
    "Do not merge. Hand over PRs that are verified and green, then push nothing without the operator's go.",
  ),
};

export const PLAYBOOKS = [
  playbook(
    "investigation",
    text("調査", "Investigation"),
    text("仕組みや理由についての、読み取りだけの質問に答える。", "Answer a read-only question about how or why something works."),
    [
      step(
        "trace",
        "質問に関係するコードをたどる。理由を問われた場合は、履歴と議論も調べる。",
        "Trace the code the question is about. For a question of motive, also check the history and discussions.",
        "how",
        "why",
      ),
      step("checkpoint", "読み取りだけの調査なので、並行作業の計画は不要と明記する。", "Note that this is read-only, so no plan for parallel work applies."),
      step(
        "answer",
        "根拠を引用した説明を書く。選択肢を比べる質問なら、得失の表と推奨案を示す。",
        "Write an explanation that cites its sources, or a recommendation with a tradeoffs table when choosing between options.",
      ),
      step("edit", "回答からAIらしい言い回しと無駄を取り除く。", "Cut AI tells and padding from the reply.", "unslop"),
    ],
  ),
  playbook(
    "bug-fix",
    text("バグ修正", "Bug fix"),
    text("不具合を再現し、根本原因を突き止め、実行時の証拠をもとに直す。", "Reproduce a defect, find its root cause and fix it with runtime evidence."),
    [
      step(
        "reproduce",
        "利用者と同じ画面や環境で、自分で不具合を再現する。",
        "Reproduce the defect yourself on the surface where users meet it.",
      ),
      step(
        "cause",
        "仮説を挙げ、実行時の証拠で半分ずつ絞り込み、残った仕組みが原因だと確かめる。",
        "List hypotheses, halve them with runtime evidence on each pass, and confirm the mechanism that survives.",
        "why",
        "principle-fix-root-causes",
        "principle-attack-the-premise",
      ),
      step(
        "fix",
        "証拠が裏付ける最小の修正を決めて実装する。関数の境界をまたぐなら、先に形を設計する。",
        "Plan and make the smallest fix the evidence supports. Settle the shape first if it crosses a function boundary.",
        "architect",
        "principle-laziness-protocol",
      ),
      step(
        "verify",
        "最初の再現手順を同じ環境で実行し、直ったことを確かめる。結論が出ない結果は合格にしない。",
        "Run the original repro on the same surface and see it pass. An inconclusive result is not a pass.",
        "principle-prove-it-works",
      ),
      step(
        "commits",
        "失敗する再現テストを、修正より前のコミットに置く。安価に試せるテストがなければ、省いた理由を残す。",
        "Commit the failing repro before the fix. If there is no cheap test path, record why you skipped it.",
        "tdd",
        "principle-sequence-verifiable-units",
      ),
      openPr,
    ],
  ),
  playbook(
    "perf-issue",
    text("性能問題", "Perf issue"),
    text("測定した遅さの原因をたどり、基準値と比べて改善する。", "Trace a measured slowness and improve it against a baseline."),
    [
      step(
        "baseline",
        "変更前のトレースを取り、測定値が信頼できるか確かめる。",
        "Capture a baseline trace and vet the number before you trust it.",
        "benchmark-checklist",
        "principle-explain-the-number",
      ),
      step(
        "hypotheses",
        "コードをたどって仮説を立てる。不要な処理をやめる、繰り返さない、減らす、の順に安価な手から試す。",
        "Ground hypotheses in the code. Try the cheapest first: stop the work, stop repeating it, then do less of it.",
      ),
      step(
        "fix",
        "トレースをもとに修正し、修正後のトレースを取る。関数の境界をまたぐなら、先に形を設計する。",
        "Fix what the trace shows, then capture a post-fix trace. Settle the shape first if it crosses a function boundary.",
        "architect",
        "principle-sequence-verifiable-units",
      ),
      step(
        "compare",
        "前後のトレースを解析して差を比べる。結論が出ない結果は合格にしない。",
        "Parse and compare the two traces. An inconclusive result is not a pass.",
      ),
      step("cite", "基準値、修正後の値、差をPRに書く。", "Put the baseline, the new number and the delta in the PR."),
      openPr,
    ],
  ),
  playbook(
    "hillclimb",
    text("指標の継続改善", "Hillclimb"),
    text("1つの指標を目標に向けて、測定しながら繰り返し改善する。", "Improve one metric toward a target through repeated, measured attempts."),
    [
      step(
        "metric",
        "利用者の不満を再現する条件を選び、指標、良くなる向き、終了条件(目標値と最低試行回数)を決める。",
        "Pick a case that reproduces the complaint, then fix one metric, its better direction and a stop rule with a target and a minimum number of attempts.",
      ),
      step(
        "harness",
        "条件の違いを見分けられる測定手順を作り、固定する。基準値と、回帰テストの成功を記録する。",
        "Build a harness that can tell workloads apart, then freeze it. Record the baseline and a green regression run.",
        "principle-build-the-lever",
        "benchmark-checklist",
      ),
      step(
        "log",
        "試行ごとに仮説、前後の値、採否を1行で残す記録を始める。",
        "Open a log with one row per attempt: hypothesis, before, after and verdict.",
        "show-me-your-work",
      ),
      step(
        "hypothesis",
        "仕組みを名指しした仮説を立てる。「何かをキャッシュする」のような漠然とした案は使わない。",
        "Name a specific mechanism in each hypothesis, not a vague idea such as caching something.",
      ),
      step(
        "loop",
        "1回に1つだけ変えて測り、誤差を超えて改善し、テストも通ったときだけ残す。それ以外は完全に戻す。",
        "Change one thing, measure, and keep it only if it beats the noise and tests stay green. Otherwise revert it fully.",
        "principle-prove-it-works",
        "principle-sequence-verifiable-units",
        "principle-separate-before-serializing-shared-state",
      ),
      step(
        "plateau",
        "行き詰まったら、別の種類の案、惜しかった案の組み合わせ、大胆な案を試す。動作を壊す改善は戻す。",
        "On a stall, switch category, combine near-misses or try something bolder. Revert any win that breaks behavior.",
        "principle-laziness-protocol",
      ),
      step(
        "stop",
        "終了条件を満たしたか、残る案が費用に見合わないときに止める。条件を緩めて達成扱いにしない。",
        "Stop when the rule is met or the remaining ideas are not worth their cost. Never relax the rule to meet it.",
      ),
      openPr,
    ],
  ),
  playbook(
    "runtime-forensics",
    text("実行中の症状の診断", "Runtime forensics"),
    text("動いているプロセスのリークや過剰なCPU使用などを、計測して診断する。", "Diagnose a live symptom, such as a leak or an idle CPU spin, by instrumenting the process."),
    [
      step(
        "capture",
        "動いているプロセスから、CPUプロファイルやヒープスナップショットなどの実データを取る。",
        "Capture real data from the live process, such as a CPU profile or a heap snapshot.",
      ),
      step(
        "reduce",
        "データを、負荷の高い関数や解放を妨げる参照など、決め手になる1点まで絞る。",
        "Reduce the data to the deciding fact, such as the hot function or the chain that keeps an object alive.",
        "principle-guard-the-context-window",
      ),
      step(
        "prove",
        "動いているプロセスに計測を加え、考えた仕組みが正しいか確かめる。",
        "Instrument the running process to prove the mechanism before you believe it.",
      ),
      step("source", "原因をファイル、シンボル、行まで特定する。", "Map the finding to a file, symbol and line."),
      step("checkpoint", "読み取りだけの診断なので、並行作業の計画は不要と明記する。", "Note that this is read-only, so no plan for parallel work applies."),
    ],
  ),
  playbook(
    "trace-forensics",
    text("記録済みトレースの診断", "Trace forensics"),
    text("取得済みのプロファイルやスナップショットから原因を診断する。", "Diagnose a cause from a profile or snapshot that was already captured."),
    [
      step(
        "load",
        "形式を確かめ、適した道具で読み込む。",
        "Identify the format and load it with the right tool.",
        "principle-guard-the-context-window",
      ),
      step("query", "読む前に、SQLiteなどの検索できる形に変換する。", "Turn it into something you can query, such as SQLite, before you read it."),
      step(
        "narrow",
        "時間の多い箇所、解放を妨げる参照、待っているスレッドなどを検索し、原因まで絞る。",
        "Query for the heaviest frames, the retaining chain or the blocked thread, and narrow to the cause.",
      ),
      step(
        "source",
        "原因をファイル、シンボル、行に結び付ける。記録に情報がなければ、そう明記する。",
        "Map the cause to a file, symbol and line, or say plainly that the artifact does not carry them.",
      ),
      step(
        "confirm",
        "前後の記録があれば比べて確かめる。なければ、確定ではなく最有力の仮説と明記する。",
        "Compare a before and after pair if you have one. Otherwise label the finding the strongest hypothesis, not a confirmed cause.",
      ),
      step(
        "handoff",
        "根拠を引用した診断を渡す。頼まれない限り、修正はしない。",
        "Hand back a cited diagnosis. Do not fix anything unless asked.",
      ),
    ],
  ),
  playbook(
    "feature",
    text("機能追加", "Feature"),
    text("データの形を先に決めて、新しい動作や動作の変更を作る。", "Build new or changed behavior from a named data shape."),
    [
      step("trace", "影響を受ける部分の仕組みをたどる。", "Trace the subsystem the change affects.", "how"),
      step(
        "shape",
        "呼び出し方、型、モジュールの形を先に決める。",
        "Settle the caller's usage, the types and the module shape first.",
        "architect",
        "principle-foundational-thinking",
      ),
      step(
        "checkpoint",
        "先に済ませる作業、並行できる作業、共有する状態、安全な最小の分け方を書き出す。該当しない項目には理由を書く。",
        "Write down what must come first, what can run in parallel, what state is shared and the smallest safe split. Give a reason for any that do not apply.",
        "principle-separate-before-serializing-shared-state",
      ),
      step(
        "build",
        "範囲、データの形、成功条件を決めて実装を任せ、差分を自分で確認する。正解の形が複数あれば候補を競わせる。",
        "Delegate the code with a scope, a data shape and success criteria, then review the diff. If several shapes are valid, compare candidates.",
        "arena",
        "principle-model-the-domain",
      ),
      step(
        "verify",
        "利用者と同じ画面や環境で動作を確かめる。結論が出ない結果は合格にしない。",
        "Verify on the surface users will use. An inconclusive result is not a pass.",
        "principle-prove-it-works",
      ),
      step(
        "commits",
        "小さく順序立ったコミットに整理する。続きの変更は別に積む。",
        "Rebase into small, ordered commits and stack the follow-ups.",
        "principle-sequence-verifiable-units",
      ),
      step(
        "challenge",
        "設計に異論があれば、出す前に反証役に壊しにかかってもらう。",
        "If the design is contested, have adversaries try to break it before you ship.",
        "interrogate",
      ),
      openPr,
    ],
  ),
  playbook(
    "refactoring",
    text("リファクタリング", "Refactoring"),
    text("動作を変えずに、構造や形を変える。", "Change structure or shape without changing behavior."),
    [
      step(
        "pin",
        "構造を動かす前に、現在の動作をテストやスナップショットで固定する。型検査とlintでは代わりにならない。",
        "Pin current behavior with a test or snapshot before anything moves. Type checks and lint do not count.",
        "principle-test-behavior-not-implementation",
      ),
      step(
        "missing",
        "コードに足りない構造を名指しする。分岐や不正な状態が減らないなら、今の形を残す。",
        "Name the structure the code is missing. If it would not remove branches or invalid states, keep the current shape.",
        "principle-model-the-domain",
      ),
      step(
        "target",
        "今作り直すならどうするかを基準に、目標のモジュール、型、呼び出し関係を書く。",
        "State the modules, types and call graph you would choose if you built it today.",
        "architect",
        "principle-foundational-thinking",
        "principle-redesign-from-first-principles",
      ),
      step(
        "subtract",
        "新しい形を入れる前に、使われていないコードや余分な層を削る。",
        "Delete dead code and needless layers before you add the new shape.",
        "principle-subtract-before-you-add",
        "principle-laziness-protocol",
      ),
      step(
        "move",
        "固定したテストを通したまま、小さな手順で移す。呼び出し元をすべて移し、古いAPIも同時に消す。",
        "Move in small steps that keep the pin green. Migrate every caller and delete the old API in the same wave.",
        "principle-migrate-callers-then-delete-legacy-apis",
      ),
      step(
        "prove",
        "実物を動かし、変更前後の動作が同じだと示す。",
        "Run the real thing and show that behavior is the same before and after.",
        "principle-prove-it-works",
      ),
      step(
        "worth",
        "読む負担が減ったか確かめる。減っていなければ戻す。",
        "Check that the code is easier to read. If it is not, revert.",
        "principle-minimize-reader-load",
      ),
      step(
        "commits",
        "削除、再構成、後片付けの順にコミットを分け、「PRを開く」(opening-a-pr)に進む。",
        "Commit the subtraction, then the reshape, then the cleanup, and continue with the opening-a-pr playbook.",
        "principle-sequence-verifiable-units",
      ),
    ],
  ),
  playbook(
    "prototype",
    text("試作", "Prototype"),
    text("捨てる前提の試作で、設計や動作の判断を安く済ませる。", "Settle a design or behavior question cheaply with a throwaway build."),
    [
      step(
        "decision",
        "試作で決めたいことを1つに絞る。決めることがなければ試作しない。",
        "Name the one decision the prototype exists to make. No decision means no prototype.",
      ),
      step(
        "references",
        "方向が決まっていなければ先行例を集め、利用者に方向を選んでもらう。",
        "If the direction is open, gather prior art and let the user pick one.",
      ),
      step(
        "build",
        "本番のコードから離れた作業場所に、最も軽い方法で作る。",
        "Build it the lightest way you can, in a scratch directory away from production code.",
      ),
      step(
        "switcher",
        "案を比べるなら、名前を付けて1か所で切り替えられるようにする。",
        "To compare options, label each one and put them behind a single switcher.",
        "principle-exhaust-the-design-space",
      ),
      step(
        "observe",
        "決めたいことを実際に観察し、画面、出力、時間を記録する。",
        "Observe the thing you are deciding, and record the screens, output or timing.",
      ),
      step(
        "recommend",
        "案、得失、推奨案を示す。試作は出荷せず、本番は「機能追加」(feature)で作り直す。",
        "Present the options, tradeoffs and your pick. Do not ship the prototype. Build the real one with the feature playbook.",
      ),
    ],
  ),
  playbook(
    "visual-parity",
    text("見た目の一致", "Visual parity"),
    text("2つの実装の画面を、画素単位で一致させる。", "Make two implementations match pixel for pixel."),
    [
      step(
        "baseline",
        "移行を始める前に、現在の部品の各状態を撮影して基準にする。",
        "Before migrating, capture the current component in each state as the baseline.",
      ),
      step(
        "rules",
        "比較手順と基準画像を変えない。基準が誤りに見えたら、直さずに止まって尋ねる。",
        "Do not touch the harness or the baseline. If the baseline looks wrong, stop and ask.",
      ),
      step(
        "migrate",
        "共有部品を先に移し、その後は部品を1つずつ、担当を分けて移す。",
        "Migrate shared primitives first, then one component at a time with one owner each.",
        "principle-separate-before-serializing-shared-state",
      ),
      step("diff", "部品ごとに基準と画像を比べ、差がゼロになるまで直す。", "Compare each component with its baseline by image diff until the diff is zero."),
      openPr,
    ],
  ),
  playbook(
    "authoring-a-skill",
    text("スキルの作成", "Authoring a skill"),
    text("SKILL.mdを書く、または直す。", "Write or edit a SKILL.md."),
    [
      step(
        "write",
        "スキル作成用の手順を使って書く。判断を変えない文は消す。",
        "Write it with your tool's skill-authoring guide. Delete prose that changes no decision.",
        "principle-encode-lessons-in-structure",
      ),
      step(
        "validate",
        "nameとdescriptionがあり、参照先のファイルとスキルが存在することを確かめる。",
        "Check that name and description are present and that every referenced file and skill exists.",
      ),
      step(
        "cases",
        "構造に関わる変更なら試験例を用意する。好みの問題なら省く。",
        "Add test cases for a structural change. Skip them when the change is a matter of taste.",
      ),
      openPr,
    ],
  ),
  playbook(
    "eval",
    text("評価実験", "Eval"),
    text("スキルやプロンプトの変更がエージェントの動作に与える影響を、目隠しで試す。", "Test blind how a skill or prompt change affects agent behavior."),
    [
      step(
        "preregister",
        "比べる版、課題、採点方法、除外条件、採用基準を実行前に固定し、無変更の対照を置く。",
        "Freeze the variants, tasks, grading, exclusions and promote threshold before you run, with an unmodified control arm.",
      ),
      step(
        "sandbox",
        "候補ごとに、評価だと分かる名前を含まない作業場所を用意する。",
        "Give each candidate its own directory, with no name that reveals a test.",
      ),
      step(
        "prompts",
        "実際の利用者が書くような依頼文にする。対照で一度試し、簡単すぎず難しすぎないことを確かめる。",
        "Write prompts a real user would type. Pilot the control once to rule out tasks that are too easy or too hard.",
      ),
      step(
        "run",
        "同じ依頼文で候補を並行して動かす。偶然で結論が変わりうるなら、各条件を2回以上試す。",
        "Run candidates in parallel on the same prompt. Use at least two trials per cell when chance could flip the verdict.",
        "arena",
      ),
      step(
        "grade",
        "機械的に採点できる項目を先に採点する。残りは、別の会社のモデルの採点者1人に、モデル名を伏せて採点させる。",
        "Grade deterministic checks first. Give the rest to one judge from another vendor, with model names hidden.",
        "arena",
      ),
      step(
        "adherence",
        "候補が変更を実際に読み、対照が読んでいないことを、自己申告ではなく実行記録で確かめる。",
        "Confirm from transcripts, not self-report, that the treatment read the variant and the control did not.",
      ),
      step(
        "read",
        "すべての出力を自分で最後まで読み、採点者の判定と比べてから結論を書く。",
        "Read every output yourself and compare it with the judge's verdict before you conclude.",
      ),
    ],
  ),
  playbook(
    "babysit",
    text("PRの見守り", "Babysit"),
    text("PRの競合、レビュー指摘、CIを片付け、マージできる状態にする。", "Clear a PR's conflicts, review threads and CI until it is merge-ready."),
    [
      step(
        "mode",
        "最後まで進める(drive)、指摘だけ対応する(threads-only)、状況確認だけ(check)のどれかを最初に宣言する。",
        "Declare the mode first: drive to merge-ready, threads-only, or a single status check.",
      ),
      step(
        "conflicts",
        "競合や古い基点は自分で直さず、rebaseが必要なブランチを報告して止まる。",
        "Do not resolve a conflict or a stale base yourself. Report which branch needs the rebase and stop.",
      ),
      step(
        "threads",
        "指摘をコードと照らして確かめる。正しければ直し、誤りなら反証を示し、課金、データ、認証、安全性の指摘は人に渡す。",
        "Check each comment against the code. Fix real findings, disprove noise, and escalate billing, data, auth and security.",
      ),
      step(
        "ci",
        "不安定なCIは1回だけ再実行する。自分の差分が原因の失敗だけをコミットで直す。",
        "Give a flaky build one fresh run. Commit fixes only for failures the diff caused.",
      ),
      step(
        "wait",
        "所有者の承認を待つ。見守りの依頼は、マージの許可ではない。",
        "Wait for owner approval. Babysitting never authorizes a merge.",
      ),
    ],
  ),
  playbook(
    "shipping",
    text("出荷", "Shipping"),
    text("CIに通ったPRの列を独立に検証し、下から順にマージする。", "Verify a green stack independently, then land it from the bottom."),
    [
      step(
        "verify",
        "PRごとに、コードを書いていない検証者が利用者と同じ使い方で動かし、判定をPRに残す。",
        "For each PR, have a verifier who did not write it use the change as a user would and post a verdict.",
      ),
      step(
        "run",
        "一番下のPRから連続して検証に合格した範囲だけを対象にする。",
        "Take only the unbroken run of verified PRs that starts at the bottom.",
      ),
      step(
        "current",
        "判定した版と今の版のパッチが同じか、git patch-idで確かめる。変わっていれば検証し直す。",
        "Compare git patch-id at the verdict with the current head. Verify again if the patch changed.",
      ),
      step(
        "land",
        "明示的な許可を得て、下から1つずつマージする。毎回、trunkに入ったことを読み返して確かめる。",
        "With explicit permission, merge one PR at a time from the bottom, and read each back to confirm it reached trunk.",
      ),
      step(
        "hands-off",
        "マージが進む間は、次のPRをtrunkへ移すほかに、ブランチも基点も変えない。",
        "While the stack lands, change no branch or base except to move the next PR onto trunk.",
      ),
      step(
        "ceiling",
        "検証済みの範囲の上端で止まる。続きは、新しい検証から始める。",
        "Stop at the top of the verified run. Going further starts with new verdicts.",
      ),
    ],
  ),
  playbook(
    "autonomous-run",
    text("自律実行", "Autonomous run"),
    text("長い作業を、止まらずに完了まで進める。", "Drive a long task to completion without stopping."),
    [
      step("exit", "始める前に、確認できる終了条件を書く。", "State a checkable exit condition before the first iteration."),
      step(
        "wake",
        "再開のきっかけを決める。待つ出来事があれば監視し、なければ一定の間隔で確かめる。",
        "Choose what wakes you: watch an event if there is one, otherwise check at a fixed interval.",
      ),
      step(
        "iterate",
        "毎回、証拠が裏付ける最小の変更を行い、終了条件で確かめる。役に立たない変更は捨てる。",
        "Each time, make the smallest change the evidence supports and check it against the exit condition. Discard what did not help.",
        "principle-sequence-verifiable-units",
      ),
      step(
        "discoveries",
        "途中で見つけた関連する問題は、別のPRで直す。取り消せない操作と好みの判断だけを人に確認する。",
        "Fix related problems you find in their own PRs. Raise only irreversible actions and real preference calls.",
        "principle-never-block-on-the-human",
      ),
      step(
        "log",
        "毎回、変えたことと終了条件に近づいたかを記録する。",
        "Log what changed each time and whether it moved the exit condition.",
        "show-me-your-work",
      ),
      step(
        "stop",
        "終了条件を満たしたら止まる。停滞したら方法を変え、本当の行き止まりは報告する。条件は緩めない。",
        "Stop when the condition is met. Change approach on a plateau, report a true dead end, and never relax the condition.",
      ),
    ],
  ),
  playbook(
    "autopilot-full",
    text("自動運転(マージまで)", "Autopilot-full"),
    text("独立した複数のPRを、PRごとの担当と検証者でマージまで進める。", "Take independent PRs to merged, with one owner per PR and separate verifiers."),
    autopilotFull,
  ),
  playbook(
    "autopilot-stack",
    text("自動運転(マージなし)", "Autopilot-stack"),
    text("PRを作って検証し、マージは担当者に任せる。", "Build and verify PRs, and leave the merge to the operator."),
    autopilotFull.map((item) => autopilotStackSteps[item.key] ?? item),
  ),
  playbook(
    "session-pickup",
    text("作業の引き継ぎ", "Session pickup"),
    text("前のエージェントの途中の作業を再開する。", "Resume another agent's in-flight work."),
    [
      step(
        "trail",
        "会話記録、クラウドの実行、ブランチなど、前の作業の跡を見つけて読む。",
        "Find and read the prior trail: a transcript, a cloud run or a pushed branch.",
        "recall",
        "principle-guard-the-context-window",
      ),
      step(
        "state",
        "ブランチ、反映済みの変更、残作業、決定事項を組み立て直す。",
        "Rebuild the state: the branch, what landed, open todos and decisions.",
      ),
      step(
        "resume",
        "済んだ作業と残りを比べて再開地点を決める。済んだ作業はやり直さない。",
        "Compare done with pending and name the resume point. Do not redo finished work.",
      ),
      step("route", "残りの作業に合うプレイブックを選ぶ。", "Route what remains to the matching playbook."),
      step(
        "verify",
        "引き継いだ主張を、元の目標に照らして実物で確かめる。前任者の自己申告は証明にならない。",
        "Verify inherited claims against the original goal on the real artifact. A prior self-report is not proof.",
        "principle-prove-it-works",
      ),
    ],
  ),
  playbook(
    "pause-safely",
    text("安全な中断", "Pause safely"),
    text("後で再開できるように、途中の作業をきれいに止める。", "Suspend in-flight work so it can be resumed later."),
    [
      step(
        "boundary",
        "今の一手を終えるか取り消して、区切りの良い所で止まる。新しい作業は始めない。",
        "Finish the current step or back out of it, then stop. Start nothing new.",
      ),
      step(
        "reversible",
        "中断のために取り消せない操作をしない。まだ出していないPRやpushは行わない。",
        "Take no irreversible action to pause. Do not open a PR or push if you had not already.",
      ),
      step("durable", "未コミットの変更を、wip:で始まる1つのコミットに残す。", "Save uncommitted edits in one clear wip: commit."),
      step(
        "note",
        "目的、進み具合、次の一手、注意点を、会話の外に書き残す。",
        "Write the intent, progress, next step and gotchas somewhere outside the conversation.",
        "show-me-your-work",
      ),
    ],
  ),
  playbook(
    "multi-phase-plan",
    text("複数段階の計画", "Multi-phase plan"),
    text("複数の段階やPRにまたがる作業を計画する。実装はしない。", "Plan work that spans phases or PRs, without implementing it."),
    [
      step(
        "needed",
        "計画が必要か確かめる。1〜2ファイルの明らかな変更なら、そう伝えて止まる。",
        "Check that a plan is needed. For an obvious change to one or two files, say so and stop.",
      ),
      step(
        "questions",
        "未解決の問いは、書く前に試作で決める。人に尋ねるのは、試しても決まらない好みの判断だけにする。",
        "Settle open questions by prototype first. Ask only about preferences no run can settle.",
      ),
      step(
        "write",
        "変更内容、マージ順、依存関係を書き、PRごとに、編集するファイル、期待する結果、検証方法を示す。",
        "Write what changes, the landing order and the dependencies, then each PR's files, expected result and verification.",
        "principle-sequence-verifiable-units",
      ),
      step(
        "evidence",
        "PRごとに、単体、実物、性能の確認を合格条件付きで用意する。テストだけでは足りない。",
        "Give each PR unit, live and perf checks with pass conditions. Tests alone are not enough.",
      ),
      step(
        "handback",
        "計画の場所を伝えて止まる。明示的な開始の指示があるまで実行しない。",
        "Hand back the plan's path and stop. Execution waits for an explicit go.",
      ),
    ],
  ),
  playbook(
    "worktree-cleanup",
    text("worktreeの整理", "Worktree cleanup"),
    text("使い終わったworktreeとシミュレーターを安全に消し、容量を空ける。", "Reclaim disk by safely removing finished worktrees and simulators."),
    [
      step(
        "audit",
        "空き容量を記録し、git worktree listをもとに、各worktreeの状態を調べる。",
        "Record free space, then audit every worktree that git worktree list reports.",
        "principle-build-the-lever",
      ),
      step(
        "active",
        "使用中や固定した会話と照らし合わせる。調査結果の「安全」は許可ではない。",
        "Cross-check against active and pinned chats. A tool calling a worktree safe is not permission.",
        "principle-prove-it-works",
      ),
      step(
        "usage",
        "少しでも疑わしいものは、会話の記録を読んで使用中でないことを確かめる。",
        "For anything in doubt, read the transcripts to confirm that it is not in use.",
        "principle-guard-the-context-window",
      ),
      step(
        "uncommitted",
        "未コミットの変更があれば差分を見せ、消してよいか判断を得る。",
        "If there are uncommitted edits, show the diff and get a decision first.",
      ),
      step(
        "prune",
        "許可を得て、確認の済んだものだけを消す。空き容量と一覧を見直す。",
        "With permission, remove only the confirmed set, then check free space and list the worktrees again.",
      ),
      step(
        "others",
        "必要なら、使わないシミュレーターやキャッシュも整理する。残すよう言われたものは消さない。",
        "If needed, clear unused simulators and caches too, except any the user asked to keep.",
      ),
    ],
  ),
  playbook(
    "opening-a-pr",
    text("PRを開く", "Opening a PR"),
    text("小さなコミットと簡潔な説明で、レビューできるPRを出す。", "Open a review-ready PR from small commits and a short briefing."),
    [
      step(
        "isolate",
        "trunkから分けたworktreeで作業し、無関係な変更を混ぜない。",
        "Work in a worktree off trunk, and keep unrelated changes out.",
      ),
      step(
        "clean",
        "差分から無駄なコードと不要なコメントを取り除く。",
        "Strip slop and needless comments from the diff.",
        "no-comments",
      ),
      step(
        "commits",
        "それぞれ単独で取り込める、小さなコミットに整理する。",
        "Rebase into small commits that could each land.",
        "principle-sequence-verifiable-units",
      ),
      step(
        "describe",
        "題名を type(scope): subject の形にする。本文は40行未満で、理由、変更、範囲、得失、影響範囲、検証を順に書く。",
        "Title it type(scope): subject. Keep the body under 40 lines: why, what changed, scope, tradeoffs, blast radius, verification.",
        "technical-writing",
        "blast-radius",
      ),
      step(
        "open",
        "明示的な許可を得て、下書きではなくレビューできる状態で開く。",
        "With explicit permission, open it ready for review, not as a draft.",
      ),
    ],
  ),
];

export const PRINCIPLES = [
  principle("laziness-protocol", "core", "削除と、問題を解く最小の変更を優先する。", "Prefer deletion and the smallest change that solves the problem."),
  principle("foundational-thinking", "core", "処理を書く前に、中心となる型とデータ構造を決める。", "Settle the core types and data structures before writing logic."),
  principle("redesign-from-first-principles", "core", "新しい要件を後付けせず、最初からあったものとして設計し直す。", "Redesign as if the new requirement had been there from day one."),
  principle("attack-the-premise", "core", "同じ前提の修正が2回失敗したら、次を書く前に前提そのものを試す。", "When two fixes that share a premise fail, test the premise before writing a third."),
  principle("subtract-before-you-add", "core", "不要なものを先に取り除き、単純になった土台に加える。", "Remove dead weight first, then build on the simpler base."),
  principle("minimize-reader-load", "core", "読み手がたどる層と、覚えておく状態を減らす。", "Cut the layers and hidden state a reader has to hold."),
  principle("outcome-oriented-execution", "core", "計画した移行では目標の構造へ直行し、使い捨ての互換コードを残さない。", "In planned migrations, converge on the target and keep no throwaway compatibility code."),
  principle("experience-first", "core", "実装の都合より、使う人の体験を優先する。", "Choose the user's experience over implementation convenience."),
  principle("exhaust-the-design-space", "core", "前例のない設計では、決める前に2〜3案を試作して比べる。", "With no precedent, prototype two or three options before you commit."),
  principle("build-the-lever", "core", "手作業の代わりに、作業や証明を行う道具を作る。", "Build the tool that does or proves the work instead of doing it by hand."),
  principle("model-the-domain", "architecture", "散らばった条件分岐を、状態機械や表などの構造に置き換える。", "Replace scattered conditionals with a structure such as a state machine or table."),
  principle("boundary-discipline", "architecture", "検証は外部との境界に集め、内側の型を信頼する。", "Validate at system boundaries and trust internal types."),
  principle("type-system-discipline", "architecture", "不正な状態を型で表せないようにする。", "Make illegal states unrepresentable in types."),
  principle("make-operations-idempotent", "architecture", "途中で止まって再実行しても、同じ状態に行き着くようにする。", "Reach the same end state however often a run is interrupted and retried."),
  principle("migrate-callers-then-delete-legacy-apis", "architecture", "呼び出し元の移行と古いAPIの削除を、同時に行う。", "Migrate the callers and delete the old API in one wave."),
  principle("separate-before-serializing-shared-state", "architecture", "同時に書き込む状態は、順番待ちにする前に分ける。", "Split state that concurrent actors write before you serialize access to it."),
  principle("prove-it-works", "verification", "完了と言う前に、代用の指標ではなく実物で確かめる。", "Verify the real artifact, not a proxy, before you call it done."),
  principle("fix-root-causes", "verification", "症状を、最初におかしくなった場所までたどって直す。", "Trace a symptom to the first place that went wrong and fix it there."),
  principle("sequence-verifiable-units", "verification", "作業を小さく分け、1つずつ確かめてから次へ進む。", "Split work into small units and check each before the next."),
  principle("test-behavior-not-implementation", "verification", "内部の作りではなく、利用者に見える動作をテストする。", "Test what users can observe, not how the code is built."),
  principle("explain-the-number", "verification", "測定値を信じる前に、何が値を決めているかを突き止める。", "Find what limits a number before you trust it."),
  principle("guard-the-context-window", "delegation", "大量の情報は別のエージェントに任せ、手元には要約だけを置く。", "Send bulk to subagents and keep only summaries."),
  principle("never-block-on-the-human", "delegation", "取り消せる作業は進めて結果を見せ、確認は取り消せない操作に絞る。", "Proceed on reversible work and save questions for what cannot be undone."),
  principle("encode-lessons-in-structure", "meta", "同じ指示を二度書いたら、lintやスクリプトなどの仕組みにする。", "When you write an instruction twice, turn it into a lint, check or script."),
];

export const SKILLS = [
  skill("poteto-mode", "依頼に合うプレイブックを選び、ほかのスキルを使って進める入口。", "The entry point: matches the task to a playbook and runs the other skills."),
  skill("poteto-help", "どのスキル、プレイブック、原則が合うかを案内する。", "Helps you pick the skill, playbook or principle that fits."),
  skill("in-your-own-words", "目的と問題をエージェント自身の言葉で言い直す。", "Has the agent restate your goal and the problem."),
  skill("sharpen", "依頼文を、範囲を広げずに深くする。", "Makes a prompt deeper without making it bigger."),
  skill("reframe", "作りたいものを表す専門用語を示し、説明を書き直す。", "Teaches the expert words for what you are building and rewrites your description."),
  skill("how", "部分ごとの仕組みを説明する。", "Explains how a subsystem works."),
  skill("why", "なぜそう作られたかを、履歴と議論から答える。", "Answers why something was built this way from its history and discussions."),
  skill("recall", "過去の会話と記録から、最近の作業状況を組み立て直す。", "Rebuilds your recent context from chat history and the shared record."),
  skill("ketchup", "前回の発言以降の変化と、判断待ちの項目を伝える。", "Catches you up on what changed and what is waiting on you."),
  skill("ketchup-video", "ketchupの内容を、字幕付きの短い動画で伝える。", "Gives the ketchup catch-up as a short subtitled video."),
  skill("blast-radius", "変更がほかの何を壊しうるかを調べ、安全だという根拠を実行して確かめる。", "Finds what else a change could break and proves by running code why it is safe."),
  skill("architect", "コードの前に、型、関数の形、モジュール構成を決める。", "Settles types, signatures and module structure before code."),
  skill("arena", "同じ課題に複数の候補を競わせ、良い部分を組み合わせる。", "Runs parallel attempts at one task and combines the best parts."),
  skill("swarm", "作業を分けて並行に進め、1つの報告にまとめる。", "Fans work out to parallel workers and returns one report."),
  skill("interrogate", "複数の反証役が変更を壊しにかかり、実行で示せた問題だけを残す。", "Adversaries try to break a change, and only findings a run proves survive."),
  skill("automate-me", "過去の作業から、自分専用のモードのスキルを作る。", "Drafts your own mode skill from how you have worked."),
  skill("make-bot-ui", "ボタンでボットを起動するページを作る。", "Builds a page whose buttons wake a bot."),
  skill("setup-pstack", "役割ごとに使うモデルと推論の量を設定する。", "Sets the model and reasoning budget for each role."),
  skill("reflect", "会話から長く役立つ学びを取り出し、既存スキルへの修正案にする。", "Turns durable lessons from a session into proposed skill edits."),
  skill("correct", "繰り返される誤りを見つけ、構造、型、lint、テストの順で起こせなくする。", "Finds repeated mistakes and prevents them with architecture, types, lint, then tests."),
  skill("no-prose", "エージェント向けの文章を減らし、強制できる規則を仕組みに置き換える。", "Cuts agent-facing prose and replaces enforceable rules with checks."),
  skill("teach", "変更や仕組みを、理解できるまで平易に説明する。", "Explains a change or subsystem until you understand it."),
  skill("tdd", "失敗するテストを先に書き、その後で直す。", "Writes the failing test first, then the fix."),
  skill("benchmark-checklist", "報告や判断の前に、性能の測定値を点検する。", "Vets a performance number before you report or act on it."),
  skill("no-comments", "レビュー前に、不要なコメントを取り除く。", "Strips needless comments before review."),
  skill("typescript-best-practices", "TypeScriptを読み書きするときの指針。", "Guidance for reading and editing TypeScript."),
  skill("figure-it-out", "合うプレイブックがない作業のために、検証できる手順を設計する。", "Designs an auditable playbook when no bundled one fits."),
  skill("show-me-your-work", "判断を1行ずつ記録し、後から確認できるようにする。", "Keeps a reviewable log with one row per decision."),
  skill("create-verification-skill", "アプリの動作を利用者と同じ操作で確かめる、専用スキルを作る。", "Generates a project skill that verifies the app the way a user drives it."),
  skill("maintain-verification-skill", "検証スキルと機能の一覧を、今のアプリに合わせて直す。", "Keeps a verification skill and its feature map true to the app."),
  skill("create-formal-verification-skill", "テストが届きにくい性質を形式検証し、再確認用のスキルを作る。", "Formally verifies a property tests cannot reach and generates a skill to recheck it."),
  skill("maintain-formal-verification-skill", "コードの変更に合わせて形式検証を更新し、失敗が検証のずれかバグかを示す。", "Updates formal verification after code changes and tells drift from bugs."),
  skill("statechart", "TLA+のモデルやLean 4の証明を検査し、図にして問題への最短経路を示す。", "Checks a TLA+ model or Lean 4 proof, draws it and shows the shortest path to each problem."),
  skill("unslop", "文章からAIらしい言い回しを取り除く。", "Removes AI tells from writing."),
  skill("bro", "直前の発言を、専門用語なしで言い直す。", "Restates the last message without jargon."),
  skill("technical-writing", "文書、PRの説明、コミットメッセージの書き方の基準。", "A standard for docs, PR descriptions and commit messages."),
];
