variable "regiao" {
  description = "Região da AWS. São Paulo (sa-east-1) manteria os relatos no Brasil, mas a SCP da conta do projeto a nega."
  type        = string
  default     = "us-east-2"
}

variable "ambiente" {
  description = "Nome do ambiente, usado nas tags e nos nomes dos recursos."
  type        = string
  default     = "demo"
}

variable "tipo_instancia" {
  description = "Back, PostgreSQL, pipeline e VPN somam cerca de 1,5 GB; o modelo roda na L40S, não aqui."
  type        = string
  default     = "c7i-flex.large" # Free Tier da conta; t3.medium é recusado
}

variable "disco_gb" {
  description = "Disco raiz (gp3, cifrado): sistema, imagens Docker e banco."
  type        = number
  default     = 30
}

variable "cidrs_admin" {
  description = "Endereços que podem abrir SSH (ex.: [\"203.0.113.10/32\"]). Vazio: sem porta 22, acesso só pelo SSM."
  type        = list(string)
  default     = []
}

variable "chave_ssh_publica" {
  description = "Chave pública para o usuário ubuntu (conteúdo do .pub). Vazio: sem par de chaves."
  type        = string
  default     = ""
}

variable "dominio_back" {
  description = "Nome completo do back, ex.: api.exemplo.com.br. O registro A é criado à mão no DNS, apontando para ip_publico."
  type        = string
}
