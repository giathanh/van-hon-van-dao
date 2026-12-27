// The looks a character is made with (issue #149): never stats, and apart from fashion, which is worn on top. Shared by server and client, no imports.

/** The first choice of each part is the figure the game draws today, and the default. The ids are kept in saves: add new ones, never rename. */
export const APPEARANCE = { hair: ['toc-1', 'toc-2'], face: ['mat-1', 'mat-2'], robe: ['goc', 'xanh-ngoc', 'cham'] } as const;
export type Part = keyof typeof APPEARANCE;
export type Appearance = Record<Part, string>;
export const PARTS = Object.keys(APPEARANCE) as Part[];

export const isChoice = (part: Part, value: unknown): value is string => (APPEARANCE[part] as readonly unknown[]).includes(value);
/** Fills what is missing or unknown with the default, for characters made before there was a choice. */
export const appearanceOf = (saved: any): Appearance =>
  Object.fromEntries(PARTS.map(part => [part, isChoice(part, saved?.[part]) ? saved[part] : APPEARANCE[part][0]])) as Appearance;
