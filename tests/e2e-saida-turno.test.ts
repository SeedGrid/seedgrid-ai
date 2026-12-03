import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';

// P196.F4.T7: a saida em fluxo do turno sobrevive a um corte por tempo-limite (sessao e ultimo texto), para retomar.
const { lerSaidaDoTurno } = (await import(pathToFileURL(resolve(process.cwd(), 'scripts/e2e/saida-turno.mjs')).href)) as {
  lerSaidaDoTurno: (s: string) => { resultado: { total_cost_usd?: number; result?: string } | null; sessao: string | null; ultimoTexto: string; eventos: number };
};

const linha = (o: unknown) => JSON.stringify(o);
const INIT = linha({ type: 'system', subtype: 'init', session_id: 'sess-1' });
const FALA = (t: string) => linha({ type: 'assistant', message: { content: [{ type: 'text', text: t }] }, session_id: 'sess-1' });
const FIM = linha({ type: 'result', subtype: 'success', session_id: 'sess-1', total_cost_usd: 0.42, result: 'pronto', is_error: false, num_turns: 3 });

test('turno completo: devolve o evento result, a sessao e o ultimo texto', () => {
  const r = lerSaidaDoTurno([INIT, FALA('primeira'), FALA('segunda'), FIM].join('\n'));
  assert.equal(r.resultado?.total_cost_usd, 0.42);
  assert.equal(r.resultado?.result, 'pronto');
  assert.equal(r.sessao, 'sess-1');
  assert.equal(r.ultimoTexto, 'segunda');
  assert.equal(r.eventos, 4);
});

test('turno cortado (sem result e com a ultima linha pela metade): guarda a sessao e o ultimo texto para retomar', () => {
  const cortada = FALA('parcial').slice(0, 30);
  const r = lerSaidaDoTurno([INIT, FALA('trabalhando'), cortada].join('\n'));
  assert.equal(r.resultado, null);
  assert.equal(r.sessao, 'sess-1');
  assert.equal(r.ultimoTexto, 'trabalhando');
  assert.equal(r.eventos, 2);
});

test('saida vazia: tudo nulo, sem excecao', () => {
  const r = lerSaidaDoTurno('');
  assert.deepEqual([r.resultado, r.sessao, r.ultimoTexto, r.eventos], [null, null, '', 0]);
});
