import type { Pagina } from '../rotas';

export const paginaNaoEncontrada: Pagina = (main) => {
  document.title = 'Página não encontrada · dCyberMatrix';
  main.innerHTML = `
<div class="dc-pilha dc-pilha--larga topo">
  <p class="dc-sobretitulo">Erro 404</p>
  <h1 class="dc-titulo-pagina">Esta página não existe</h1>
  <p class="dc-lead">Confira o endereço ou volte ao início.</p>
  <div class="dc-linha">
    <a class="dc-botao" href="/">Relatar um problema</a>
    <a class="dc-botao dc-botao--secundario" href="/acompanhar">Abrir um protocolo</a>
  </div>
</div>`;
};
