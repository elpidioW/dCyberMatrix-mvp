import { describe, expect, it } from 'vitest';
import { mascarar } from '../src/casos/mascarar.js';

const MESMA_SAIDA_DA_PIPELINE: [string, string, string[]][] = [
  ['meu cpf é 123.456.789-09 e o email joao.silva@empresa.com.br', 'meu cpf é [CPF] e o email [EMAIL]', ['cpf', 'email']],
  ['liga no (11) 98765-4321 ou 11987654321', 'liga no [TELEFONE] ou [TELEFONE]', ['telefone']],
  ['cartão 4111 1111 1111 1111 e outro 1234 5678 9012 3456', 'cartão [CARTAO] e outro 1234 5678 9012 3456', ['cartao']],
  ['cnpj 12.345.678/0001-90, rg 12.345.678-9', 'cnpj [CNPJ], rg [RG]', ['cnpj', 'rg']],
  [
    'chave 123e4567-e89b-12d3-a456-426614174000 agência 1234 conta 12345-6',
    'chave [CHAVE_PIX] agência [CONTA] conta [CONTA]',
    ['chave_pix', 'conta_bancaria'],
  ],
  ['abri https://user:senha@banco-falso.com/login?token=abc#x', 'abri https://[USUARIO]@banco-falso.com/login?[PARAMETROS]', ['url']],
  ['Meu nome é Maria da Silva e paguei R$ 4.800,00 em 25/11/2026', 'Meu nome é [NOME] e paguei R$ 4.800,00 em 25/11/2026', ['nome']],
  ['me chamo João e o telefone é 9876-5432', 'me chamo [NOME] e o telefone é 9876-5432', ['nome']],
  // formatos alternativos (dados fictícios; 11.222.333/0001-81 é o CNPJ de exemplo com dígitos verificadores válidos)
  ['CPF 123 456 789 09 ou 123.456.789 09', 'CPF [CPF] ou [CPF]', ['cpf']],
  ['CNPJ 11222333000181 ou 11 222 333 0001 81', 'CNPJ [CNPJ] ou [CNPJ]', ['cnpj']],
  ['joana arroba exemplo ponto com ponto br, depois', '[EMAIL], depois', ['email']],
  ['joana (at) exemplo [dot] com e joão @ exemplo . com', '[EMAIL] e [EMAIL]', ['email']],
  ['e-mail joana@exemplo.com. Depois cliquei', 'e-mail [EMAIL]. Depois cliquei', ['email']],
];

const NAO_E_DADO_PESSOAL = ['pedido 20251130123456', 'cnpj 11222333000182', 'o ponto de ônibus', 'encontro at home ponto com amigos'];

describe('mascaramento', () => {
  it.each(MESMA_SAIDA_DA_PIPELINE)('%s', (entrada, texto, tipos) => {
    expect(mascarar(entrada)).toEqual({ texto, tipos });
  });

  it.each(NAO_E_DADO_PESSOAL)('não mascara número de pedido, CNPJ com dígito errado nem "ponto" comum: %s', (texto) => {
    expect(mascarar(texto)).toEqual({ texto, tipos: [] });
  });

  it('não altera texto sem dado pessoal e é idempotente', () => {
    const texto = 'paguei um boleto de 4.800 hj umas 10h pro fornecedor de tinta';
    expect(mascarar(texto).texto).toBe(texto);
    const uma = mascarar(MESMA_SAIDA_DA_PIPELINE[0]![0]).texto;
    expect(mascarar(uma).texto).toBe(uma);
  });
});
