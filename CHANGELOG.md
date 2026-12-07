# Changelog

Formato baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/).

## [Não lançado]

### Adicionado
- Imagem na mensagem: escolha, arraste ou cole uma imagem na aba Mensagem. Ela aparece na pré-visualização, fica
  salva no modelo, vai para cada destinatário junto com o texto (ou sozinha) e aparece no histórico, inclusive no
  “Reusar mensagem”. Formatos fora de JPG/PNG, arquivos acima de 8 MB e imagens acima de 4096 px viram JPG.
- Se o Instagram não aceitar a imagem duas vezes seguidas, o envio pausa com o motivo, sem gastar a lista.
- Depois do envio, a extensão confere se a imagem apareceu na conversa. Quem não te segue recebe uma solicitação de
  mensagem, que o Instagram deixa só com texto: nesse caso a pessoa fica como enviada com o aviso “só o texto
  chegou”, e uma mensagem só com imagem conta como falha.
- O botão flutuante pode ser arrastado para qualquer lugar da tela. Ele fica onde você soltar (preso ao canto mais
  próximo, para não sumir quando a janela muda de tamanho) e na mesma posição em todas as abas do Instagram. Um
  clique sem arrastar continua abrindo o painel.

### Alterado
- O botão flutuante começa mais acima (168 px do rodapé), acima do botão “Mensagens” do Instagram e do Insta DM
  Cleaner e abaixo do Insta Follow Manager, para os três não ficarem um em cima do outro.

### Corrigido
- Seleção do perfil na janela “Nova mensagem”: o clique vai para o resultado mais recente da busca, usa a caixa de
  marcação quando o clique na linha não pega, aceita a conversa que o Instagram abre direto e reconhece o botão
  “Conversa” (nome atual em português) além de “Bate-papo” e variações. Quando ainda assim falha, o motivo aparece
  no erro e o log descreve a janela.
- “Reenviar falhas” repetido não acumula mais “(falhas) (falhas)” no nome da campanha.
- Imagem enviada várias vezes: o anexo é reconhecido pela miniatura na caixa de mensagem (sem depender do nome do
  botão de remover), a imagem é anexada por um único caminho e imagens que ficaram anexadas na conversa são tiradas
  antes do envio. Se não der para tirar, nada é enviado e a campanha pausa com o motivo.
- “A janela Nova mensagem não abriu” logo depois de ir para o Direct: a extensão espera a página carregar e, se a
  janela não abrir, clica de novo uma vez. O log descreve a página quando ainda assim falha.
- “O perfil sumiu da busca”: quando o Instagram desenha a lista de resultados de novo, a extensão espera o
  resultado voltar e ficar parado antes de clicar.

## [1.0.0] — 2026-12-02

Primeira versão do Insta DM Sender, construída sobre a arquitetura do
[Insta DM Cleaner](https://github.com/elias-henrique/Insta-DM-Cleaner): Shadow DOM, módulos ES carregados por um
`loader.js`, camada `instagram/` isolada, timers pelo service worker e progresso que sobrevive a recargas.

### Adicionado
- Painel com seis telas: Início, Mensagem, Destinatários, Blacklist, Envio e Histórico.
- Editor de mensagem com variáveis (`{nome}`, `{nome_completo}`, `{usuario}`), contador, pré-visualização no visual da DM e modelos salvos.
- Públicos do Instagram: Seguidores e seguindo, Seguindo e Seguidores, com carregamento retomável das listas.
- Importação de CSV, XLSX e lista colada, com detecção da coluna de usuários, remoção de repetidos e contagem de inválidos.
- Blacklist com inclusão manual, por arquivo ou a partir da lista de destinatários.
- Revisão da lista final, com exclusão individual, antes de iniciar o envio.
- Envio um por vez com intervalo aleatório e limites por hora e por dia; pausa automática no aviso de limite do Instagram.
- Pausar, Continuar e Cancelar no painel e no popup; retomada automática depois de recarregar a página.
- Histórico de campanhas com resultado por pessoa, exportação em CSV e reuso da mensagem.
- Popup do ícone com o progresso da campanha e contador de pendentes no ícone.
