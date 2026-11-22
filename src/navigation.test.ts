import { describe, expect, it } from "vitest";
import { areaOf, sectionView, View } from "./navigation";
import { sectionShortcutKey, sectionShortcuts } from "./shortcuts";
import { modelStatusLine } from "./modelStatus";
import type { OllamaStatus } from "./api";

describe("sidebar places", () => {
  it("puts every view under one of Assistant, Tasks, Planner, Assistant check or Settings", () => {
    const cases: [View, string][] = [
      [{ kind: "assistant" }, "assistant"],
      [{ kind: "tasks" }, "tasks"],
      [{ kind: "inbox" }, "tasks"],
      [{ kind: "today" }, "planner"],
      [{ kind: "week" }, "planner"],
      [{ kind: "plan-today" }, "planner"],
      [{ kind: "plan-week" }, "planner"],
      [{ kind: "plans", archived: false }, "planner"],
      [{ kind: "plans", archived: true }, "planner"],
      [{ kind: "plan", planId: "p1", tab: "overview" }, "planner"],
      [{ kind: "people" }, "planner"],
      [{ kind: "evaluation" }, "check"],
      [{ kind: "settings", tab: "app" }, "settings"],
      [{ kind: "settings", tab: "calendars" }, "settings"],
      [{ kind: "settings", tab: "knowledge" }, "settings"],
    ];
    for (const [view, area] of cases) expect(areaOf(view)).toBe(area);
  });

  it("keeps ⌘1 to ⌘7 on the places they opened before", () => {
    const opens = (key: string, scheduleView: "today" | "week" = "today") =>
      sectionView(sectionShortcuts[key], scheduleView);
    expect(opens("1")).toEqual({ kind: "assistant" });
    expect(opens("2")).toEqual({ kind: "today" });
    expect(opens("2", "week")).toEqual({ kind: "week" });
    expect(opens("3")).toEqual({ kind: "plans", archived: false });
    expect(opens("4")).toEqual({ kind: "people" });
    expect(opens("5")).toEqual({ kind: "inbox" });
    expect(opens("6")).toEqual({ kind: "settings", tab: "calendars" });
    expect(opens("7")).toEqual({ kind: "settings", tab: "knowledge" });
    // Planner › People, Tasks › Inbox, and both Settings tabs, by area.
    expect(areaOf(opens("4"))).toBe("planner");
    expect(areaOf(opens("5"))).toBe("tasks");
    expect(areaOf(opens("6"))).toBe("settings");
    expect(sectionShortcutKey("schedule")).toBe("2");
  });
});

describe("model card", () => {
  const status = (overrides: Partial<OllamaStatus>): OllamaStatus =>
    ({
      phase: "model_ready",
      running: true,
      modelInstalled: true,
      modelName: "qwen3:8b",
      modelDigest: null,
      ollamaVersion: null,
      modelLicense: null,
      detail: "",
      download: null,
      storageBytes: null,
      ...overrides,
    }) as OllamaStatus;

  it("names the model and says whether it's ready", () => {
    expect(modelStatusLine(status({}))).toEqual({
      label: "qwen3:8b ready",
      tone: "ready",
    });
    // The runtime rests between answers; an installed model is still ready.
    expect(modelStatusLine(status({ phase: "stopped" })).label).toBe(
      "qwen3:8b ready",
    );
    expect(
      modelStatusLine(
        status({
          phase: "downloading",
          download: { completed: 1, total: 4, percent: 25, status: "" },
        }),
      ),
    ).toEqual({ label: "qwen3:8b downloading 25%", tone: "busy" });
    expect(modelStatusLine(status({ phase: "error" })).tone).toBe("problem");
    expect(modelStatusLine(status({ phase: "ready_without_model" })).tone).toBe(
      "attention",
    );
    expect(modelStatusLine(null)).toEqual({
      label: "qwen3:8b · checking",
      tone: "unknown",
    });
  });
});
