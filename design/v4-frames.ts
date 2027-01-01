// Match the four slots understood by V4Preview. A monster can use a single
// unnumbered pose. A moving mount needs at least two numbered frames.
export function requiredFrames(pose: string, listed: ReadonlySet<string>, minimum: 0 | 2): string[] {
  const frames = [0, 1, 2, 3].map(i => pose + '-' + i);
  const end = frames.findLastIndex(f => listed.has(f + '.webp')) + 1;
  // Include any gaps. Otherwise a partial clip could pass the release check.
  return end || minimum ? frames.slice(0, Math.max(minimum, end)) : [pose];
}
