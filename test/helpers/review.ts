import { review } from "../../src/review/review.js";
import { type Files, MemorySnapshot } from "./memory.js";

export function reviewFiles(base: Files, head: Files) {
  return review(new MemorySnapshot(base), new MemorySnapshot(head));
}
