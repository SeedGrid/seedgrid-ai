import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Guarda de fonte (dark mode): os tokens do tema (--sg-surface, --sg-text, --sg-border, --sg-muted...) sao TRIOS RGB
// ("15 23 42"); so funcionam dentro de rgb(var(--sg-x)) ou rgba(var(--sg-x), a). `var(--sg-x)` puro e' invalido e cai no
// fallback claro fixo (texto claro em fundo claro no escuro). `var(--sg-color-*)` nem existe no tema.
const APP = path.join(__dirname, "../app");

function sources(dir: string): string[] {
  const out: string[] = [];
  for (const name of fs.readdirSync(dir)) {
    if (name === "node_modules" || name === ".next") continue;
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) out.push(...sources(full));
    else if (/\.tsx?$/.test(name)) out.push(full);
  }
  return out;
}

function offenders(test: (line: string) => boolean): string[] {
  const found: string[] = [];
  for (const file of sources(APP)) {
    fs.readFileSync(file, "utf8")
      .split("\n")
      .forEach((line, i) => {
        if (test(line)) found.push(`${path.relative(APP, file)}:${i + 1}: ${line.trim()}`);
      });
  }
  return found;
}

describe("tokens do tema", () => {
  it("nao usa var(--sg-color-*) (token inexistente)", () => {
    expect(offenders((l) => /var\(--sg-color-/.test(l))).toEqual([]);
  });

  it("todo var(--sg-*) esta dentro de rgb()/rgba() e sem fallback fixo", () => {
    const ruins = offenders((l) => {
      for (const m of l.matchAll(/var\(--sg-[a-z-]+(,[^)]*)?\)/g)) {
        const antes = l.slice(0, m.index);
        if (!/rgba?\($/.test(antes)) return true;
        if (m[1]) return true;
      }
      return false;
    });
    // tokens que NAO sao trios RGB (ex.: --sg-radius) nao entram nesta regra
    expect(ruins.filter((r) => !/var\(--sg-(radius|font|shadow|space)/.test(r))).toEqual([]);
  });

  it("o bloco JSON da auditoria tem fundo, cor e borda do tema", () => {
    const src = fs.readFileSync(path.join(APP, "security/audit/page.tsx"), "utf8");
    expect(src).toContain('background: "rgb(var(--sg-surface))"');
    expect(src).toContain('color: "rgb(var(--sg-text))"');
    expect(src).toContain('border: "1px solid rgb(var(--sg-border))"');
  });
});
