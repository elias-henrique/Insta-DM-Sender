/** User-facing copy (pt-BR), kept in one place. */

const plural = (count, one, many) => `${count.toLocaleString("pt-BR")} ${count === 1 ? one : many}`;

export const TEXT = Object.freeze({
  logCopied: "Log copiado para a área de transferência.",
  logCopyFailed: "Não consegui copiar o log.",
  hiddenTab: "⏸ Envio em pausa: volte para a aba do Instagram (com a aba escondida o envio não continua).",

  // ───────── dashboard ─────────
  noCampaign: "Nenhuma campanha em andamento",
  noCampaignHint: "Escreva a mensagem, escolha os destinatários e inicie o envio.",
  sentLast24h: (count, limit) => `de ${limit} no limite diário`,
  stepMessageDone: (length) => `${plural(length, "caractere", "caracteres")}`,
  stepMessageTodo: "Ainda vazia",
  stepMessageImage: "com imagem",
  stepMessageImageOnly: "Só a imagem",
  stepRecipientsDone: (count) => `${plural(count, "destinatário selecionado", "destinatários selecionados")}`,
  stepRecipientsTodo: "Ninguém selecionado",
  stepCampaignActive: "Campanha em andamento",
  stepCampaignTodo: "Confira a lista e o ritmo de envio",
  noHistory: "Nenhuma campanha enviada ainda.",

  // ───────── message editor ─────────
  noTemplate: "— Mensagem sem modelo —",
  defaultTemplateName: (number) => `Modelo ${number}`,
  templateSaved: (name) => `Modelo “${name}” salvo.`,
  templateDeleted: (name) => `Modelo “${name}” excluído.`,
  messageEmpty: "Escreva a mensagem ou adicione uma imagem primeiro.",
  messageTooLong: (max) => `A mensagem passou de ${max} caracteres, o limite da DM do Instagram.`,
  unknownVariables: (tokens) => `Não reconheço ${tokens.join(", ")}: será enviado como está escrito.`,
  previewFor: (username) => `para @${username}`,
  previewSample: "exemplo",
  previewEmpty: "Sua mensagem aparece aqui.",
  imageReading: "Lendo a imagem…",
  imageAttached: (name, converted) => `Imagem “${name}” adicionada${converted ? " (convertida para JPG)" : ""}.`,
  imageRemoved: "Imagem tirada da mensagem.",
  imageFailed: (name, reason) => `Não consegui usar “${name}”: ${reason}.`,
  imageSaveFailed: "não consegui salvar a imagem na extensão",
  imageMissing: "A imagem da mensagem não está mais salva. Escolha a imagem de novo na aba Mensagem.",
  imageLabel: (name) => `📷 ${name}`,
  confirmDiscardDraft: {
    title: "Descartar alterações?",
    body: "A mensagem no editor tem alterações que não foram salvas em um modelo.",
    confirmLabel: "Descartar",
  },
  confirmDeleteTemplate: (name) => ({
    title: "Excluir modelo?",
    body: `O modelo “${name}” será excluído. O texto continua no editor.`,
    confirmLabel: "Excluir",
    danger: true,
  }),

  // ───────── recipients ─────────
  segmentHints: {
    mutual: "Perfis que seguem você e que você também segue.",
    following: "Perfis que você segue.",
    followers: "Perfis que seguem você.",
    none: "Só os perfis das planilhas importadas.",
  },
  listName: { followers: "seguidores", following: "seguindo" },
  listSummary: (name, list) =>
    `${name}: ${plural(list.users.length, "perfil", "perfis")}${list.complete ? "" : " (incompleto)"}`,
  listsNotLoaded: "As listas ainda não foram carregadas do Instagram.",
  listsLoading: (name, count) => `Carregando ${name}… ${count.toLocaleString("pt-BR")} até agora`,
  listsLoaded: "Listas carregadas.",
  listsStopped: "Carregamento interrompido. O que já veio foi salvo; clique em “Continuar” para seguir.",
  listsRateLimited:
    "O Instagram pediu para esperar antes de carregar mais perfis. O que já veio foi salvo; tente continuar mais tarde.",
  listsLoginRequired: "Entre na sua conta do Instagram nesta aba e tente de novo.",
  listsFailed: (message) => `Não consegui carregar a lista (${message}).`,
  loadButton: "Carregar do Instagram",
  continueButton: "Continuar carregando",
  refreshButton: "Atualizar",
  importResult: (source, result, added) =>
    `${source}: ${plural(result.users.length, "perfil", "perfis")}` +
    (added !== result.users.length ? `, ${added} novos na lista` : "") +
    (result.duplicates ? `, ${plural(result.duplicates, "repetido removido", "repetidos removidos")}` : "") +
    (result.invalid ? `, ${plural(result.invalid, "valor inválido ignorado", "valores inválidos ignorados")}` : "") +
    ".",
  importNoColumn: (source) =>
    `${source}: não encontrei uma coluna de usuários. Use uma coluna “usuario” com @usuario ou o link do perfil.`,
  importFailed: (source, message) => `${source}: não consegui ler o arquivo (${message}).`,
  pastedSource: "Lista colada",
  importedFile: (file) => `${file.name} · ${plural(file.count, "perfil", "perfis")}`,
  recipientCount: (selected, total) => `${selected.toLocaleString("pt-BR")} de ${total.toLocaleString("pt-BR")} selecionados`,
  willSkipContacted: (count) => ` · ${plural(count, "já recebeu", "já receberam")} (será pulado)`,
  source: { follower: "seguidor", following: "seguindo", mutual: "mútuo", import: "planilha" },
  badgeBlocked: "blacklist",
  badgeContacted: "já recebeu",
  blockAction: "Mover para a blacklist",
  emptyRecipients: "Escolha um público acima ou importe uma planilha.",
  emptyFilter: "Nenhum perfil com esse filtro.",
  showMore: (count) => `Mostrar mais (${count.toLocaleString("pt-BR")} restantes)`,
  movedToBlacklist: (username) => `@${username} foi para a blacklist.`,
  confirmClearImported: {
    title: "Limpar perfis importados?",
    body: "Os perfis das planilhas saem da lista de destinatários. As listas do Instagram continuam.",
    confirmLabel: "Limpar",
    danger: true,
  },

  // ───────── blacklist ─────────
  blacklistCount: (count) => plural(count, "perfil bloqueado", "perfis bloqueados"),
  blacklistAdded: (added, invalid) =>
    `${plural(added, "perfil adicionado", "perfis adicionados")} à blacklist` +
    (invalid ? ` (${plural(invalid, "valor inválido ignorado", "valores inválidos ignorados")})` : "") +
    ".",
  blacklistNothing: "Nenhum usuário válido para adicionar.",
  blacklistEmpty: "A blacklist está vazia.",
  removeAction: "Remover",
  confirmClearBlacklist: {
    title: "Limpar a blacklist?",
    body: "Todos os perfis bloqueados voltam a poder receber mensagens.",
    confirmLabel: "Limpar",
    danger: true,
  },

  // ───────── campaign: review ─────────
  reviewRecipients: (count) => plural(count, "destinatário", "destinatários"),
  reviewSkipped: (blocked, contacted) =>
    [blocked && `${blocked} na blacklist`, contacted && `${contacted} que já receberam`].filter(Boolean).join(" e ") +
    " ficam de fora",
  estimate: (duration) => `cerca de ${duration}`,
  estimateLimits: "inclui as esperas dos limites por hora e por dia",
  settingsHint: (rules) =>
    `Intervalo mínimo de ${rules.MIN_DELAY_S} s, até ${rules.MAX_HOURLY_LIMIT} por hora e ${rules.MAX_DAILY_LIMIT} por dia. ` +
    "O Instagram não publica limites oficiais: ritmos mais lentos reduzem o risco de bloqueio.",
  defaultCampaignName: (date) => `Campanha de ${date}`,
  confirmStart: (count, duration, withImage = false) => ({
    title: "Iniciar o envio?",
    body:
      `${plural(count, "pessoa vai", "pessoas vão")} receber a mensagem${withImage ? " com a imagem" : ""}, ` +
      `uma de cada vez (${duration}).\n\n` +
      "Deixe esta aba aberta e visível. Você pode pausar ou cancelar a qualquer momento.",
    confirmLabel: "Iniciar envio",
  }),
  confirmAfterBlock: {
    title: "O Instagram limitou sua conta há pouco",
    body: "Nas últimas 24 horas o Instagram mostrou um aviso de limite. Continuar agora pode levar a um bloqueio mais longo.",
    confirmLabel: "Continuar mesmo assim",
    danger: true,
  },
  campaignAlreadyActive: "Já existe uma campanha em andamento. Pause, continue ou cancele ela na aba Envio.",
  noRecipients: "Nenhum destinatário selecionado.",
  openInstagramFirst: "Abra o Instagram (instagram.com) para enviar.",

  // ───────── campaign: monitor ─────────
  status: { running: "Enviando", paused: "Pausada", done: "Concluída", cancelled: "Cancelada" },
  recipientStatus: {
    pending: "pendente",
    sent: "enviada",
    failed: "falhou",
    skipped: "pulada",
    removed: "removida",
    cancelled: "cancelada",
  },
  phase: {
    starting: "Preparando o envio…",
    sending: (username) => `Enviando para @${username}…`,
    interval: (clock) => `Próxima mensagem em ${clock}`,
    hourly: (clock) => `Limite por hora atingido. Continua em ${clock}.`,
    daily: (clock) => `Limite diário atingido. Continua em ${clock}.`,
    hidden: "Em pausa: a aba do Instagram está escondida.",
    reloading: "Recarregando a página para continuar…",
  },
  runningElsewhere: "Esta campanha está sendo enviada em outra aba do Instagram.",
  sentAt: (time) => `enviada às ${time}`,
  unconfirmed: "enviada (sem confirmação visual)",
  removeFromCampaign: "Tirar da campanha",
  pausedByUser: "Pausada por você.",
  rateLimitedPause:
    "O Instagram mostrou um aviso de limite (“Tente novamente mais tarde”). O envio foi pausado para proteger a conta: espere algumas horas antes de continuar.",
  imageMissingPause:
    "A imagem desta campanha não está mais salva na extensão. Cancele e crie a campanha de novo com a imagem.",
  imageAttachPause: (reason) =>
    `Envio pausado com a imagem: ${reason} (duas vezes seguidas). Confira a conversa aberta no Instagram, ` +
    "tire as imagens que ficaram no campo de mensagem e clique em Continuar.",
  rateLimitedAfterSend: "o Instagram mostrou um aviso de limite logo depois do envio; confira a conversa",
  tabClosedPause: "A aba que fazia o envio foi fechada.",
  stalePause: "O envio ficou parado por muito tempo.",
  blacklistedSkip: "está na blacklist",
  confirmCancel: {
    title: "Cancelar a campanha?",
    body: "Ninguém mais recebe esta mensagem. O que já foi enviado fica no histórico.",
    confirmLabel: "Cancelar campanha",
    cancelLabel: "Voltar",
    danger: true,
  },
  started: (count) => `Enviando para ${plural(count, "pessoa", "pessoas")}.`,
  paused: "Campanha pausada.",
  resumed: "Continuando o envio.",
  finished: ({ sent, failed }) =>
    `Campanha concluída: ${plural(sent, "enviada", "enviadas")}, ${plural(failed, "falha", "falhas")}.`,
  cancelled: ({ sent }) => `Campanha cancelada (${plural(sent, "enviada", "enviadas")}).`,
  sent: (username, confirmed) => `Enviada para @${username}${confirmed ? "" : " (sem confirmação visual)"}.`,
  sentWithoutImage: (username) =>
    `Enviada para @${username}, mas só o texto: a imagem não apareceu na conversa. ` +
    "Quem não te segue só recebe texto até aceitar sua mensagem.",
  imageNotDelivered: "só o texto chegou: a imagem não apareceu na conversa (quem não te segue só recebe texto até aceitar)",
  failed: (username, message) => `Falhou para @${username}: ${message}.`,
  tooManyErrors: "Vários erros seguidos.",
  unexpectedError: (message) => `Erro inesperado (${message}).`,
  directNotReady: "A página de mensagens do Instagram não carregou.",
  reloadCountdown: (reason, clock) => `${reason} Recarregando a página em ${clock} para continuar. (Pausar cancela)`,
  resumeCountdown: (seconds, sent) =>
    `A página recarregou. Continuando o envio em ${seconds} s… (${plural(sent, "enviada", "enviadas")} até agora)`,
  /** Resending twice keeps a single "(falhas)" in the name. */
  retryFailedName: (name) => `${name.replace(/( \(falhas\))+$/, "")} (falhas)`,

  // ───────── history ─────────
  historyCount: (count) => plural(count, "campanha", "campanhas"),
  historyEmpty: "As campanhas concluídas ou canceladas aparecem aqui.",
  historyStats: ({ sent, failed, skipped }) =>
    `${plural(sent, "enviada", "enviadas")} · ${plural(failed, "falha", "falhas")}` +
    (skipped ? ` · ${plural(skipped, "pulada", "puladas")}` : ""),
  messageReused: "Mensagem copiada para o editor.",
  confirmDeleteHistory: (name) => ({
    title: "Excluir do histórico?",
    body: `“${name}” sai do histórico. Quem recebeu volta a não constar como “já recebeu”.`,
    confirmLabel: "Excluir",
    danger: true,
  }),
  confirmClearHistory: {
    title: "Limpar todo o histórico?",
    body: "Todas as campanhas saem do histórico e ninguém mais consta como “já recebeu”.",
    confirmLabel: "Limpar histórico",
    danger: true,
  },
  csvHeader: ["usuario", "nome", "status", "enviada_em", "erro"],
});
