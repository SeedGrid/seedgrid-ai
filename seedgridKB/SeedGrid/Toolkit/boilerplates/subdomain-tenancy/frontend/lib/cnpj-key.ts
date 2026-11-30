// CNPJ alfanumerico (em vigor desde julho/2026): a chave tem 14 posicoes entre digitos e letras A-Z (so os 2 ultimos sao digitos).
// Mantem letras e numeros, tira mascara/pontuacao e poe em maiusculas. NAO usar para CPF (so digitos) nem CEP.
export function cnpjKey(value: string | null | undefined): string {
  return (value ?? "").replace(/[^0-9A-Za-z]/g, "").toUpperCase();
}
