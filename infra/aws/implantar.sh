#!/usr/bin/env bash
# Envia o repositório para a EC2 e sobe (ou atualiza) os contêineres.
# Uso, da raiz do repositório:  infra/aws/implantar.sh ubuntu@IP [caminho/da/chave]
# Precisa de SSH liberado (cidrs_admin + chave_ssh_publica no Terraform) e de infra/aws/app/.env preenchido.
set -euo pipefail

destino="${1:?uso: infra/aws/implantar.sh ubuntu@IP [chave]}"
chave="${2:-}"
raiz="$(cd "$(dirname "$0")/../.." && pwd)"
ssh_opts=(-o StrictHostKeyChecking=accept-new -o IdentitiesOnly=yes)  # sshd aceita só 3 tentativas
[ -n "$chave" ] && ssh_opts+=(-i "$chave")

[ -f "$raiz/infra/aws/app/.env" ] || { echo "falta infra/aws/app/.env (copie de .env.example)"; exit 1; }

# O .env da produção vai; nenhum outro .env, estado do Terraform, dependência local ou material de design.
rsync -az --delete -e "ssh ${ssh_opts[*]}" \
  --include='infra/aws/app/.env' \
  --exclude='.git/' --exclude='node_modules/' --exclude='.venv/' --exclude='__pycache__/' --exclude='dist/' \
  --exclude='.env' --exclude='.env.*' --exclude='*.tfstate*' --exclude='*.tfvars' --exclude='.terraform/' \
  --exclude='design/_revisar/' --exclude='design/_ferramentas/' \
  "$raiz/" "$destino:/opt/dcybermatrix/repo/"

ssh "${ssh_opts[@]}" "$destino" '
  set -e
  cd /opt/dcybermatrix/repo/infra/aws/app
  chmod 600 .env
  docker compose -f docker-compose.prod.yml --env-file .env up -d --build
  docker compose -f docker-compose.prod.yml ps
'
