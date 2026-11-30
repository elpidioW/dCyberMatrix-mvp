import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const PASTA_REGRAS = fileURLToPath(new URL('../src/regras/', import.meta.url));
const FUNCOES_PROIBIDAS = new Set(['parseFloat', 'Number']);
const METODOS_PROIBIDOS = new Set(['toFixed', 'toPrecision']);
const MATH_PROIBIDO = new Set(['round', 'floor', 'ceil', 'trunc', 'fround']);
const ARREDONDAMENTOS_PERMITIDOS = new Set(['ROUND_HALF_UP', 'ROUND_HALF_EVEN']);

function violacoes(codigo: string, arquivo = 'trecho.ts'): string[] {
  const fonte = ts.createSourceFile(arquivo, codigo, ts.ScriptTarget.Latest, true);
  const achados: string[] = [];
  const registrar = (no: ts.Node, motivo: string) => {
    const { line } = fonte.getLineAndCharacterOfPosition(no.getStart());
    achados.push(`${arquivo}:${line + 1} ${motivo}`);
  };
  const visitar = (no: ts.Node): void => {
    if (ts.isNumericLiteral(no) && /[.eE]/.test(no.getText())) registrar(no, `literal decimal ${no.getText()}`);
    if (ts.isCallExpression(no)) {
      const alvo = no.expression;
      if (ts.isIdentifier(alvo) && FUNCOES_PROIBIDAS.has(alvo.text)) registrar(no, `${alvo.text}()`);
      if (ts.isPropertyAccessExpression(alvo)) {
        const metodo = alvo.name.text;
        if (METODOS_PROIBIDOS.has(metodo)) registrar(no, `.${metodo}()`);
        if (metodo === 'parseFloat') registrar(no, 'Number.parseFloat()');
        if (ts.isIdentifier(alvo.expression) && alvo.expression.text === 'Math' && MATH_PROIBIDO.has(metodo)) {
          registrar(no, `Math.${metodo}()`);
        }
      }
    }
    if (ts.isPropertyAccessExpression(no) && /^ROUND_/.test(no.name.text) && !ARREDONDAMENTOS_PERMITIDOS.has(no.name.text)) {
      registrar(no, `modo de arredondamento ${no.name.text}`);
    }
    if (ts.isBinaryExpression(no) && no.operatorToken.kind === ts.SyntaxKind.SlashToken) registrar(no, 'divisão com /');
    ts.forEachChild(no, visitar);
  };
  visitar(fonte);
  return achados;
}

describe('regras sem ponto flutuante', () => {
  const arquivos = readdirSync(PASTA_REGRAS).filter((a) => a.endsWith('.ts'));

  it('há arquivos de regra para conferir', () => {
    expect(arquivos).toEqual(expect.arrayContaining(['decimal.ts', 'score.ts', 'fator-m.ts']));
  });

  it.each(arquivos)('%s', (arquivo) => {
    expect(violacoes(readFileSync(`${PASTA_REGRAS}${arquivo}`, 'utf8'), arquivo)).toEqual([]);
  });

  it.each([
    ['const peso = 0.3;', /literal decimal 0.3/],
    ['const x = 1e2;', /literal decimal 1e2/],
    ['const x = parseFloat(a);', /parseFloat\(\)/],
    ['const x = Number.parseFloat(a);', /Number.parseFloat\(\)/],
    ['const x = Number(a);', /Number\(\)/],
    ['const x = a.toFixed(2);', /\.toFixed\(\)/],
    ['const x = Math.round(a);', /Math.round\(\)/],
    ['const x = a / b;', /divisão com \//],
    ['const x = a.toDecimalPlaces(0, Decimal.ROUND_DOWN);', /ROUND_DOWN/],
  ])('detecta o defeito em: %s', (codigo, motivo) => {
    expect(violacoes(codigo).join('\n')).toMatch(motivo);
  });
});
