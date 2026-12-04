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

// Com barra, é CNPJ pelo formato; sem barra (só dígitos ou espaços), só se os dígitos verificadores conferem.
const cnpj: Troca = (trecho) => {
  if (trecho.includes('/')) return '[CNPJ]';
  const d = [...trecho.replace(/\D/g, '')].map(Number);
  if (new Set(d).size === 1) return trecho;
  for (const n of [12, 13]) {
    const pesos = [...Array.from({ length: n - 8 }, (_, i) => n - 7 - i), ...Array.from({ length: 8 }, (_, i) => 9 - i)];
    const resto = pesos.reduce((soma, peso, i) => soma + peso * d[i]!, 0) % 11;
    if (d[n] !== (resto < 2 ? 0 : 11 - resto)) return trecho;
  }
  return '[CNPJ]';
};

// E-mail por extenso: "joana arroba exemplo ponto com", "joana (at) exemplo [dot] com", "joana @ exemplo . com".
// "at" e "dot" só entre parênteses ou colchetes; o ponto com espaços precisa de espaço dos dois lados, para não engolir a
// palavra depois do fim de uma frase ("...exemplo.com. Depois"). Flag u e \p{L}: letras acentuadas contam como no Python.
const LETRA = String.raw`[\p{L}\p{N}_+\-]`;
const ARROBA = String.raw`(?:\s*@\s*|\s*[(\[{]\s*(?:at|arroba)\s*[)\]}]\s*|\s+arroba\s+)`;
const PONTO = String.raw`(?:\.|\s+\.\s+|\s*[(\[{]\s*(?:dot|ponto)\s*[)\]}]\s*|\s+ponto\s+)`;
const DOMINIO = String.raw`[\p{L}\p{N}_\-]`;
const EMAIL_POR_EXTENSO = new RegExp(
  String.raw`(?<![\p{L}\p{N}_.+\-])${LETRA}+(?:${PONTO}${LETRA}+)*${ARROBA}${DOMINIO}+(?:${PONTO}${DOMINIO}+)+`,
  'giu',
);

const url: Troca = (trecho) =>
  trecho.replace(/(:\/\/)[^/@\s]+@/, '$1[USUARIO]@').replace(/([?#]).+$/, '$1[PARAMETROS]');

const REGRAS: [string, RegExp, Troca][] = [
  ['url', /https?:\/\/[^\s<>"']+/gi, url],
  ['email', /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[EMAIL]'],
  ['email', EMAIL_POR_EXTENSO, '[EMAIL]'],
  ['chave_pix', /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '[CHAVE_PIX]'],
  ['cnpj', /(?<!\d)\d{2}[. ]?\d{3}[. ]?\d{3}[/ ]?\d{4}[- ]?\d{2}(?!\d)/g, cnpj],
  ['cartao', /(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)/g, cartao],
  ['cpf', /(?<!\d)\d{3}[. ]\d{3}[. ]\d{3}[- .]?\d{2}(?!\d)/g, '[CPF]'], // pontos ou espaços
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
