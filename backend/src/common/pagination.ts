export function pageParams(
  take?: number | string,
  skip?: number | string,
  fallbackTake = 20,
) {
  const parsedTake = Number(take);
  const parsedSkip = Number(skip);
  const size =
    Number.isFinite(parsedTake) && parsedTake > 0
      ? Math.min(Math.floor(parsedTake), 50)
      : fallbackTake;
  const offset = Number.isFinite(parsedSkip) && parsedSkip > 0 ? Math.floor(parsedSkip) : 0;
  return { take: size, skip: offset };
}
