terraform {
  required_version = ">= 1.6"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
  }

  # Estado local (terraform.tfstate, fora do git pelo .gitignore da raiz). Para a equipe toda aplicar, troque por um
  # backend S3 com bloqueio; o estado guarda o IP e os ids da infraestrutura.
}

provider "aws" {
  region = var.regiao

  default_tags {
    tags = {
      Projeto       = "dcybermatrix"
      Ambiente      = var.ambiente
      GerenciadoPor = "terraform"
    }
  }
}

