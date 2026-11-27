// Tema claro/escuro e estados de exemplo das telas de referência.
// Sem dependências. Ordem de prioridade do tema: ?tema= na URL > escolha salva > sistema.
(function () {
  var raiz = document.documentElement;
  var CHAVE = "dc-tema";

  function sistemaEscuro() {
    return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  }

  function temaAtual() {
    return raiz.getAttribute("data-tema") || (sistemaEscuro() ? "escuro" : "claro");
  }

  function aplicar(tema, salvar) {
    raiz.setAttribute("data-tema", tema);
    if (salvar) { try { localStorage.setItem(CHAVE, tema); } catch (e) { /* modo privado */ } }
    var botoes = document.querySelectorAll("[data-alternar-tema]");
    for (var i = 0; i < botoes.length; i++) {
      // Rótulo fixo ("Tema escuro"); o estado vai em aria-pressed.
      botoes[i].setAttribute("aria-pressed", String(tema === "escuro"));
    }
  }

  var daUrl = new URLSearchParams(location.search).get("tema");
  var salvo = null;
  try { salvo = localStorage.getItem(CHAVE); } catch (e) { /* modo privado */ }
  if (daUrl === "claro" || daUrl === "escuro") raiz.setAttribute("data-tema", daUrl);
  else if (salvo === "claro" || salvo === "escuro") raiz.setAttribute("data-tema", salvo);

  document.addEventListener("DOMContentLoaded", function () {
    aplicar(temaAtual(), false);
  });

  document.addEventListener("click", function (ev) {
    var botaoTema = ev.target.closest("[data-alternar-tema]");
    if (botaoTema) {
      aplicar(temaAtual() === "escuro" ? "claro" : "escuro", true);
      return;
    }
    // Estado de exemplo: opções de resposta guiada (uma por grupo)
    var opcao = ev.target.closest("[data-opcao-exemplo]");
    if (opcao) {
      var grupo = opcao.closest("[data-grupo-exemplo]") || opcao.parentElement;
      var irmas = grupo.querySelectorAll("[data-opcao-exemplo]");
      for (var j = 0; j < irmas.length; j++) irmas[j].setAttribute("aria-pressed", "false");
      opcao.setAttribute("aria-pressed", "true");
    }
  });
})();
