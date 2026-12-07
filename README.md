<div align="center">
  <img src="assets/brand/logo.png" alt="Insta DM Sender" width="120" />

  <h1>Insta DM Sender</h1>

  <p>Extensão para Google Chrome que cria, organiza e envia campanhas de mensagens pela DM do Instagram Web, com modelos, listas de destinatários, blacklist e envio no ritmo que você controla.</p>

  <p>
    <img alt="Manifest V3" src="https://img.shields.io/badge/Manifest-V3-4285F4?logo=googlechrome&logoColor=white" />
    <img alt="JavaScript" src="https://img.shields.io/badge/JavaScript-ES2022%20modules-F7DF1E?logo=javascript&logoColor=black" />
    <img alt="Sem dependências" src="https://img.shields.io/badge/runtime-zero%20depend%C3%AAncias-2ea44f" />
  </p>
</div>

---

> [!IMPORTANT]
> **Não existe API oficial para isso.** A API de mensagens da Meta (Instagram Messaging) só deixa contas
> profissionais **responderem** quem escreveu primeiro, dentro de 24 horas. Ela não permite começar conversas com
> seguidores nem listar seguidores. Por isso a extensão trabalha **na sua própria sessão do Instagram Web**: abre a
> conversa, escreve e envia como você faria, uma mensagem por vez.
>
> Os [Termos de Uso](https://help.instagram.com/581066165581870) do Instagram proíbem spam e automação não
> autorizada. Envie só para quem espera falar com você, mantenha o ritmo lento e respeite a blacklist. O uso é por
> sua conta e risco: a conta pode ser limitada ou bloqueada.

## Funcionalidades

**Mensagem**
- Editor com variáveis `{nome}`, `{nome_completo}` e `{usuario}`, contador de caracteres (limite de 1000 da DM) e aviso de variável desconhecida.
- Imagem opcional: escolha, arraste ou cole uma imagem no editor. Ela vai junto com o texto (ou sozinha) para cada pessoa. JPG e PNG de até 8 MB são enviados como estão. Outros formatos (WebP, GIF, AVIF…), arquivos maiores e imagens com mais de 4096 px viram JPG. Quem não te segue recebe a mensagem como solicitação, e o Instagram só entrega texto até a pessoa aceitar: a extensão confere a conversa e avisa “só o texto chegou”.
- Pré-visualização no visual da DM do Instagram, com o primeiro destinatário da lista.
- Modelos salvos para reutilizar, com o texto e a imagem. O rascunho fica salvo enquanto você escreve.

**Destinatários**
- Públicos do Instagram: **Seguidores e seguindo** (quem segue você e você segue de volta), **Seguindo** ou **Seguidores**. As listas são carregadas da sua conta e podem ser interrompidas e retomadas.
- Importação de **CSV** e **XLSX**: encontra a coluna de usuários sozinha (`@usuario`, link do perfil ou só o nome de usuário), remove repetidos e mostra quantos valores eram inválidos.
- Também dá para colar uma lista de usuários.
- Tudo é juntado numa lista só, sem repetidos, com busca, filtros e marcar/desmarcar por pessoa.

**Blacklist**
- Quem está na blacklist **nunca** recebe mensagens, mesmo estando numa planilha ou nas listas do Instagram. A checagem é feita de novo na hora de cada envio.
- Adicione à mão, por arquivo ou direto da lista de destinatários.

**Envio**
- Revisão antes de começar: mensagem, número de destinatários, quem fica de fora, duração estimada e a lista final, onde ainda dá para tirar pessoas.
- Envio um por vez, com intervalo aleatório entre mensagens e limites por hora e por dia.
- Progresso em tempo real (enviadas, pendentes, falhas e puladas), com **Pausar**, **Continuar** e **Cancelar**, no painel e no popup do ícone.
- Pausa sozinho se o Instagram mostrar “Tente novamente mais tarde”.
- Continua sozinho depois de uma recarga da página.
- Pula quem já recebeu mensagem em campanhas anteriores (opcional).
- **Reenviar falhas** cria uma nova campanha só com quem falhou.

**Histórico**
- Cada campanha concluída ou cancelada fica salva com mensagem, ritmo, resultado por pessoa e erros.
- Exporta CSV (abre certo no Excel em português) e permite reusar a mensagem.

## Instalação

1. Abra `chrome://extensions` e ative o **Modo do desenvolvedor**.
2. Clique em **Carregar sem compactação** e escolha a pasta **`extension/`**.
3. Fixe o ícone do Insta DM Sender na barra de ferramentas.

## Como usar

1. Entre no <https://www.instagram.com> e clique no ícone da extensão. Ou use o botão flutuante no canto inferior direito. Arraste o botão flutuante para qualquer lugar da tela: ele fica onde você soltar, em todas as abas.
2. **Mensagem**: escreva o texto, use as variáveis, adicione uma imagem se quiser e confira a pré-visualização. Salve como modelo se quiser reusar.
3. **Destinatários**: escolha um público e clique em **Carregar do Instagram**, ou importe uma planilha, ou faça os dois. Desmarque quem não deve receber.
4. **Blacklist**: adicione quem nunca deve receber.
5. **Envio**: ajuste o ritmo, abra **Revisar a lista final** e clique em **Iniciar envio**.

Deixe a aba do Instagram aberta e visível durante o envio. Com a aba escondida o envio espera, porque o Instagram
não carrega a página direito em segundo plano.

### Planilhas

| Aceito | Detalhes |
| --- | --- |
| `.xlsx` | Todas as abas são lidas. |
| `.csv`, `.txt` | Separador `;`, `,` ou tab. UTF-8 ou Windows-1252 (o “CSV” do Excel no Windows). |
| `.xls` | Não suportado: salve como `.xlsx` ou `.csv`. |

A coluna de usuários é reconhecida pelo cabeçalho (`usuario`, `instagram`, `perfil`, `@`, `link`…) ou, sem
cabeçalho, pelo conteúdo. Uma coluna `nome` vira o `{nome}` da mensagem. Exemplo:

```csv
nome;usuario
Ana Souza;@ana.souza
Bruno Lima;https://www.instagram.com/bruno_lima/
```

### Variáveis

| Variável | Vira | Sem nome conhecido |
| --- | --- | --- |
| `{nome}` | Primeiro nome, com inicial maiúscula (`Ana`) | o usuário (`ana.souza`) |
| `{nome_completo}` | Nome completo (`Ana Souza`) | o usuário |
| `{usuario}` | `@ana.souza` | — |

## Ritmo e limites

O Instagram não publica limites oficiais para mensagens. Os padrões são conservadores e os campos não aceitam
valores fora das faixas abaixo.

| Ajuste | Padrão | Faixa permitida |
| --- | --- | --- |
| Intervalo entre mensagens | 60 a 120 s (aleatório) | 30 a 900 s |
| Limite por hora | 15 | 1 a 30 |
| Limite por dia (24 h corridas) | 40 | 1 a 120 |

Outras proteções:

- **Aviso de limite do Instagram** (“Tente novamente mais tarde”): a campanha pausa na hora. Por 24 horas, continuar ou começar outra campanha pede confirmação.
- **Sem envio duplicado**: uma mensagem que pode ter saído nunca é reenviada automaticamente. A pessoa fica como falha com o aviso “confira a conversa”.
- **Perfis que não existem ou não aceitam mensagens** viram falha sem novas tentativas.
- **Erros seguidos**: depois de 3, a página recarrega e o envio continua, esperando cada vez mais entre as recargas (1 → 30 min).
- **Uma campanha por vez**, enviada por uma única aba. Comandos de outras abas e do popup são repassados para ela.

## Como funciona

```mermaid
flowchart LR
    A[Próximo destinatário pendente] --> B{Na blacklist?}
    B -- sim --> P[Pula] --> A
    B -- não --> C{Limite por hora<br/>ou por dia?}
    C -- sim --> W[Espera a janela liberar] --> C
    C -- não --> D[Nova mensagem → busca o @usuario<br/>→ abre a conversa]
    D --> E{Conversa certa e<br/>aceita mensagens?}
    E -- não --> F[Falha] --> I
    E -- sim --> G[Escreve e envia<br/>e confere na conversa]
    G --> H{Aviso de limite?}
    H -- sim --> Z[Pausa a campanha]
    H -- não --> I[Salva o progresso<br/>e espera o intervalo] --> A
```

As listas de seguidores e de quem você segue são lidas pelas mesmas chamadas que o Instagram Web faz ao abrir essas
listas, com a sua sessão, página por página e com pausa entre as páginas. Nada é enviado para outro servidor: tudo
fica no `chrome.storage` do seu navegador.

## Arquitetura

```
extension/                       ← pasta carregada no navegador
├── manifest.json
├── background/
│   └── service-worker.js        timers sem throttling, id da aba, repasse de comandos, contador no ícone
├── popup/                       resumo da campanha, Pausar/Continuar/Cancelar e "Abrir painel"
├── shared/
│   ├── constants.js             chaves do storage e URLs
│   ├── messages.js              contrato de mensagens worker ⇄ popup ⇄ content script
│   ├── campaign.js              modelo da campanha (puro e serializável)
│   └── styles/                  tokens de design e componentes usados pelo painel e pelo popup
└── content/
    ├── loader.js                content script clássico que carrega os módulos (import dinâmico)
    ├── main.js                  composição: estado, painel, telas e envio
    ├── core/                    infraestrutura: config, storage, runtime, logger, utils
    ├── instagram/               tudo que depende do Instagram
    │   ├── selectors.js         seletores e textos reconhecidos (PT/EN/ES), em um só lugar
    │   ├── dom.js               cliques simulados e busca por texto
    │   ├── direct.js            Nova mensagem → busca → conversa → envio
    │   ├── composer.js          campo de mensagem: escrever (colar, com digitação de reserva) e anexar a imagem
    │   └── api.js               leitura das listas de seguidores e seguindo
    ├── import/                  planilhas sem dependências
    │   ├── zip.js               leitor de ZIP (DecompressionStream)
    │   ├── xlsx.js              leitor de XLSX
    │   ├── csv.js               leitor e gerador de CSV
    │   ├── usernames.js         reconhece @usuario, links e nomes de usuário
    │   └── importer.js          detecta a coluna, remove repetidos e conta inválidos
    ├── campaign/                regra de negócio
    │   ├── sender.js            laço de envio, pausa, retomada, recarga e comandos
    │   ├── rate-limiter.js      janelas por hora e por dia, estimativa de duração
    │   ├── audience.js          público = segmento + planilhas − blacklist − desmarcados
    │   ├── audience-loader.js   carregamento das listas do Instagram, retomável
    │   ├── template.js          variáveis da mensagem
    │   ├── image.js             leitura da imagem escolhida e conversão para JPG
    │   ├── settings.js          ritmo de envio e suas faixas
    │   └── run-control.js       parada, contagem regressiva e pausa com aba escondida
    ├── app/
    │   ├── stores.js            uma chave do chrome.storage por assunto
    │   ├── images.js            imagens das mensagens, uma chave por imagem, com limpeza das sem uso
    │   └── state.js             estado da aplicação, sincronizado entre abas
    └── ui/
        ├── panel.html           marcação do painel (6 telas)
        ├── panel.css            estilos do painel (BEM)
        ├── panel.js             Shadow DOM, abas, janela de confirmação
        ├── launcher-drag.js     botão flutuante arrastável, com a posição salva
        ├── views/               uma classe por tela: início, mensagem, destinatários, blacklist, envio, histórico
        ├── render.js            criação de elementos e listas em lotes
        └── texts.js             todos os textos da interface
assets/brand/                    logo original (fonte dos ícones)
```

### Decisões técnicas

| Decisão | Por quê |
| --- | --- |
| **Automação da interface, não API** | Não há API autorizada para iniciar DMs com seguidores. A extensão usa a sessão do próprio usuário, com os limites acima. |
| **Camada `instagram/` isolada** | Quando o Instagram muda o layout, a correção fica em `selectors.js`, `direct.js` e `composer.js`. |
| **Uma campanha, uma aba** | O progresso fica no `chrome.storage` com número de revisão. Só a aba que envia altera a campanha, e as outras repassam comandos para ela. |
| **Nunca reenviar depois do clique em Enviar** | Se não der para confirmar o envio, a pessoa vira falha em vez de correr o risco de receber duas vezes. |
| **Planilhas sem bibliotecas** | ZIP com `DecompressionStream` e XML com `DOMParser`: nada de código de terceiros com acesso ao Instagram. |
| **Imagem em chave própria** | Rascunho, modelos, campanha e histórico guardam só a referência da imagem. Os dados ficam em `igdsImage:<id>`, com o id calculado pelo conteúdo, então a mesma imagem é salva uma vez só. A campanha, que é salva a cada envio, continua pequena. |
| **Imagem antes do texto, no mesmo envio** | A extensão anexa a imagem uma única vez, pelo botão de foto do Instagram (ou colando, quando não há botão), escreve o texto e envia tudo junto. Imagens que ficaram anexadas na conversa são tiradas antes; se não der para tirar, nada é enviado. Se a imagem não anexar duas vezes seguidas, a campanha pausa em vez de marcar todo mundo como falha. Depois do envio, a imagem precisa aparecer e continuar na conversa: sair do campo de mensagem não basta, porque o Instagram descarta a imagem de uma solicitação de mensagem. |
| **Shadow DOM** no painel | O CSS do Instagram não afeta o painel, e o nosso não afeta o Instagram. |
| **ES modules via `import()` dinâmico** | Content scripts do MV3 não podem ser módulos. Um `loader.js` mínimo carrega o app modular. |
| **`sleep` pelo service worker** | O navegador desacelera os timers de abas em segundo plano; os do worker continuam normais. |
| **Zero dependências em runtime** | Nada de build: o que está em `extension/` é exatamente o que roda. |

## Desenvolvimento

A extensão não tem etapa de build: edite os arquivos em `extension/` e clique em **Recarregar** em `chrome://extensions`.

```bash
# lint e formatação (precisa de Node.js)
npm install
npm run lint
npm run format
```

## Autor

Feito por **Elias Henrique**.

<a href="https://www.linkedin.com/in/elias-henrique-silva-a1597a443/"><img alt="LinkedIn" src="https://img.shields.io/badge/LinkedIn-Elias%20Henrique-0A66C2?logo=linkedin&logoColor=white" /></a>

### Apoie o projeto

Se a extensão te ajudou, me manda um Pix 😄

```text
0df18c80-055f-4488-8b9b-8f1326c68240
```

## Aviso

Projeto pessoal, sem vínculo com o Instagram ou a Meta. Ele automatiza a interface web do Instagram, então uma mudança
no layout pode quebrá-lo. Mensagens em massa não solicitadas podem violar os Termos de Uso do Instagram e levar a
limitações ou ao bloqueio da conta. Use por sua conta e risco.
