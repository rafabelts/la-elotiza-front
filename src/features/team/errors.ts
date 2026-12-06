import type { TeamFailure } from "./types";

export class TeamServiceError extends Error {
  constructor(public readonly failure: TeamFailure) { super(failure.message); }
}
