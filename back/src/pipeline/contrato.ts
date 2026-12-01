import { Ajv2020 } from 'ajv/dist/2020.js';

export const VERSAO_CONTRATO_PIPELINE = '0.1';

export type Familia = 'F0' | 'F1' | 'F2' | 'F3' | 'F4' | 'F5' | 'F6' | 'F7' | 'F8';
export type Estagio = 'E0' | 'E1' | 'E2' | 'E3' | 'E4';
export type CondicaoAbstencao = 'A1' | 'A2' | 'A3' | 'A4' | 'A5' | 'A6';

export interface ContextoPipeline {
  meio_pagamento: string | null;
  setor: string | null;
  trata_dados_pessoais: boolean | null;
}

export interface EntradaAnalisar {
  contrato: string;
  protocolo: string;
  relato: string;
  contexto: ContextoPipeline;
  respostas_triagem: { id: string; resposta: string }[];
}

export interface ClassificacaoPipeline {
  estado: 'classificado' | 'inconclusivo';
  familia: Familia | null;
  tipo: string | null;
  estagio: Estagio | null;
  dimensoes_impacto: string[];
  fatores: { I: number; E: number; D: number; A: number; U: number } | null;
  condicoes_piso: string[];
  tipos_identificados: unknown[];
  abstencao: { condicoes: CondicaoAbstencao[]; hipoteses: Familia[]; pergunta_esclarecimento: string } | null;
}

export interface SaidaAnalisar {
  contrato: string;
  protocolo: string;
  relato_mascarado: string;
  mascaramento: { aplicado: boolean; tipos: string[] };
  deteccao: {
    resultado: 'ameaca' | 'sem_ameaca' | 'inconclusivo';
    incidente_confirmado: boolean | null;
    confianca: string;
    origem_da_confianca: string;
    sinais: { sinal: string; trecho: string; fonte: string }[];
  };
  classificacao: ClassificacaoPipeline;
  perguntas: { id: string; texto: string }[];
  meta: { motor: 'regras' | 'modelo' | 'regras+modelo'; modelo: string | null; taxonomia: string; tempo_ms: number; avisos: string[] };
}

export interface EntradaRecomendar {
  contrato: string;
  protocolo: string;
  relato_mascarado: string;
  classificacao: ClassificacaoPipeline;
  score: { valor: number; faixa: string } | null;
  contexto: ContextoPipeline;
}

export interface SaidaRecomendar {
  contrato: string;
  protocolo: string;
  playbook: string | null;
  variante: string | null;
  motivo_do_plano: string;
  acoes: { catalogo_id: string; horizonte: string; ordem: number }[];
  nao_faca: { catalogo_id: string }[];
  enquadramento: { norma_id: string; selo: 'aplica_se' | 'pode_se_aplicar' | 'contexto'; verificar: boolean }[];
  escalonar: boolean;
  meta: { motor: string; modelo: string | null; modo?: string };
}

const familia = { enum: ['F0', 'F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8'] };
const estagio = { enum: ['E0', 'E1', 'E2', 'E3', 'E4'] };
const nivel = { type: 'integer', minimum: 0, maximum: 4 };
const texto = { type: 'string' };

const classificacao = {
  type: 'object',
  required: ['estado', 'familia', 'tipo', 'estagio', 'dimensoes_impacto', 'fatores', 'condicoes_piso', 'abstencao'],
  properties: {
    estado: { enum: ['classificado', 'inconclusivo'] },
    familia: { anyOf: [familia, { type: 'null' }] },
    tipo: { type: ['string', 'null'] },
    estagio: { anyOf: [estagio, { type: 'null' }] },
    dimensoes_impacto: {
      type: 'array',
      items: { enum: ['confidencialidade', 'integridade', 'disponibilidade', 'financeiro', 'dados_pessoais'] },
      uniqueItems: true,
    },
    fatores: {
      anyOf: [
        { type: 'null' },
        { type: 'object', required: ['I', 'E', 'D', 'A', 'U'], properties: { I: nivel, E: nivel, D: nivel, A: nivel, U: nivel } },
      ],
    },
    condicoes_piso: {
      type: 'array',
      items: { enum: ['ransomware_ativo', 'vazamento_sensivel_confirmado', 'perda_financeira_em_andamento'] },
      uniqueItems: true,
    },
    tipos_identificados: { type: 'array' },
    abstencao: {
      anyOf: [
        { type: 'null' },
        {
          type: 'object',
          required: ['condicoes', 'hipoteses', 'pergunta_esclarecimento'],
          properties: {
            condicoes: { type: 'array', items: { enum: ['A1', 'A2', 'A3', 'A4', 'A5', 'A6'] } },
            hipoteses: { type: 'array', items: familia },
            pergunta_esclarecimento: texto,
          },
        },
      ],
    },
  },
  allOf: [
    {
      if: { properties: { estado: { const: 'classificado' } } },
      then: { properties: { familia, estagio, fatores: { type: 'object' }, abstencao: { type: 'null' } } },
    },
    {
      if: { properties: { estado: { const: 'inconclusivo' } } },
      then: { properties: { abstencao: { type: 'object' } } },
    },
  ],
};

