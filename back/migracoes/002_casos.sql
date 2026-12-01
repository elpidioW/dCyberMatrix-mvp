CREATE TABLE avaliacao (
  codigo        text PRIMARY KEY,
  perfil        text NOT NULL CHECK (perfil IN ('empresa', 'pessoa_fisica')),
  camadas       int[] NOT NULL,
  respostas     jsonb NOT NULL,
  versao_questionario text NOT NULL,
  criado_em     timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE caso (
  id                   uuid PRIMARY KEY,
  protocolo            text NOT NULL UNIQUE,
  perfil               text NOT NULL CHECK (perfil IN ('empresa', 'pessoa_fisica')),
  tipo_relato          text NOT NULL,
  relato_mascarado     text NOT NULL,
  respostas            jsonb NOT NULL,
  consentimento_versao text NOT NULL,
  avaliacao_codigo     text,
  estado               text NOT NULL DEFAULT 'na_fila' CHECK (estado IN ('na_fila', 'analisando', 'concluido')),
  tentativas           int NOT NULL DEFAULT 0,
  proxima_tentativa_em timestamptz NOT NULL DEFAULT now(),
  criado_em            timestamptz NOT NULL DEFAULT now(),
  atualizado_em        timestamptz NOT NULL DEFAULT now(),
  iniciado_em          timestamptz,
  concluido_em         timestamptz,
  cartao               jsonb,
  analise              jsonb,
  ultima_falha         text
);

CREATE INDEX caso_fila ON caso (proxima_tentativa_em, criado_em) WHERE estado <> 'concluido';

CREATE TABLE caso_acao (
  caso_id     uuid NOT NULL REFERENCES caso (id) ON DELETE CASCADE,
  catalogo_id text NOT NULL,
  horizonte   text NOT NULL,
  ordem       int NOT NULL,
  feita       boolean NOT NULL DEFAULT false,
  feita_em    timestamptz,
  nota        text,
  PRIMARY KEY (caso_id, catalogo_id)
);

CREATE TABLE caso_evento (
  id          bigserial PRIMARY KEY,
  caso_id     uuid NOT NULL REFERENCES caso (id) ON DELETE CASCADE,
  evento      text NOT NULL,
  em          timestamptz NOT NULL DEFAULT now(),
  catalogo_id text
);

CREATE INDEX caso_evento_caso ON caso_evento (caso_id, em, id);
