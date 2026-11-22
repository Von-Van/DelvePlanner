/** How the sidebar's model card reads: the model's name, a short state, and a colour for its dot. */
import type { OllamaStatus } from "./api";
import { TESTED_MODEL } from "./ModelPicker";

export type ModelTone = "ready" | "busy" | "attention" | "problem" | "unknown";

export function modelStatusLine(status: OllamaStatus | null): {
  label: string;
  tone: ModelTone;
} {
  const name = status?.modelName || TESTED_MODEL;
  if (!status) return { label: `${name} · checking`, tone: "unknown" };
  switch (status.phase) {
    case "model_ready":
      return { label: `${name} ready`, tone: "ready" };
    case "stopped":
      // The runtime rests between answers and starts again when asked.
      return status.modelInstalled
        ? { label: `${name} ready`, tone: "ready" }
        : { label: `${name} not downloaded`, tone: "attention" };
    case "starting":
      return { label: `${name} starting`, tone: "busy" };
    case "downloading": {
      const percent = status.download?.percent;
      return {
        label: `${name} downloading${percent != null ? ` ${percent}%` : ""}`,
        tone: "busy",
      };
    }
    case "ready_without_model":
      return { label: `${name} not downloaded`, tone: "attention" };
    case "update_required":
      return { label: `${name} needs an update`, tone: "attention" };
    case "unavailable":
    case "error":
      return { label: `${name} unavailable`, tone: "problem" };
  }
}
