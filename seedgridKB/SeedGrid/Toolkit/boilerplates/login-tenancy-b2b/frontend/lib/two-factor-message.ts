// Mensagens do 2FA que o backend devolve em ingles: o toast e o formulario mostram texto em portugues.
// So traduz o que conhecemos; qualquer outra mensagem do backend passa como veio.
const FEATURE_DISABLED = "A verificação em duas etapas está desativada neste ambiente.";

export function translateTwoFactorMessage(message: string): string {
  const text = message.trim();
  if (/^2fa is disabled\.?$/i.test(text) || /two[- ]?factor.*\bdisabled\b/i.test(text)) {
    return FEATURE_DISABLED;
  }
  return text;
}
