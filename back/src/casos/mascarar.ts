type Troca = string | ((trecho: string, ...grupos: string[]) => string);

function luhn(digitos: string): boolean {
  let soma = 0;
  [...digitos].reverse().forEach((c, i) => {
    const n = Number(c) * (i % 2 ? 2 : 1);
    soma += n > 9 ? n - 9 : n;
  });
  return soma % 10 === 0;
}

const cartao: Troca = (trecho) => {
  const digitos = trecho.replace(/\D/g, '');
  return digitos.length >= 13 && digitos.length <= 19 && luhn(digitos) ? '[CARTAO]' : trecho;
};

const url: Troca = (trecho) =>
  trecho.replace(/(:\/\/)[^/@\s]+@/, '$1[USUARIO]@').replace(/([?#]).+$/, '$1[PARAMETROS]');

const REGRAS: [string, RegExp, Troca][] = [
  ['url', /https?:\/\/[^\s<>"']+/gi, url],
  ['email', /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[EMAIL]'],
  ['chave_pix', /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '[CHAVE_PIX]'],
  ['cnpj', /(?<!\d)\d{2}\.?\d{3}\.?\d{3}\/\d{4}-?\d{2}(?!\d)/g, '[CNPJ]'],
  ['cartao', /(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)/g, cartao],
  ['cpf', /(?<!\d)\d{3}\.\d{3}\.\d{3}-?\d{2}(?!\d)/g, '[CPF]'],
  ['rg', /(?<![\w.])\d{1,2}\.\d{3}\.\d{3}-[\dxX](?!\w)/g, '[RG]'],
  ['telefone', /(?<![\d.,])(?:\+?55[\s-]?)?(?:\(\d{2}\)|\d{2})[\s-]?9?\d{4}[\s-]?\d{4}(?![\d.,])/g, '[TELEFONE]'],
  ['telefone', /(?<![\d.,/-])9\d{4}-\d{4}(?!\d)/g, '[TELEFONE]'],
  ['documento', /(?<![\d.,])\d{11}(?![\d.,])/g, '[DOCUMENTO]'],
  ['conta_bancaria', /\b(ag[eê]ncia|ag\.?|conta|c\/c)(\s*(?:n[ºo°.]\s*)?:?\s*)\d[\d.-]{2,}\d/gi, '$1$2[CONTA]'],
  [
    'nome',
    /\b([Mm]eu [Nn]ome (?:é|e)|[Mm]e [Cc]hamo|[Aa]qui (?:é|e) (?:o|a))\s+[A-ZÀ-Ý][a-zà-ÿ]+(?:\s+(?:d[aeo]s?\s+)?[A-ZÀ-Ý][a-zà-ÿ]+){0,4}/g,
    (_trecho, introducao) => `${introducao} [NOME]`,
  ],
];

export interface TextoMascarado {
  texto: string;
  tipos: string[];
}

export function mascarar(original: string): TextoMascarado {
  const tipos = new Set<string>();
  let texto = original;
  for (const [tipo, padrao, troca] of REGRAS) {
    const novo = typeof troca === 'string' ? texto.replace(padrao, troca) : texto.replace(padrao, troca);
    if (novo !== texto) {
      tipos.add(tipo);
      texto = novo;
    }
  }
  return { texto, tipos: [...tipos].sort() };
}
