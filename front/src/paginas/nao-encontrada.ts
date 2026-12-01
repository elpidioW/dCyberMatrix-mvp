import type { Pagina } from '../rotas';
import { cabecalho } from '../ui';

export const paginaNaoEncontrada: Pagina = (main) => {
  document.title = 'Página não encontrada · dCyberMatrix';
  main.innerHTML = `${cabecalho('Erro 404', 'Esta página não existe', 'Confira o endereço ou escolha um módulo na barra lateral.')}
<div class="dc-linha"><a class="dc-botao" href="/">Ir para o painel</a><a class="dc-botao dc-botao--secundario" href="/relatar">Relatar incidente</a></div>`;
};
