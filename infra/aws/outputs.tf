output "ip_publico" {
  description = "Elastic IP da instância."
  value       = aws_eip.app.public_ip
}

output "instancia_id" {
  value = aws_instance.app.id
}

output "url_back" {
  description = "Vai em VITE_API_URL no projeto da Vercel."
  value       = "https://${var.dominio_back}"
}

output "terminal_ssm" {
  description = "Terminal sem SSH (precisa do AWS CLI e do plugin do Session Manager)."
  value       = "aws ssm start-session --region ${var.regiao} --target ${aws_instance.app.id}"
}

output "ssh" {
  value = length(var.cidrs_admin) > 0 && var.chave_ssh_publica != "" ? "ssh ubuntu@${aws_eip.app.public_ip}" : "SSH desligado (use terminal_ssm)"
}
