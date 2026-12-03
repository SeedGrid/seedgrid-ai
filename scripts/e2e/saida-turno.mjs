// Leitura da saida de um turno do `claude -p --output-format stream-json --verbose` (P196.F4.T7).
// A saida em fluxo e uma linha JSON por evento. Se o turno e cortado (tempo-limite), o evento final `result` nao vem, mas o
// `session_id` (para retomar) e o ultimo texto do assistente ja estao nas linhas anteriores: nada se perde.
export function lerSaidaDoTurno(stdout) {
  const eventos = [];
  for (const l of String(stdout ?? '').split(/\r?\n/)) {
    if (!l.trim()) continue;
    try { eventos.push(JSON.parse(l)); } catch { /* linha cortada no fim */ }
  }
  const resultado = [...eventos].reverse().find((e) => e.type === 'result') ?? null;
  const sessao = eventos.find((e) => e.session_id)?.session_id ?? null;
  let ultimoTexto = '';
  for (const e of eventos) {
    if (e.type !== 'assistant') continue;
    const t = (e.message?.content ?? []).filter((b) => b.type === 'text').map((b) => b.text).join('\n');
    if (t.trim()) ultimoTexto = t;
  }
  return { resultado, sessao, ultimoTexto, eventos: eventos.length };
}
