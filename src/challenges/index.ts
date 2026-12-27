import type { Lesson } from "@/lessons/types";
import { CHALLENGES } from "./content";
import type { Challenge } from "./types";

export { CHALLENGES };
export type { Challenge };

export const challengeById = (id: string): Challenge | undefined => CHALLENGES.find((c) => c.id === id);

/** A challenge as a lesson with a single step, so the bench can follow, check and save it in the same way. */
const asLesson = (c: Challenge): Lesson => ({
  id: c.id, title: c.title, track: c.track, level: c.difficulty === "Easy" ? "Beginner" : "Intermediate", minutes: 10, summary: c.summary, start: c.start, takeaways: [],
  steps: [{ title: c.title, body: c.task, goals: c.goals, hint: c.hints[0], after: c.after, solution: () => c.solution, demo: c.demo }],
});

export const CHALLENGE_LESSONS: Lesson[] = CHALLENGES.map(asLesson);
