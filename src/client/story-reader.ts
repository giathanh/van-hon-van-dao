export type StoryInfo = { lesson?: { rank: number; name: string; goal: string; objective: string; detail: string }; awaitClaim?: boolean; chapter: number; total: number; current: string; objective: string; realm?: string; claimable?: boolean; daoAnh?: string[]; activeDaoAnh?: string };

/** A timer, an NPC and syncState can all refresh the same HUD while a reward is claimed. */
export class StoryReader {
  private generation = 0;

  reset() { this.generation++; }

  async read(token: string, apply: (info: StoryInfo) => void) {
    const generation = ++this.generation;
    try {
      const response = await fetch('/api/progression/story', { headers: { Authorization: 'Bearer ' + token } });
      if (!response.ok) return;
      const story = await response.json();
      if (generation === this.generation) apply(story);
    } catch { /* Keep the previous objective while offline. */ }
  }
}
