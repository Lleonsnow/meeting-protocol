export function pluralize(
  count: number,
  one: string,
  few: string,
  many: string,
) {
  const last = count % 10;
  const pair = count % 100;
  if (pair >= 11 && pair <= 14) return many;
  if (last === 1) return one;
  return last >= 2 && last <= 4 ? few : many;
}
