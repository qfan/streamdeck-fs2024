/**
 * Prevents overlapping async `configure()` calls from leaking orphaned subscriptions.
 */
export class ConfigureGuard {
  private readonly generations = new Map<string, number>();

  public next(id: string): number {
    const gen = (this.generations.get(id) ?? 0) + 1;
    this.generations.set(id, gen);
    return gen;
  }

  public isCurrent(id: string, gen: number): boolean {
    return this.generations.get(id) === gen;
  }

  public invalidate(id: string): void {
    this.generations.delete(id);
  }
}
