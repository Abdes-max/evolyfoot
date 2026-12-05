import { darkColors, lightColors, type Palette } from "@evolyfoot/design-tokens";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Une seule palette pour le site et les applis : les variables CSS du web doivent reprendre les jetons de
// `@evolyfoot/design-tokens` (lus par Coach et Player). Ce test échoue si l'un des deux change sans l'autre.
const css = readFileSync(join(__dirname, "globals.css"), "utf8");

function block(selector: string): string {
  const start = css.indexOf(`${selector} {`);
  return css.slice(start, css.indexOf("}", start));
}

function variable(source: string, name: string): string | undefined {
  return source
    .match(new RegExp(`--${name}:\\s*([^;]+);`))?.[1]
    ?.trim()
    .toLowerCase();
}

const pairs: ReadonlyArray<[cssName: string, token: keyof Palette]> = [
  ["ink", "ink"],
  ["muted", "muted"],
  ["paper", "paper"],
  ["surface", "surface"],
  ["line", "line"],
  ["accent", "primary"],
  ["accent-ink", "primaryInk"],
  ["warn", "warn"],
  ["bad", "danger"],
];

describe("palette commune web et applis", () => {
  it.each([
    ["sombre", ":root", darkColors],
    ["clair", ':root[data-theme="light"]', lightColors],
  ] as const)("thème %s", (_name, selector, palette) => {
    const source = block(selector);
    for (const [cssName, token] of pairs) {
      expect({ [cssName]: variable(source, cssName) }).toEqual({ [cssName]: palette[token].toLowerCase() });
    }
  });
});
