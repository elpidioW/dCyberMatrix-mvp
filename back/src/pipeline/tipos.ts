import type { EntradaAnalisar, EntradaRecomendar, SaidaAnalisar, SaidaRecomendar } from './contrato.js';

export type SituacaoPipeline = 'ok' | 'indisponivel' | 'simulada';

export interface Pipeline {
  readonly simulada: boolean;
  saude(): Promise<SituacaoPipeline>;
  analisar(entrada: EntradaAnalisar): Promise<SaidaAnalisar>;
  recomendar: ((entrada: EntradaRecomendar) => Promise<SaidaRecomendar>) | null;
}

export class PipelineIndisponivel extends Error {
  override name = 'PipelineIndisponivel';
}
