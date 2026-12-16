
/**
 * Should a sport change replace the session title with that sport's seed?
 *
 * Only when the field is blank, or still holds a seed we generated ourselves.
 * A title someone typed is their own name for their game, and it survives a
 * sport change: a suggestion fills a blank field, it does not edit a person.
 *
 * `isDerived` is injected because the seed-matching rule (a seed with any
 * weekday in its weekday slot) lives with the wizard that builds the seeds.
 */
export function shouldAdoptSportSeed(
  currentTitle: string,
  seeds: readonly string[],
  isDerived: (title: string, seed: string) => boolean,
): boolean {
  const current = (currentTitle ?? "").trim();
  if (current === "") return true;
  return seeds.some((seed) => isDerived(current, seed));
}
