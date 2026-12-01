import { Ajv2020, type ErrorObject } from 'ajv/dist/2020.js';
import { ErroHttp } from './erros.js';

const ajv = new Ajv2020({ allErrors: true, strict: true });

const simNao = { enum: ['sim', 'nao', 'nao_sei'] };
const respostaAssess = { anyOf: [{ type: 'integer', minimum: 0, maximum: 4 }, { enum: ['nao_sei', 'nao_se_aplica'] }] };
const respostasAssess = {
  type: 'object',
  propertyNames: { pattern: '^Q\\d{2}$' },
  additionalProperties: respostaAssess,
  maxProperties: 60,
};

export const ESQUEMA_NOVO_CASO = {
  type: 'object',
  required: ['consentimento', 'perfil', 'tipo_relato', 'relato', 'respostas'],
  additionalProperties: false,
  properties: {
    consentimento: {
      type: 'object',
      required: ['aceito', 'versao_texto'],
      additionalProperties: false,
      properties: { aceito: { const: true }, versao_texto: { type: 'string', minLength: 1, maxLength: 20 } },
    },
    perfil: { enum: ['empresa', 'pessoa_fisica'] },
    tipo_relato: {
      enum: ['pagamento', 'conta_ou_senha', 'arquivos_ou_computador', 'dados_expostos', 'site', 'ameaca_ou_extorsao', 'mensagem_suspeita', 'outro'],
    },
    relato: { type: 'string', minLength: 1, maxLength: 4000, pattern: '\\p{L}' },
    respostas: {
      type: 'object',
      additionalProperties: false,
      properties: {
        pagamento_feito: simNao,
        quando: { enum: ['menos_de_1h', 'hoje', 'ontem', 'esta_semana', 'mais_antigo', 'nao_sei'] },
        meio_pagamento: { enum: ['pix', 'boleto', 'transferencia', 'cartao', 'nao_sei'] },
        pediu_senha_codigo_ou_app: simNao,
        canal_de_sempre: simNao,
        dados_de_clientes: simNao,
      },
    },
    avaliacao: { type: ['string', 'null'], maxLength: 40 },
  },
} as const;

export const ESQUEMA_MARCAR_ACAO = {
  type: 'object',
  required: ['feita'],
  additionalProperties: false,
  properties: { feita: { type: 'boolean' }, nota: { type: ['string', 'null'], maxLength: 280 } },
} as const;

export const ESQUEMA_NOVO_ASSESS = {
  type: 'object',
  required: ['perfil', 'respostas'],
  additionalProperties: false,
  properties: { perfil: { enum: ['empresa', 'pessoa_fisica'] }, camada: { const: 1 }, respostas: respostasAssess },
} as const;

export const ESQUEMA_ATUALIZAR_ASSESS = {
  type: 'object',
  required: ['camada', 'respostas'],
  additionalProperties: false,
  properties: { camada: { enum: [1, 2] }, respostas: respostasAssess },
} as const;

export function validador<T>(esquema: object): (corpo: unknown) => T {
  const validar = ajv.compile(esquema);
  return (corpo) => {
    if (validar(corpo)) return corpo as T;
    throw new ErroHttp(400, 'entrada_invalida', 'Dados fora do formato esperado.', detalhes(validar.errors ?? []));
  };
}

function detalhes(erros: ErrorObject[]): { campo: string; problema: string }[] {
  return erros.slice(0, 10).map((e) => ({
    campo: (e.instancePath || '/') + (e.keyword === 'required' ? `/${String(e.params['missingProperty'])}` : ''),
    problema: e.keyword,
  }));
}
