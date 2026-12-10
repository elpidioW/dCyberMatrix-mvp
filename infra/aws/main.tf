locals {
  nome = "dcybermatrix-${var.ambiente}"
}

# Ubuntu 24.04 LTS (x86_64). O cliente da VPN da UFG é o OpenVPN, que também roda em ARM; x86 por ser o tipo elegível da conta.
data "aws_ssm_parameter" "ubuntu" {
  name = "/aws/service/canonical/ubuntu/server/24.04/stable/current/amd64/hvm/ebs-gp3/ami-id"
}

# VPC padrão da conta: basta para uma instância pública. Se a conta não tiver VPC padrão, crie uma e troque aqui.
data "aws_vpc" "padrao" {
  default = true
}

data "aws_subnets" "padrao" {
  filter {
    name   = "vpc-id"
    values = [data.aws_vpc.padrao.id]
  }
  filter {
    name   = "default-for-az"
    values = ["true"]
  }
}

resource "aws_security_group" "app" {
  name        = local.nome
  description = "dCyberMatrix: HTTPS publico; SSH so dos enderecos de administracao"
  vpc_id      = data.aws_vpc.padrao.id

  ingress {
    description      = "HTTP (redireciona para HTTPS e valida o certificado)"
    from_port        = 80
    to_port          = 80
    protocol         = "tcp"
    cidr_blocks      = ["0.0.0.0/0"]
    ipv6_cidr_blocks = ["::/0"]
  }

  ingress {
    description      = "HTTPS"
    from_port        = 443
    to_port          = 443
    protocol         = "tcp"
    cidr_blocks      = ["0.0.0.0/0"]
    ipv6_cidr_blocks = ["::/0"]
  }

  dynamic "ingress" {
    for_each = length(var.cidrs_admin) > 0 ? [1] : []
    content {
      description = "SSH de administracao"
      from_port   = 22
      to_port     = 22
      protocol    = "tcp"
      cidr_blocks = var.cidrs_admin
    }
  }

  egress {
    description      = "Saida (pacotes, imagens, VPN e certificados)"
    from_port        = 0
    to_port          = 0
    protocol         = "-1"
    cidr_blocks      = ["0.0.0.0/0"]
    ipv6_cidr_blocks = ["::/0"]
  }
}

# Acesso pelo Session Manager (SSM): terminal na instância sem abrir a porta 22.
resource "aws_iam_role" "app" {
  name = local.nome
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "ec2.amazonaws.com" }
      Action    = "sts:AssumeRole"
    }]
  })
}

resource "aws_iam_role_policy_attachment" "ssm" {
  role       = aws_iam_role.app.name
  policy_arn = "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore"
}

resource "aws_iam_instance_profile" "app" {
  name = local.nome
  role = aws_iam_role.app.name
}

resource "aws_key_pair" "admin" {
  count      = var.chave_ssh_publica == "" ? 0 : 1
  key_name   = local.nome
  public_key = var.chave_ssh_publica
}

resource "aws_instance" "app" {
  ami                    = data.aws_ssm_parameter.ubuntu.value
  instance_type          = var.tipo_instancia
  subnet_id              = sort(data.aws_subnets.padrao.ids)[0]
  vpc_security_group_ids = [aws_security_group.app.id]
  iam_instance_profile   = aws_iam_instance_profile.app.name
  key_name               = var.chave_ssh_publica == "" ? null : aws_key_pair.admin[0].key_name

  user_data = file("${path.module}/user_data.sh")

  metadata_options {
    http_tokens                 = "required" # IMDSv2
    http_endpoint               = "enabled"
    http_put_response_hop_limit = 1 # só o host alcança o IMDS; os contêineres não pegam as credenciais do papel
  }

  root_block_device {
    volume_type           = "gp3"
    volume_size           = var.disco_gb
    encrypted             = true
    delete_on_termination = true
  }

  # Só os tipos t* têm créditos de CPU; "standard" evita cobrança extra por pico. Com carga constante alta, troque o tipo.
  dynamic "credit_specification" {
    for_each = startswith(var.tipo_instancia, "t") ? [1] : []
    content {
      cpu_credits = "standard"
    }
  }

  tags = {
    Name = local.nome
  }

  lifecycle {
    # Uma AMI nova do Ubuntu não deve recriar a máquina (e apagar o banco) num apply qualquer.
    ignore_changes = [ami, user_data]
  }
}

resource "aws_eip" "app" {
  domain   = "vpc"
  instance = aws_instance.app.id

  tags = {
    Name = local.nome
  }
}
