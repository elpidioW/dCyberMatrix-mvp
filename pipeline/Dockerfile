# Imagem da pipeline. Construir a partir da raiz do repositório, porque a pipeline lê conteudo/:
#   docker build -f pipeline/Dockerfile -t dcybermatrix-pipeline .
FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app/pipeline
COPY pipeline/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY conteudo /app/conteudo
COPY pipeline/app ./app
COPY pipeline/dados ./dados
# "::" escuta em IPv6 e IPv4 (a rede privada do Railway pode ser só IPv6).
# Motor por regras: não precisa do Ollama nem da VPN. Para o modelo, PIPELINE_MOTOR=auto e OLLAMA_HOST.
ENV PIPELINE_HOST=:: PIPELINE_PORTA=8770 PIPELINE_MOTOR=regras
RUN useradd --system --no-create-home pipeline
USER pipeline
EXPOSE 8770
CMD ["python", "-m", "app.servidor"]
