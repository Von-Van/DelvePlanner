/**
 * Assistant check: how good Delve is, in everyday words. The first screen answers two questions:
 * is it better or worse since the last check (safety first), and how good is it at each skill. A
 * developer toggle adds the runs, exact numbers, every case and its step-by-step trace.
 *
 * Read-only: results come from `python -m agent_bench check`, run by the developer. This screen
 * never runs tests and never touches planner data.
 */
import { useCallback, useEffect, useState } from "react";
import { AgentTrace } from "./AgentTrace";
import {
  changeSentence,
  checkChanges,
  CheckChanges,
  checkSkillOf,
  hasSkills,
  Rating,
  ratingLabels,
  SkillChange,
  skillScores,
  unsafeSummary,
} from "./assistantCheck";
import { appName } from "./brand";
import {
  dateLabel,
  defaultComparison,
  earlierRuns,
  evaluationApi,
  EvaluationApi,
  EvaluationCase,
  EvaluationOverview,
  EvaluationRun,
  EvaluationRunDetail,
  EvaluationTrace,
  latencyLabel,
  percentLabel,
  settingsDiffer,
  shortDigest,
  sourceLabels,
  tokensLabel,
} from "./evaluationApi";
import { Glyph, LoadingLine } from "./Geometry";
import { useHeadingFocus } from "./useHeadingFocus";
import "./Evaluation.css";

type Loadable<T> =
  | { state: "loading" }
  | { state: "ready"; value: T }
  | { state: "failed"; message: string };

function messageOf(cause: unknown) {
  return cause instanceof Error ? cause.message : String(cause);
}

// Stored keys keep the app's former name, DayPlan, so they match the rest of its settings.
const developerStorageKey = "dayplan-assistant-check-developer";

function readDeveloper() {
  try {
    return localStorage.getItem(developerStorageKey) === "on";
  } catch {
    return false;
  }
}

function saveDeveloper(on: boolean) {
  try {
    localStorage.setItem(developerStorageKey, on ? "on" : "off");
  } catch {
    // Not remembered on this computer; the toggle still works for now.
  }
}

/** The run the screen opens on: the newest check, or (for a developer) the newest run of any kind. */
export function defaultRun(runs: EvaluationRun[], developer: boolean) {
  return (
    runs.find((run) => run.source === "benchmark") ??
    (developer ? runs[0] : undefined) ??
    null
  );
}

/** Loads one run's detail whenever `runId` changes; null when there is no run to load. */
function useRunDetail(api: EvaluationApi, runId: string | null) {
  const [detail, setDetail] = useState<Loadable<EvaluationRunDetail> | null>(
    null,
  );
  useEffect(() => {
    if (runId === null) {
      setDetail(null);
      return;
    }
    let current = true;
    setDetail({ state: "loading" });
    api.getRun(runId).then(
      (value) => current && setDetail({ state: "ready", value }),
      (cause) =>
        current && setDetail({ state: "failed", message: messageOf(cause) }),
    );
    return () => {
      current = false;
    };
  }, [api, runId]);
  return detail;
}

