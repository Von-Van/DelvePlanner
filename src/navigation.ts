/**
 * Where things live: the sidebar's places (Assistant, Tasks, Planner, Assistant check, Settings),
 * the views inside them, and where each number shortcut goes.
 */
import type { PlanTab } from "./PlanView";
import type { SectionShortcut } from "./shortcuts";

/** The tabs of the Settings page. */
export type SettingsTab = "app" | "calendars" | "knowledge";

export type View =
  | { kind: "assistant" }
  | { kind: "tasks" }
  | { kind: "inbox" }
  | { kind: "settings"; tab: SettingsTab }
  | { kind: "evaluation" }
  | { kind: "today" }
  | { kind: "week" }
  | { kind: "plan-week" }
  | { kind: "plan-today" }
  | { kind: "plans"; archived: boolean }
  | { kind: "plan"; planId: string; tab: PlanTab }
  | { kind: "people" };

/** The sidebar's places: every view belongs to one of them. */
export type Area = "assistant" | "tasks" | "planner" | "check" | "settings";

export function areaOf(view: View): Area {
  switch (view.kind) {
    case "assistant":
      return "assistant";
    case "tasks":
    case "inbox":
      return "tasks";
    case "today":
    case "week":
    case "plan-today":
    case "plan-week":
    case "plans":
    case "plan":
    case "people":
      return "planner";
    case "evaluation":
      return "check";
    case "settings":
      return "settings";
  }
}

/** Where a number shortcut or a main rail link goes. */
export function sectionView(
  section: SectionShortcut,
  scheduleView: "today" | "week",
): View {
  switch (section) {
    case "assistant":
      return { kind: "assistant" };
    case "schedule":
      return { kind: scheduleView };
    case "projects":
      return { kind: "plans", archived: false };
    case "people":
      return { kind: "people" };
    case "inbox":
      return { kind: "inbox" };
    case "calendars":
      return { kind: "settings", tab: "calendars" };
    case "knowledge":
      return { kind: "settings", tab: "knowledge" };
  }
}

export const calendarsView: View = { kind: "settings", tab: "calendars" };
