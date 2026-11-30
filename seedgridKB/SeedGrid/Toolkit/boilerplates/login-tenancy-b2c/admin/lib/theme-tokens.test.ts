// Guarda de fonte (dark mode): tokens do tema (--sg-surface, --sg-text, --sg-border, --sg-muted...) sao TRIOS RGB e so
// funcionam dentro de rgb(var(--sg-x)) / rgba(var(--sg-x), a). `var(--sg-x)` puro cai no fallback claro fixo.
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, it } from "node:test";

const APP_DIR = new URL("../app/", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");

function sources(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === ".next") continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...sources(full));
    else if (/\.tsx?$/.test(name)) out.push(full);
  }
  return out;
}

function offenders(test: (line: string) => boolean): string[] {
  const found: string[] = [];
  for (const file of sources(APP_DIR)) {
    readFileSync(file, "utf8")
      .split("\n")
      .forEach((line, i) => {
        if (test(line)) found.push(`${relative(APP_DIR, file)}:${i + 1}: ${line.trim()}`);
      });
  }
  return found;
}

describe("tokens do tema", () => {
  it("nao usa var(--sg-color-*) (token inexistente)", () => {
    assert.deepEqual(offenders((l) => /var\(--sg-color-/.test(l)), []);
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
    assert.deepEqual(ruins.filter((r) => !/var\(--sg-(radius|font|shadow|space)/.test(r)), []);
  });

  it("o bloco JSON da auditoria tem fundo, cor e borda do tema", () => {
    const src = readFileSync(join(APP_DIR, "security/audit/page.tsx"), "utf8");
    assert.ok(src.includes('background: "rgb(var(--sg-surface))"'));
    assert.ok(src.includes('color: "rgb(var(--sg-text))"'));
    assert.ok(src.includes('border: "1px solid rgb(var(--sg-border))"'));
  });
});