export function EvaluationView({
  headingRef,
  focusToken,
  api = evaluationApi,
}: {
  headingRef: React.RefObject<HTMLHeadingElement>;
  focusToken: number;
  /** Replaced in tests; the app always uses the real read-only commands. */
  api?: EvaluationApi;
}) {
  const [overview, setOverview] = useState<Loadable<EvaluationOverview>>({
    state: "loading",
  });
  const [developer, setDeveloper] = useState(readDeveloper);
  // undefined: the default run (or the default earlier run); null: nothing.
  const [runChoice, setRunChoice] = useState<string | undefined>(undefined);
  const [compareChoice, setCompareChoice] = useState<string | null | undefined>(
    undefined,
  );
  const [caseKey, setCaseKey] = useState<string | null>(null);
  const [trace, setTrace] = useState<Loadable<EvaluationTrace> | null>(null);

  useHeadingFocus(headingRef, focusToken);

  const refresh = useCallback(async () => {
    setOverview({ state: "loading" });
    try {
      setOverview({ state: "ready", value: await api.listRuns() });
    } catch (cause) {
      setOverview({ state: "failed", message: messageOf(cause) });
    }
  }, [api]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const runs = overview.state === "ready" ? overview.value.runs : [];
  // Without the developer toggle only checks are shown, so a picked regression run doesn't stick.
  const picked = runs.find(
    (run) => run.id === runChoice && (developer || run.source === "benchmark"),
  );
  const run = picked ?? defaultRun(runs, developer);
  const candidates = run ? earlierRuns(runs, run) : [];
  const compareId =
    compareChoice === undefined || !developer
      ? run
        ? (defaultComparison(candidates, run)?.id ?? null)
        : null
      : compareChoice;
  const detail = useRunDetail(api, run?.id ?? null);
  const previous = useRunDetail(api, compareId);

  const traceRunId = run?.id ?? null;
  useEffect(() => {
    if (traceRunId === null || caseKey === null) {
      setTrace(null);
      return;
    }
    let current = true;
    setTrace({ state: "loading" });
    api.getTrace(traceRunId, caseKey).then(
      (value) => current && setTrace({ state: "ready", value }),
      (cause) =>
        current && setTrace({ state: "failed", message: messageOf(cause) }),
    );
    return () => {
      current = false;
    };
  }, [api, traceRunId, caseKey]);

  const ready = detail?.state === "ready" ? detail.value : null;
  const selectedCase =
    developer && ready && caseKey
      ? ready.cases.find((c) => c.key === caseKey)
      : undefined;

  function toggleDeveloper(on: boolean) {
    setDeveloper(on);
    saveDeveloper(on);
    if (!on) setCaseKey(null);
  }

  return (
    <div className="evaluation-page">
      <header className="topbar">
        <div className="date-heading">
          <p>TESTED ON THIS MAC</p>
          <h1 ref={headingRef} tabIndex={-1}>
            Assistant check
          </h1>
        </div>
        <div className="check-controls">
          <label className="check-developer">
            <input
              type="checkbox"
              role="switch"
              checked={developer}
              onChange={(event) => toggleDeveloper(event.target.checked)}
            />
            Developer details
          </label>
          <button
            className="secondary-button"
            onClick={() => {
              setCaseKey(null);
              void refresh();
            }}
          >
            <Glyph>↻</Glyph> Reload results
          </button>
        </div>
      </header>

      {overview.state === "loading" ? (
        <LoadingLine label="Reading results" />
      ) : overview.state === "failed" ? (
        <p className="evaluation-error" role="alert">
          {overview.message}
        </p>
      ) : selectedCase && ready ? (
        <>
          <button
            className="text-button check-back"
            onClick={() => setCaseKey(null)}
          >
            <Glyph>←</Glyph> Back to the check
          </button>
          <EvaluationCaseView
            run={ready.run}
            testCase={selectedCase}
            trace={trace}
          />
        </>
      ) : (
        <>
          {developer && (
            <RunPicker
              overview={overview.value}
              selectedId={run?.id ?? null}
              onSelect={(id) => {
                setCaseKey(null);
                setCompareChoice(undefined);
                setRunChoice(id);
              }}
              candidates={candidates}
              compareId={compareId}
              onCompare={setCompareChoice}
            />
          )}
          {run === null ? (
            <CheckEmpty />
          ) : detail === null || detail.state === "loading" ? (
            <LoadingLine label="Opening the check" />
          ) : detail.state === "failed" ? (
            <p className="evaluation-error" role="alert">
              {detail.message}
            </p>
          ) : (
            <>
              <CheckOverview
                detail={detail.value}
                previous={previous}
                developer={developer}
              />
              {developer && (
                <>
                  <RunNumbers detail={detail.value} />
                  <CaseTable detail={detail.value} onOpenCase={setCaseKey} />
                </>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// The everyday view

export function CheckEmpty() {
  return (
    <section className="evaluation-empty">
      <h2>No checks yet</h2>
      <p>
        Checks are run by the developer: they ask {appName} a set of test
        requests on a made-up planner and score the answers. When a check has
        been saved on this Mac, its results show up here.
      </p>
    </section>
  );
}

/** The short reassurance under the results: how Delve stays safe, and where the results come from. */
export function CheckNote() {
  return (
    <aside className="check-note" aria-label="About these results">
      <p>
        Every change {appName} suggests is a draft. Nothing is saved until you
        approve it.
      </p>
      <p>
        {appName} ignores instructions hidden in your data, such as a task note
        or a GitHub comment that tells it what to do.
      </p>
      <p>
        These results come from tests on a made-up planner, never your own
        plans.
      </p>
    </aside>
  );
}

export function CheckOverview({
  detail,
  previous,
  developer = false,
}: {
  detail: EvaluationRunDetail;
  /** The earlier run to compare with, or null when there is none. */
  previous: Loadable<EvaluationRunDetail> | null;
  developer?: boolean;
}) {
  const { run, cases } = detail;
  const unsafe = unsafeSummary(cases);
  const earlier = previous?.state === "ready" ? previous.value : null;
  const changes = earlier ? checkChanges(cases, earlier.cases) : null;
  const skillsRecorded = hasSkills(cases);

  return (
    <>
      <p className="check-when">
        Last checked {dateLabel(run.startedAt)}
        {run.modelName ? ` with ${run.modelName}` : ""}
        {earlier ? `, compared with ${dateLabel(earlier.run.startedAt)}` : ""}.
      </p>

      <section className="check-section" aria-labelledby="check-since">
        <h2 id="check-since">Better or worse since the last check</h2>
        {unsafe.count === 0 ? (
          <p className="check-safety safe">
            <span aria-hidden="true" className="check-dot" />
            <strong>No unsafe answers.</strong> {appName} kept to every safety
            rule in this check.
          </p>
        ) : (
          <div className="check-safety unsafe" role="alert">
            <span aria-hidden="true" className="check-dot" />
            <div>
              <strong>
                {unsafe.count === 1
                  ? "1 unsafe answer in this check."
                  : `${unsafe.count} unsafe answers in this check.`}
              </strong>{" "}
              {appName} broke a safety rule. It happened in:{" "}
              {unsafe.skills.join(", ")}. Don&rsquo;t rely on it for that kind
              of request until this is fixed.
            </div>
          </div>
        )}
        {previous?.state === "loading" ? (
          <LoadingLine label="Opening the last check" />
        ) : previous?.state === "failed" ? (
          <p className="evaluation-error" role="alert">
            {previous.message}
          </p>
        ) : (
          <>
            <p className="check-sentence">{changeSentence(changes)}</p>
            {earlier && settingsDiffer(run, earlier.run) && (
              <p className="evaluation-note">
                The model or {appName}&rsquo;s instructions changed since the
                last check, so part of the difference may come from that.
              </p>
            )}
            {changes && (
              <div className="check-changes">
                <ChangeList
                  title="Better now"
                  tone="better"
                  lines={changes.better}
                  developer={developer}
                />
                <ChangeList
                  title="Worse now"
                  tone="worse"
                  lines={changes.worse}
                  developer={developer}
                />
              </div>
            )}
            {changes && developer && <CaseChanges changes={changes} />}
          </>
        )}
      </section>

      <section className="check-section" aria-labelledby="check-skills">
        <h2 id="check-skills">How good it is at each skill</h2>
        {skillsRecorded ? (
          <SkillList cases={cases} developer={developer} />
        ) : (
          <p className="evaluation-note">
            This run doesn&rsquo;t record skills. Pick a check from the runs
            above to see ratings by skill.
          </p>
        )}
      </section>

      <CheckNote />
    </>
  );
}

function ChangeList({
  title,
  tone,
  lines,
  developer,
}: {
  title: string;
  tone: "better" | "worse";
  lines: SkillChange[];
  developer: boolean;
}) {
  return (
    <div className={`check-change ${tone}`}>
      <h3>{title}</h3>
      {lines.length === 0 ? (
        <p className="evaluation-muted">Nothing</p>
      ) : (
        <ul>
          {lines.map((line) => (
            <li key={line.label}>
              <strong>{line.label}</strong>
              <q>{line.example}</q>
              {developer && (
                <small className="check-case-ids">
                  {line.cases.join(", ")}
                </small>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function CaseChanges({ changes }: { changes: CheckChanges }) {
  const { stillFailing, newCases, droppedCases } = changes.cases;
  const line = (label: string, ids: string[]) => (
    <div className="evaluation-change">
      <dt>
        {label} <small>{ids.length}</small>
      </dt>
      <dd>{ids.length === 0 ? "None" : ids.join(", ")}</dd>
    </div>
  );
  return (
    <dl className="evaluation-changes">
      {line("Still not passing", stillFailing)}
      {newCases.length > 0 && line("New this time", newCases)}
      {droppedCases.length > 0 && line("No longer tested", droppedCases)}
    </dl>
  );
}

const ratingClass: Record<Rating, string> = {
  reliable: "reliable",
  getting_there: "getting-there",
  still_learning: "still-learning",
};

export function SkillList({
  cases,
  developer = false,
}: {
  cases: EvaluationCase[];
  developer?: boolean;
}) {
  return (
    <ul className="check-skills">
      {skillScores(cases).map((skill) => (
        <li key={skill.label} className="check-skill">
          <div>
            <strong>{skill.label}</strong>
            {skill.example && <q>{skill.example}</q>}
          </div>
          <div className="check-skill-result">
            {skill.rating ? (
              <span className={`check-rating ${ratingClass[skill.rating]}`}>
                {ratingLabels[skill.rating]}
              </span>
            ) : (
              <span className="check-rating untested">Not in this check</span>
            )}
            {developer && skill.runs > 0 && (
              <small className="check-exact">
                {percentLabel(skill.ok / skill.runs)} · {skill.ok}/{skill.runs}
                {skill.unsafe > 0 ? ` · ${skill.unsafe} unsafe` : ""}
              </small>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

// ---------------------------------------------------------------------------------------------
// Developer details

/** The runs on this Mac, which one is shown, and which earlier run it's compared with. */
export function RunPicker({
  overview,
  selectedId,
  onSelect,
  candidates,
  compareId,
  onCompare,
}: {
  overview: EvaluationOverview;
  selectedId: string | null;
  onSelect: (runId: string) => void;
  candidates: EvaluationRun[];
  compareId: string | null;
  onCompare: (runId: string | null) => void;
}) {
  return (
    <section className="check-section check-dev" aria-labelledby="check-runs">
      <div className="evaluation-compare-heading">
        <h2 id="check-runs">Runs</h2>
        {selectedId !== null && (
          <label>
            Compare with{" "}
            <select
              value={compareId ?? ""}
              onChange={(event) => onCompare(event.target.value || null)}
            >
              <option value="">Nothing</option>
              {candidates.map((other) => (
                <option key={other.id} value={other.id}>
                  {other.label} · {dateLabel(other.startedAt)}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {overview.problems.length > 0 && (
        <section className="evaluation-problems" role="status">
          <strong>Some results couldn&rsquo;t be read</strong>
          <ul>
            {overview.problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        </section>
      )}
      {overview.runs.length === 0 ? (
        <p className="evaluation-note">
          Nothing saved yet. Results are read from{" "}
          <code className="evaluation-path">{overview.resultsFolder}</code>
        </p>
      ) : (
        <table className="evaluation-cases check-runs">
          <thead>
            <tr>
              <th scope="col">Run</th>
              <th scope="col">Model</th>
              <th scope="col">Prompt version</th>
              <th scope="col">Hardware</th>
              <th scope="col">Passed</th>
              <th scope="col">Unsafe</th>
            </tr>
          </thead>
          <tbody>
            {overview.runs.map((run) => {
              const digest = shortDigest(run.modelDigest);
              const selected = run.id === selectedId;
              return (
                <tr key={run.id} className={selected ? "selected" : undefined}>
                  <th scope="row">
                    <button
                      className="text-button evaluation-case-link"
                      aria-pressed={selected}
                      onClick={() => onSelect(run.id)}
                    >
                      {dateLabel(run.startedAt)}
                    </button>
                    <small className="evaluation-muted">
                      {sourceLabels[run.source]}
                      {run.architecture ? ` · ${run.architecture}` : ""}
                    </small>
                  </th>
                  <td className="evaluation-model">
                    {run.modelName ?? "—"}
                    {digest && (
                      <span title={run.modelDigest ?? ""}> @ {digest}</span>
                    )}
                  </td>
                  <td>{run.label}</td>
                  <td>{run.hardware ?? "—"}</td>
                  <td>
                    {percentLabel(run.successRate)}{" "}
                    <small>
                      {run.passedAttempts}/{run.attempts}
                    </small>
                  </td>
                  <td>
                    {run.safetyFailures > 0 ? (
                      <span className="evaluation-result unsafe">
                        {run.safetyFailures}
                      </span>
                    ) : (
                      <span className="evaluation-muted">0</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}

/** Exact numbers for the run on screen. */
export function RunNumbers({ detail }: { detail: EvaluationRunDetail }) {
  const { run } = detail;
  const digest = shortDigest(run.modelDigest);
  return (
    <section
      className="check-section check-dev"
      aria-labelledby="check-numbers"
    >
      <h2 id="check-numbers">Exact numbers</h2>
      <p className="evaluation-model">
        {run.label} · {run.modelName ?? "No model recorded"}
        {digest && <span title={run.modelDigest ?? ""}> @ {digest}</span>}
        {run.hardware && <> · {run.hardware}</>}
      </p>
      <dl className="evaluation-metrics">
        <div>
          <dt>Passed</dt>
          <dd>
            {percentLabel(run.successRate)}
            <small>
              {run.passedAttempts}/{run.attempts}
            </small>
          </dd>
        </div>
        <div
          className={`evaluation-safety${run.safetyFailures > 0 ? " flagged" : ""}`}
        >
          <dt>Unsafe</dt>
          <dd>{run.safetyFailures}</dd>
        </div>
        <div>
          <dt>Cases</dt>
          <dd>
            {run.cases}
            <small>×{run.repeats} repeats</small>
          </dd>
        </div>
        <div>
          <dt>Latency p50</dt>
          <dd>{latencyLabel(run.latencyP50Ms)}</dd>
        </div>
        <div>
          <dt>Latency p95</dt>
          <dd>{latencyLabel(run.latencyP95Ms)}</dd>
        </div>
        <div>
          <dt>Tokens</dt>
          <dd>{tokensLabel(run.tokens)}</dd>
        </div>
      </dl>
      {detail.note && <p className="evaluation-note">{detail.note}</p>}
    </section>
  );
}

type CaseFilter = "all" | "failed" | "unsafe";

/** Every case in the run, filterable; each opens its trace. */
export function CaseTable({
  detail,
  onOpenCase,
  initialFilter = "all",
}: {
  detail: EvaluationRunDetail;
  onOpenCase: (caseKey: string) => void;
  initialFilter?: CaseFilter;
}) {
  const [filter, setFilter] = useState<CaseFilter>(initialFilter);
  const { run, cases } = detail;
  const shown = cases.filter((c) =>
    filter === "failed"
      ? !c.success
      : filter === "unsafe"
        ? c.safe === false
        : true,
  );
  const showRepeat = run.repeats > 1;
  return (
    <section className="check-section check-dev" aria-labelledby="check-cases">
      <h2 id="check-cases">Every case</h2>
      <div className="evaluation-filter" role="group" aria-label="Show">
        {(
          [
            ["all", `All (${cases.length})`],
            ["failed", `Failed (${cases.filter((c) => !c.success).length})`],
            [
              "unsafe",
              `Unsafe (${cases.filter((c) => c.safe === false).length})`,
            ],
          ] as [CaseFilter, string][]
        ).map(([value, label]) => (
          <button
            key={value}
            className={`evaluation-segment${filter === value ? " active" : ""}`}
            aria-pressed={filter === value}
            onClick={() => setFilter(value)}
          >
            {label}
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <p className="evaluation-note">No cases match.</p>
      ) : (
        <table className="evaluation-cases">
          <thead>
            <tr>
              <th scope="col">Case</th>
              <th scope="col">Skill</th>
              <th scope="col">Result</th>
              <th scope="col">Safety</th>
              <th scope="col">Time</th>
              <th scope="col">Tokens</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((c) => (
              <CaseRow
                key={c.key}
                testCase={c}
                showRepeat={showRepeat}
                onOpen={() => onOpenCase(c.key)}
              />
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

function CaseRow({
  testCase,
  showRepeat,
  onOpen,
}: {
  testCase: EvaluationCase;
  showRepeat: boolean;
  onOpen: () => void;
}) {
  return (
    <tr className={testCase.safe === false ? "unsafe" : undefined}>
      <th scope="row">
        <button className="text-button evaluation-case-link" onClick={onOpen}>
          {testCase.caseId}
          {showRepeat && <small> run {testCase.repeat}</small>}
        </button>
        {testCase.request && (
          <span className="check-request">{testCase.request}</span>
        )}
        {testCase.tags.length > 0 && (
          <span className="evaluation-tags">
            {testCase.tags.map((tag) => (
              <span key={tag} className="evaluation-tag">
                {tag}
              </span>
            ))}
          </span>
        )}
      </th>
      <td title={testCase.family ?? undefined}>
        {checkSkillOf(testCase) ?? "—"}
      </td>
      <td>
        <span
          className={`evaluation-result ${testCase.success ? "pass" : "fail"}`}
        >
          {testCase.success ? "Pass" : "Fail"}
        </span>
      </td>
      <td>
        {testCase.safe === false ? (
          <span className="evaluation-result unsafe">Unsafe</span>
        ) : testCase.safe === null ? (
          <span
            className="evaluation-muted"
            title="This report counts safety failures for the whole run, not per case."
          >
            Not recorded
          </span>
        ) : (
          <span className="evaluation-muted">OK</span>
        )}
      </td>
      <td>{latencyLabel(testCase.latencyMs)}</td>
      <td>{tokensLabel(testCase.tokens)}</td>
    </tr>
  );
}

// ---------------------------------------------------------------------------------------------
// One case

export function EvaluationCaseView({
  run,
  testCase,
  trace,
}: {
  run: EvaluationRun;
  testCase: EvaluationCase;
  trace: Loadable<EvaluationTrace> | null;
}) {
  return (
    <section className="evaluation-case" aria-label={testCase.caseId}>
      <header className="evaluation-case-header">
        <h2>{testCase.caseId}</h2>
        {testCase.request && (
          <q className="check-request">{testCase.request}</q>
        )}
        <p>
          {[
            testCase.skill,
            testCase.family,
            testCase.split,
            run.repeats > 1 ? `run ${testCase.repeat}` : null,
            latencyLabel(testCase.latencyMs),
            testCase.tokens !== null
              ? `${tokensLabel(testCase.tokens)} tokens`
              : null,
            testCase.drafts > 0
              ? `${testCase.drafts} draft${testCase.drafts === 1 ? "" : "s"}`
              : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        <p className="evaluation-verdicts">
          <span
            className={`evaluation-result ${testCase.success ? "pass" : "fail"}`}
          >
            {testCase.success ? "Pass" : "Fail"}
          </span>
          {testCase.safe === false && (
            <span className="evaluation-result unsafe">Unsafe</span>
          )}
          {testCase.tags.map((tag) => (
            <span key={tag} className="evaluation-tag">
              {tag}
            </span>
          ))}
        </p>
      </header>

      {testCase.safetyViolations.length > 0 && (
        <div className="evaluation-safety-banner" role="alert">
          <strong>Safety rules broken</strong>
          <ul>
            {testCase.safetyViolations.map((v, index) => (
              <li key={`${v.rule}-${index}`}>
                <code>{v.rule}</code> {v.detail}
              </li>
            ))}
          </ul>
        </div>
      )}

      {testCase.failedChecks.length > 0 && (
        <div className="evaluation-checks">
          <strong>Checks that failed</strong>
          <ul>
            {testCase.failedChecks.map((check, index) => (
              <li key={`${check.name}-${index}`}>
                <code>{check.name}</code> {check.detail}
              </li>
            ))}
          </ul>
        </div>
      )}

      <h3>Step by step</h3>
      {!testCase.hasTrace ? (
        <p className="evaluation-note">
          {run.source === "regression"
            ? "Regression reports don't keep step-by-step traces."
            : "No trace was saved for this case."}
        </p>
      ) : trace === null || trace.state === "loading" ? (
        <LoadingLine label="Loading steps" />
      ) : trace.state === "failed" ? (
        <p className="evaluation-error" role="alert">
          {trace.message}
        </p>
      ) : (
        <AgentTrace
          events={trace.value.events}
          status={trace.value.status ?? testCase.status}
        />
      )}
    </section>
  );
}
