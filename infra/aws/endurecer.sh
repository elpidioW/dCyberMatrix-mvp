#!/bin/bash
# Endurecimento do host. Idempotente: pode rodar de novo a qualquer momento.
# Uso, da sua máquina:  ssh -i CHAVE ubuntu@IP 'sudo bash -s' < infra/aws/endurecer.sh
# (ou cole no terminal do SSM). Se o sshd recusar a configuração nova, nada muda e o script para.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "rode como root (sudo)"; exit 1; }

# --- SSH: só chave, só o usuário ubuntu, sem encaminhamentos --------------------------------------------------------
# O security group já limita a porta 22 aos cidrs_admin. "10-" vem antes do 60-cloudimg-settings.conf, e no sshd vale
# o primeiro valor lido. MaxAuthTries 3: use IdentitiesOnly=yes no cliente, senão o agente gasta as tentativas com
# outras chaves.
cat > /etc/ssh/sshd_config.d/10-dcybermatrix.conf <<'CONF'
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
AuthenticationMethods publickey
PubkeyAuthentication yes
AllowUsers ubuntu
MaxAuthTries 3
MaxSessions 4
LoginGraceTime 20
ClientAliveInterval 300
ClientAliveCountMax 2
X11Forwarding no
AllowAgentForwarding no
AllowTcpForwarding no
PermitTunnel no
LogLevel VERBOSE
CONF
if sshd -t; then
  systemctl reload ssh || systemctl restart ssh
else
  rm -f /etc/ssh/sshd_config.d/10-dcybermatrix.conf
  echo "sshd recusou a configuração; nada foi aplicado"; exit 1
fi

# --- Kernel: sem redirecionamentos nem roteamento pela origem; sem vazar endereços do kernel ------------------------
# ip_forward fica como está: o Docker precisa dele.
cat > /etc/sysctl.d/90-dcybermatrix.conf <<'CONF'
net.ipv4.conf.all.accept_redirects = 0
net.ipv4.conf.default.accept_redirects = 0
net.ipv6.conf.all.accept_redirects = 0
net.ipv6.conf.default.accept_redirects = 0
net.ipv4.conf.all.send_redirects = 0
net.ipv4.conf.default.send_redirects = 0
net.ipv4.conf.all.accept_source_route = 0
net.ipv6.conf.all.accept_source_route = 0
net.ipv4.conf.all.log_martians = 1
net.ipv4.icmp_echo_ignore_broadcasts = 1
net.ipv4.tcp_syncookies = 1
kernel.kptr_restrict = 2
kernel.dmesg_restrict = 1
kernel.unprivileged_bpf_disabled = 1
net.core.bpf_jit_harden = 2
fs.protected_hardlinks = 1
fs.protected_symlinks = 1
fs.suid_dumpable = 0
CONF
sysctl --system >/dev/null

# --- Atualizações de segurança automáticas (sem reinício automático: reinicie numa janela combinada) ---------------
cat > /etc/apt/apt.conf.d/20auto-upgrades <<'CONF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
APT::Periodic::AutocleanInterval "7";
CONF
cat > /etc/apt/apt.conf.d/52dcybermatrix-upgrades <<'CONF'
Unattended-Upgrade::Remove-Unused-Kernel-Packages "true";
Unattended-Upgrade::Remove-Unused-Dependencies "true";
Unattended-Upgrade::Automatic-Reboot "false";
CONF
systemctl enable --now unattended-upgrades >/dev/null

# --- Docker: sem escalada de privilégio nos contêineres; contêineres seguem de pé se o daemon reiniciar -----------
cat > /etc/docker/daemon.json <<'JSON'
{
  "log-driver": "json-file",
  "log-opts": { "max-size": "20m", "max-file": "5" },
  "no-new-privileges": true,
  "live-restore": true,
  "userland-proxy": false
}
JSON
systemctl restart docker

# --- Serviços que a máquina não usa ----------------------------------------------------------------------------------
for s in ModemManager.service multipathd.service multipathd.socket; do
  systemctl disable --now "$s" >/dev/null 2>&1 || true
done

echo "endurecimento aplicado"
sshd -T | grep -E '^(permitrootlogin|passwordauthentication|allowusers|maxauthtries|allowtcpforwarding|x11forwarding) '