const saidaAnalisar = {
  type: 'object',
  required: ['contrato', 'relato_mascarado', 'deteccao', 'classificacao', 'meta'],
  properties: {
    contrato: { const: VERSAO_CONTRATO_PIPELINE },
    relato_mascarado: texto,
    deteccao: {
      type: 'object',
      required: ['resultado', 'confianca', 'sinais'],
      properties: {
        resultado: { enum: ['ameaca', 'sem_ameaca', 'inconclusivo'] },
        incidente_confirmado: { type: ['boolean', 'null'] },
        confianca: { type: 'string', pattern: '^(0\\.\\d{2}|1\\.00)$' },
        sinais: {
          type: 'array',
          items: { type: 'object', required: ['sinal', 'trecho'], properties: { sinal: texto, trecho: texto } },
        },
      },
    },
    classificacao,
    meta: {
      type: 'object',
      required: ['motor', 'modelo'],
      properties: { motor: { enum: ['regras', 'modelo', 'regras+modelo'] }, modelo: { type: ['string', 'null'] } },
    },
  },
};

const saidaRecomendar = {
  type: 'object',
  required: ['contrato', 'playbook', 'variante', 'acoes', 'nao_faca', 'enquadramento', 'meta'],
  properties: {
    contrato: { const: VERSAO_CONTRATO_PIPELINE },
    playbook: { type: ['string', 'null'] },
    variante: { type: ['string', 'null'] },
    acoes: {
      type: 'array',
      items: { type: 'object', required: ['catalogo_id', 'horizonte'], properties: { catalogo_id: texto, horizonte: texto } },
    },
    nao_faca: { type: 'array', items: { type: 'object', required: ['catalogo_id'], properties: { catalogo_id: texto } } },
    enquadramento: {
      type: 'array',
      items: {
        type: 'object',
        required: ['norma_id', 'selo', 'verificar'],
        properties: { norma_id: texto, selo: { enum: ['aplica_se', 'pode_se_aplicar', 'contexto'] }, verificar: { type: 'boolean' } },
      },
    },
    meta: { type: 'object', required: ['motor'], properties: { motor: texto, modelo: { type: ['string', 'null'] } } },
  },
};

const ajv = new Ajv2020({ allErrors: true, strict: false });
const validarAnalise = ajv.compile<SaidaAnalisar>(saidaAnalisar);
const validarRecomendacao = ajv.compile<SaidaRecomendar>(saidaRecomendar);

export class RespostaForaDoContrato extends Error {
  override name = 'RespostaForaDoContrato';
}

function conferir<T>(validar: ((d: unknown) => d is T) & { errors?: unknown }, dados: unknown, rota: string): T {
  if (validar(dados)) return dados;
  const erros = (validar.errors as { instancePath: string; message?: string }[] | null | undefined) ?? [];
  throw new RespostaForaDoContrato(`${rota}: ${erros.map((e) => `${e.instancePath || '/'} ${e.message ?? ''}`).join('; ')}`);
}

export function conferirAnalise(dados: unknown): SaidaAnalisar {
  return conferir(validarAnalise, dados, '/v1/analisar');
}

export function conferirRecomendacao(dados: unknown): SaidaRecomendar {
  return conferir(validarRecomendacao, dados, '/v1/recomendar');
}
