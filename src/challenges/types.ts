import type { Ctx, Demo, Goal, LessonState } from "@/lessons/types";

/**
 * An open-ended task. The goals say what the finished thing has to do, never how, and none of them
 * stays ticked by itself: they all have to hold for one and the same bench and sketch.
 */
export interface Challenge {
  id: string;
  title: string;
  track: "circuits" | "arduino";
  difficulty: "Easy" | "Medium" | "Hard";
  /** One line for the list. */
  summary: string;
  /** What to make, in the markup `Rich` understands. */
  task: string;
  goals: Goal[];
  /** From a nudge to nearly the answer. */
  hints: string[];
  start: LessonState;
  solution: LessonState;
  /** How a person would try out the finished bench, for the tests. */
  demo: (d: Demo) => void;
  /** Shown once it works. */
  after: string | ((c: Ctx) => string);
}
