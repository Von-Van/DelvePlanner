# Data model and storage

Delve Planner keeps everything on the device. Planner records live in one SQLite database, other apps' calendars live in a second one, and secrets live in the operating system's credential store. This document describes what each store holds, how records relate, and the rules that keep them consistent.

## Where data lives

| Store                                               | Location                                    | Holds                                                                                                                               | Exported | Backed up |
| --------------------------------------------------- | ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | -------- | --------- |
| `dayplan.sqlite3`                                   | App data directory                          | Plans, workstreams, milestones, tasks, events, people, inbox, time blocks, working hours, profile, assistant history                | Partly¹  | Yes       |
| `backups/dayplan-v<schema>-<time>-<reason>.sqlite3` | App data directory                          | Copies of the planner database taken before migrations, imports, and restores (newest five kept)                                    | —        | —         |
| `calendars.sqlite3`                                 | App data directory                          | Subscribed and connected calendars, accounts, cached occurrences, last fetched iCalendar document                                   | No       | No        |
| `ai-models/`                                        | App data directory                          | Models Delve Planner downloaded itself                                                                                              | No       | No        |
| `ai-runtime.json`                                   | App data directory                          | The chosen model, models that passed the format check, and the running model server's process ID                                    | No       | No        |
| `shortcuts.json`                                    | App data directory                          | The system-wide quick-capture shortcut, if one is recorded                                                                          | No       | No        |
| Keychain items                                      | macOS Keychain / Windows Credential Manager | Calendar links and OAuth refresh tokens, one item each                                                                              | No       | No        |
| `dayplan*.log`                                      | App log directory                           | Redacted event codes such as `app_started` (see [privacy](privacy.md#logs-and-diagnostics))                                         | No       | No        |
| `localStorage`                                      | The app's WebView storage                   | UI conveniences only: onboarding done, dismissed planning prompts, kept time blocks, week start, and the Today and Week plan filter | No       | No        |

¹ Exports include people, plans, workstreams, milestones, events, tasks, inbox items, and time blocks. Working hours, the planning profile, and the carry-forward history are device preferences and are left out, and so is [agent storage](#agent-storage).

The app data directory is Tauri's `app_data_dir` for the bundle identifier `com.vonvan.dayplan.desktop`: `~/Library/Application Support/com.vonvan.dayplan.desktop/` on macOS and `%APPDATA%\com.vonvan.dayplan.desktop\` on Windows. The identifier and the `dayplan` file names above date from before the app was renamed from DayPlan, and they stay as they are so existing installs keep their data. The planner database runs in WAL mode with foreign keys enforced.

Why two databases: calendar data has a different owner and lifecycle from planner data. Keeping the cache in its own file means backups, restores, and imports never touch it, removing a calendar deletes everything cached for it, and losing the file loses only cached copies — the planner never depends on it. See [calendar integration](calendar-integration.md#data-ownership).

## Planner records

```mermaid
erDiagram
  PLAN ||--o{ MILESTONE : "checkpoints"
  PLAN ||--o{ WORKSTREAM : "streams of work"
  PLAN |o--o{ TASK : "optional membership"
  PLAN |o--o{ SCHEDULE_EVENT : "optional membership"
  MILESTONE |o--o{ TASK : "optional"
  WORKSTREAM |o--o{ TASK : "optional, same plan"
  WORKSTREAM |o--o{ MILESTONE : "optional, same plan"
  WORKSTREAM |o--o{ SCHEDULE_EVENT : "optional, same plan"
  PERSON |o--o{ TASK : "owns"
  PERSON |o--o{ SCHEDULE_EVENT : "owns"
  TASK ||--o{ TASK_BLOCK : "reserved time"
  TASK ||--o{ TASK_MOVE : "carry-forward history"
  TASK ||--o{ TASK_DEPENDENCY : "waits on"

  INBOX_ITEM {
    uuid id PK
    string text
    string notes
    integer revision
    datetime created_at
    datetime updated_at
  }

  PLAN {
    uuid id PK
    string title
    string description
    string status "planning | active | on_hold | complete | cancelled"
    date start_date "nullable"
    date target_date "nullable"
    string color "nullable, fixed palette"
    boolean archived
    json links "titled http and https addresses, up to 20"
    integer revision
    datetime created_at
    datetime updated_at
  }

  WORKSTREAM {
    uuid id PK
    uuid plan_id FK
    string name "unique per plan, case-insensitive"
    string description
    integer sort_order
    integer revision
    datetime created_at
    datetime updated_at
  }

  PERSON {
    uuid id PK
    string display_name
    string role
    string email "nullable"
    string notes
    integer revision
    datetime created_at
    datetime updated_at
  }

  MILESTONE {
    uuid id PK
    uuid plan_id FK
    uuid workstream_id FK "nullable"
    string title
    string description
    date target_date "nullable"
    string status "pending | complete | skipped"
    integer sort_order
    integer revision
    datetime created_at
    datetime updated_at
  }

  TASK {
    uuid id PK
    string title
    string description
    uuid plan_id FK "nullable"
    uuid milestone_id FK "nullable, same plan"
    uuid workstream_id FK "nullable, same plan"
    uuid owner_id FK "nullable"
    date due_date "nullable"
    date scheduled_day "nullable"
    date planned_week "nullable, first day of the chosen week"
    integer estimated_minutes "nullable, 1-1440"
    string status "todo | in_progress | blocked | done"
    string priority "low | normal | high | critical"
    datetime completed_at "set only when done"
    json recurrence "nullable, only on an open task with a scheduled day"
    json checklist "up to 30 items of text and done"
    integer sort_order
    integer revision
    datetime created_at
    datetime updated_at
  }

  TASK_DEPENDENCY {
    uuid task_id FK "cascade"
    uuid depends_on_task_id FK "cascade, never the task itself"
    integer position
    datetime created_at
  }

  TASK_BLOCK {
    uuid id PK
    uuid task_id FK "cascade"
    datetime start_at_utc
    string time_zone
    integer duration_minutes "5-1440"
    integer revision
    datetime created_at
    datetime updated_at
  }

  TASK_MOVE {
    integer id PK
    uuid task_id FK "cascade"
    date from_day "nullable"
    date to_day "nullable"
    string kind "carried_forward | moved | released"
    datetime moved_at
  }

  SCHEDULE_EVENT {
    uuid id PK
    string title
    string notes
    datetime start_at_utc
    string time_zone
    integer duration_minutes
    integer reminder_minutes_before "nullable, 0-10080"
    string reminder_status
    uuid notification_id "nullable, unique"
    string reminder_last_error "nullable"
    uuid plan_id FK "nullable"
    uuid workstream_id FK "nullable, same plan"
    uuid owner_id FK "nullable"
    string location
    integer revision
    datetime created_at
    datetime updated_at
  }

  WORKING_HOURS {
    integer id PK "always 1"
    string days "ISO weekdays, such as 1,2,3,4,5"
    integer start_minute
    integer end_minute
    integer revision
    datetime updated_at
  }

  PLANNING_PROFILE {
    integer id PK "always 1"
    integer preferred_start_minute "nullable"
    integer preferred_end_minute "nullable"
    integer max_planned_minutes "nullable"
    integer focus_minutes "nullable"
    integer break_minutes "nullable"
    string no_work_days
    string energy "nullable"
    string muted_observations
    integer revision
    datetime updated_at
  }
```

The Rust definitions are in [`src-tauri/src/model.rs`](../src-tauri/src/model.rs); the tables are created and migrated in [`src-tauri/src/db.rs`](../src-tauri/src/db.rs) and the modules under [`src-tauri/src/db/`](../src-tauri/src/db/). The renderer parses every record it receives with the strict Zod schemas in [`src/api.ts`](../src/api.ts).

### Plans, milestones, and workstreams

- A **plan** is a long-range container and may exist without dates. Items without a plan stay fully valid, so Delve Planner still works as a plain day planner. A plan can keep up to 20 titled links, each an `http` or `https` address that Rust opens in the browser by its position, so the renderer never hands an address to the system.
- **Templates** (Event, Trip, Move, Research or school project, Job search, Personal project) are defined in Rust and create a plan with a few starting workstreams in one transaction. **Duplicating** a plan copies its workstreams, milestones (as pending), and open tasks (as to-do, with checklists unticked and waits between copied tasks kept) into a new plan, moving every date by the same number of days; finished tasks, events, and time blocks stay with the original.
- A **milestone** is a checkpoint rather than work. Only user decisions (`pending`, `complete`, `skipped`) are stored; "upcoming" and "overdue" are derived from dates. Deleting a milestone keeps its tasks in the plan.
- A **workstream** is a named stream of work inside one plan, such as Production or Sponsors, with progress derived from its tasks.
- **Archiving** is the normal way to put a plan away: it hides the plan from navigation and keeps everything. A plan must be archived before it can be deleted. Deletion runs in one transaction and is previewed in the confirmation: the plan's workstreams, milestones, and tasks with no week, scheduled day, or due date are deleted, while its other tasks and all of its events stay on the calendar without a plan or workstream (their revisions advance). Owners stay assigned.

### Tasks and the Plan → Week → Today horizons

A **task** is work that needs doing, kept separate from a **schedule event** (a block of time). One task record moves between horizons; nothing is copied.

| State     | Field           | Meaning                                           |
| --------- | --------------- | ------------------------------------------------- |
| In a plan | `plan_id`       | Part of the plan's backlog                        |
| This week | `planned_week`  | Chosen for a week, with no day yet                |
| Scheduled | `scheduled_day` | To be worked on that day                          |
| Due       | `due_date`      | A deadline only; it never implies a week or a day |

- A task must have at least one of a plan, week, scheduled day, or due date, so it always appears somewhere. The rule is enforced in Rust ([`db/planning.rs`](../src-tauri/src/db/planning.rs), [`db/proposals.rs`](../src-tauri/src/db/proposals.rs)) and mirrored by `taskHasHome` in [`src/planning.ts`](../src/planning.ts).
- `planned_week` holds the first day of the chosen week and is matched by range, so a changed week start never orphans a choice.
- A task's milestone and workstream must belong to the task's plan.
- Every move between a plan, a week, and a day changes the same record, and a batch of moves applies in one revision-checked transaction. Nothing is rescheduled automatically; unfinished work from earlier days is offered for an explicit move.
- **Repeating tasks.** A repeat rule (daily, weekdays, weekly on chosen days, or monthly on a day, every 1–99 days, weeks, or months) lives on the task's one open occurrence, which needs a scheduled day. Marking it done creates the next occurrence — on the first rule date after both its day and today — in the same transaction, and moves the rule onto it, so finishing the same task twice can't create two. Skipping moves the open occurrence to its next date instead. A missed occurrence stays where it is, with unfinished work.
- **Checklists** are steps stored on the task itself, not tasks of their own.
- **Waits.** A task can wait on up to ten other tasks through `task_dependencies`. A wait is a hint shown beside the task and never blocks anything; waits that would form a cycle are refused, and deleting either task removes the link.
- **Carry-forward history.** When a task moves off a day it was already on, a `task_moves` row records the task's ID, the two days, the kind of move, and the moment. No title, notes, or other content is copied. Rows are removed with their task, cleared by **Forget the history behind these**, and — because importing replaces all tasks — cleared by an import. The history started empty in v0.3.5.

### Events, reminders, and time blocks

- **Schedule events** store their start in UTC alongside the IANA time zone they were created in, plus a duration. Day queries include events that overlap the selected day, not only those that start in it.
- **Reminders.** An event can have one reminder from its start time to seven days before. The offset, delivery status, an internal notification ID, and the last delivery error are columns on the event itself, written in the same transaction as the event: together they form a transactional outbox that a background worker reconciles and delivers (see [architecture](architecture.md#reminders)). Imports generate new notification IDs.
- A **time block** reserves time for a task, apart from events. A task can have several; moving or removing a block never changes the task, deleting the task deletes its blocks, and a finished task can't take a new one.

### People and the inbox

- A **person** is a local label for whoever owns a task or event — never an account. Deleting a person or workstream keeps their work and clears the link, advancing revisions.
- An **inbox item** is a capture with no plan, date, or priority. Converting it creates a task, plan, or event and removes the item in one transaction.

### Device preferences

- **Working hours** are one revision-checked record of working days and hours (Monday–Friday, 09:00–17:00 by default).
- The **planning profile** is one record whose fields all start empty: preferred hours, the most work to plan into a day, focus-block and break lengths, days off, and when demanding work suits the user, plus which observations are switched off. A day marked off holds no working time. The profile is used by capacity; the AI planner sees its days off and daily limit only inside the spare-time numbers it gets when asked to choose a day (see [AI](ai.md#what-the-model-sees)).
- The **quick-capture shortcut** and, in the WebView's storage, the **week start** and the Today and Week **plan filter** are kept per device and never exported.
- Observations (**What it noticed** on What Delve Planner knows) are computed from these records each time they are requested and are never stored. None is shown until at least five records support it. Blocked time counts on the local day it started, in the zone it was made in.

## Agent storage

The assistant's own records sit in the planner database next to planner data, but they are not planner data: exports leave them out, imports leave them alone, and every record can be deleted. The model never writes any of them; the app records them as the assistant works. Tables come from [`db/agent.rs`](../src-tauri/src/db/agent.rs) (schema 9), [`db/conversation.rs`](../src-tauri/src/db/conversation.rs) (schema 11), [`db/heads_up.rs`](../src-tauri/src/db/heads_up.rs) (schemas 12 and 14), and [`db/feedback.rs`](../src-tauri/src/db/feedback.rs) (schema 13).

```mermaid
erDiagram
  EXPERIMENT_RUN ||--o{ AGENT_RUN : "benchmark cases"
  AGENT_RUN ||--o{ AGENT_STEP : "trace"
  AGENT_RUN ||--o{ AGENT_ACTION_DRAFT : "proposes"
  AGENT_ACTION_DRAFT ||--o| AGENT_ACTION_RESULT : "what happened"
  AGENT_THREAD ||--o{ AGENT_MESSAGE : "in order"
  AGENT_MESSAGE }o--o| AGENT_RUN : "answered by"
  AGENT_RUN ||--o{ AGENT_FEEDBACK : "what the person thought"
```

| Table                 | One row is                                                                                                                                                                                                                                     |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `experiment_run`      | One benchmark or regression run: benchmark version, config hash, model and digest, runtime, hardware, split, and where the full result files are                                                                                               |
| `agent_run`           | One attempt at one request, either live in the Assistant or one benchmark case: model, budget, usage, final status, and for benchmark cases whether it passed or broke a safety rule                                                           |
| `agent_step`          | One step of a run's trace (`seq`, `kind`, `at`, `durationMs`, a short summary, and capped `data`), in the shared trace shape                                                                                                                   |
| `agent_action_draft`  | A change the assistant proposed: exactly one planner operation with its target revision and a digest of the payload. It is `pending` until the person approves, rejects, or it expires or goes stale                                           |
| `agent_action_result` | What happened when an approved draft was carried out by the planner's own code: `applied`, `failed`, or `stale`                                                                                                                                |
| `agent_thread`        | One conversation in the Assistant: its title (taken from the first message unless the person renames it) and when it was last used                                                                                                             |
| `agent_message`       | One message in a conversation, from the person or the assistant, numbered in order. An assistant message can point at the run that produced it and says how that run ended                                                                     |
| `agent_suggestion`    | One [heads-up](delveagent/heads-ups.md) the assistant brought up: what kind, its wording and facts, what it is about, the request its action sends, a dedupe key, and whether it is showing, snoozed, dismissed, acted on, cleared, or expired |
| `heads_up_settings`   | One record: whether heads-ups are on, and whether urgent ones may send a system notification                                                                                                                                                   |
| `heads_up_muted_kind` | Kinds of heads-up the person stopped (from **Dismiss…** or Settings); what the rules find of them is never stored                                                                                                                              |
| `agent_feedback`      | "Helpful" or "not helpful because …" on one assistant reply (the whole answer or one proposed change) or on a dismissed heads-up, and whether the lesson was kept: `pending`, `this_time`, or `lasting` (with the memory it became)            |

- **Retention.** The newest 500 live runs are kept; older finished runs are forgotten. A message whose run was forgotten keeps its text and loses only the link. Benchmark runs are kept until their experiment is deleted. Conversations are kept until the person deletes them.
- **Deleting.** Deleting a conversation deletes its messages and the runs it started, with their traces, drafts, and results, so nothing typed in it is left behind. **Clear agent history** removes every conversation, run, and experiment.
- **What the assistant sees of a conversation.** Never the whole thing. Each request carries the most recent turns (at most 20) and a short digest of older ones, built from the stored messages without a model call. A turn that drafted changes notes whether the person approved them and they were applied, so a follow-up such as "move it 30 minutes later" starts from the approved time. Once that turn's run has been forgotten, it says the outcome is no longer recorded rather than guess.
- **Feedback.** Feedback never changes later runs by itself. A correction with a reason is offered back as a lesson in the person's words: "just this once" keeps it in that conversation only (the reply's note carries it, so a retry there sees it), and "remember for next time" stores it through the memory layer as something the person stated, which `get_preferences` then lists under `rememberedPreferences`. Deleting that memory also erases the reason on the feedback row. Feedback goes with its run.
- **History as a tool.** `get_recent_actions` reads decided drafts, newest first: what was asked, the operation, the target's id and current title, the changed fields, and the outcome. It leaves out record revisions (a new change has to read the record again) and descriptions and notes unless the privacy setting allows them.
- **Sizes.** Goals are capped at 2,000 characters, messages at 8,000, step data at 16 KB, and payloads at 64 KB, so full prompts and model responses don't end up stored by accident.

## Consistency rules

- **Revisions.** Every mutable record carries a `revision`. Updates and deletes name the revision they were based on and fail with a conflict if the record has changed since, so a stale manual edit or AI proposal can't overwrite newer data. Background calendar bookkeeping never bumps a calendar's revision.
- **Transactions.** Multi-record changes — plan deletion, inbox conversion, batched task moves, AI proposals, imports — run in one transaction and leave no partial state on failure.
- **Time.** Times are persisted in UTC with their IANA zone. A local time that a daylight saving change skips or repeats is never silently normalized: the UI and the AI planner ask which time was meant.
- **Validation lives in Rust.** Lengths, ranges, statuses, and cross-record links are checked in the repository layer; the renderer's Zod schemas guard the other direction, rejecting unexpected response shapes.

## Schema versions and migrations

The planner database schema is version 14 (`CURRENT_SCHEMA_VERSION` in [`db.rs`](../src-tauri/src/db.rs), stored in SQLite's `user_version`). Opening an older database checkpoints it, copies it to `backups/`, and migrates it in one transaction; a newer, unknown version is refused rather than guessed at. Each step is covered by a test that migrates a database from the previous shape.

| Schema | Adds                                                                                                                                                           |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1      | Events and day-bound daily tasks                                                                                                                               |
| 2      | The reminder outbox columns on events                                                                                                                          |
| 3      | `plans` and `milestones`; events gain `plan_id`; every day-bound task moves into the general `tasks` table with `scheduled_day` set and a `done`/`todo` status |
| 4      | `people` and `workstreams`, owner and workstream links, event locations                                                                                        |
| 5      | `inbox_items`, and each task's `planned_week` and `estimated_minutes`                                                                                          |
| 6      | `task_blocks` and the `working_hours` record                                                                                                                   |
| 7      | The `planning_profile` record and the empty `task_moves` history                                                                                               |
| 8      | Each task's `recurrence` and `checklist`, the `task_dependencies` table, and each plan's `links`                                                               |
| 9      | [Agent storage](#agent-storage): `experiment_run`, `agent_run`, `agent_step`, `agent_action_draft`, and `agent_action_result`                                  |
| 10     | Assistant memory: `agent_memory`, `memory_settings`, and `memory_project_setting` (see [memory](delveagent/memory.md))                                         |
| 11     | Assistant conversations: `agent_thread` and `agent_message`                                                                                                    |
| 12     | Heads-ups: `agent_suggestion` and `heads_up_settings` (see [heads-ups](delveagent/heads-ups.md))                                                               |
| 13     | Feedback on assistant replies: `agent_feedback`                                                                                                                |
| 14     | Stopped heads-up kinds: `heads_up_muted_kind`                                                                                                                  |

The calendar cache has its own, independent version (`STORE_VERSION` in [`calendar/store.rs`](../src-tauri/src/calendar/store.rs)).

## Export, import, backup, and restore

- **Export** writes a strict, versioned JSON file (format 7, which adds repeat rules, checklists, waits, and plan links). Formats 1–6 still import: older day tasks are upgraded the same way the migration upgrades them, and every cross-record link is checked before anything is replaced.
- **Import** parses and validates the whole file, shows a preview, and replaces planner data only after explicit confirmation — after taking a backup. Files over 50 MB, or with more than 100,000 records of any one kind, are refused. Calendars, working hours, and the planning profile are untouched.
- **Backups** are copies of the planner database taken before a migration, an import, or a restore. The newest five are kept.
- **Restore** checks a backup's integrity before swapping it in, and backs up the current database first.
- **Recovery.** A database that fails SQLite's integrity check at startup, or that a newer app version created, is left untouched: planner commands report the problem, and **Settings › App & recovery** lists the backups that can be restored.
- Application-level database encryption is not implemented; the files rely on OS account permissions and FileVault or BitLocker when enabled.
