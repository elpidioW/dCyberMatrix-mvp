CREATE TABLE conteudo_arquivo (
  arquivo      text PRIMARY KEY,
  versao       text NOT NULL,
  sha256       char(64) NOT NULL,
  documento    jsonb NOT NULL,
  carregado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE familia (
  codigo    text PRIMARY KEY,
  nome      text NOT NULL,
  normas    text[] NOT NULL,
  playbooks text[] NOT NULL,
  documento jsonb NOT NULL
);

CREATE TABLE norma (
  id               text PRIMARY KEY,
  nome             text NOT NULL,
  nos_referenciais boolean NOT NULL,
  verificar        boolean NOT NULL,
  registro_id      text UNIQUE,
  versao           text NOT NULL,
  documento        jsonb NOT NULL
);

CREATE TABLE playbook (
  id        text PRIMARY KEY,
  nome      text NOT NULL,
  versao    text NOT NULL,
  documento jsonb NOT NULL
);

CREATE TABLE acao (
  catalogo_id     text PRIMARY KEY,
  tipo            text NOT NULL,
  horizonte       text,
  texto           text NOT NULL,
  verificar       boolean NOT NULL,
  meios_pagamento text[],
  versao          text NOT NULL,
  documento       jsonb NOT NULL
);

CREATE TABLE pergunta (
  id        text PRIMARY KEY,
  ordem     integer NOT NULL,
  camada    integer NOT NULL,
  funcao    text NOT NULL,
  peso      integer NOT NULL CHECK (peso > 0),
  critica   boolean NOT NULL,
  familias  text[] NOT NULL,
  versao    text NOT NULL,
  documento jsonb NOT NULL
);
