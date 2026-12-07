// Springs sorted into groups that share no particle (decision 037), for the springs nobody sorted
// by hand: those of a soft body, and the ties. The GPU solves a whole group at once, so no two springs
// of a group may move the same particle. Each spring, in the order given, takes the first group
// where neither of its particles already is: fewer groups than that are possible, but it is fast
// and never wrong.

export class SpringGroups {
  /** The groups each particle is in. */
  private readonly taken = new Map<number, Set<number>>()

  /** The group of a spring between particles `a` and `b`: it is then counted in it. */
  take(a: number, b: number): number {
    let group = 0
    while (this.taken.get(a)?.has(group) || this.taken.get(b)?.has(group)) group++
    for (const end of [a, b]) {
      const groups = this.taken.get(end) ?? new Set<number>()
      groups.add(group)
      this.taken.set(end, groups)
    }
    return group
  }
}
