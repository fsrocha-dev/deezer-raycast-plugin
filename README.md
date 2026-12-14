# Deezer Controls

Extensão no formato Raycast para controlar o app **Deezer** do Mac: tocar/pausar, próxima e
anterior, volume, aleatório, repetir e o que está tocando, além de um player na barra de menus.

Foi feita e testada no Tinycast, um launcher para macOS que roda extensões do Raycast. Usa só
a API pública do Raycast, então deve funcionar no Raycast também, mas não foi testada lá.

Tudo acontece em segundo plano: o Deezer não vem para a frente, o cursor não se mexe e nenhum
menu pisca na tela.

> Projeto independente, sem ligação com a Deezer nem com o Raycast.

## Sumário

- [Recursos](#recursos)
- [Requisitos](#requisitos)
- [Instalação](#instalação)
- [Permissões](#permissões)
- [Comandos](#comandos)
- [Preferências](#preferências)
- [Como funciona](#como-funciona)
- [Segurança](#segurança)
- [Mensagens de erro](#mensagens-de-erro)
- [Desenvolvimento](#desenvolvimento)
- [Limitações](#limitações)
- [Créditos](#créditos)

## Recursos

- Tocar/pausar (alternar ou forçar um dos estados), próxima e anterior.
- Volume do Deezer para cima e para baixo, em passos configuráveis.
- Aleatório liga/desliga e repetir (desligado → todas → uma).
- Faixa atual em um HUD ("título — artista").
- Player na barra de menus com a faixa atual e todos os controles.
- Tela de diagnóstico que mostra o que a extensão enxerga no Deezer.
- Independe do idioma do Deezer: os menus são achados pela estrutura e pelos atalhos, não
  pelo texto.
- Mensagens em português, com o que fazer em cada erro (abre o painel certo dos Ajustes
  quando falta permissão).

## Requisitos

| Item | Versão testada | Observação |
| --- | --- | --- |
| macOS | 27.2 (Apple Silicon) | O utilitário `assets/deezer-ctl` incluído é arm64. Em Mac Intel, recompile (veja [Desenvolvimento](#desenvolvimento)). |
| Deezer para Mac | 8.0.10 (Electron 38.4.0) | O app oficial, `com.deezer.deezer-desktop`. |
| Tinycast | 0.19.1 | Ou o Raycast (não testado). |
| Node.js + npm | Node 24 | Só para compilar a extensão. |
| Command Line Tools da Apple | — | Só para recompilar o utilitário em Swift. |

## Instalação

```bash
git clone git@github.com:fsrocha-dev/deezer-raycast-plugin.git
cd deezer-raycast-plugin
npm install
npm run build
```

O `npm run build` (que roda `ray build -e dist`) grava o pacote pronto em
`~/.config/raycast/extensions/deezer-controls`.

No **Tinycast**, há dois caminhos:

- **Import from Raycast**: importa o que está em `~/.config/raycast/extensions`, inclusive
  esta extensão.
- **Install Extension**: aponte para a pasta do projeto. O Tinycast roda `npm install` e
  `ray build` sozinho.

Para atualizar depois de mudar o código, rode `npm run build` de novo e reimporte (ou
reinstale) no Tinycast.

No **Raycast**, `npm run dev` (`ray develop`) carrega a extensão em modo de desenvolvimento.

## Permissões

Em **Ajustes do Sistema › Privacidade e Segurança**:

| Painel | O que ligar | Para quê |
| --- | --- | --- |
| Acessibilidade | **Tinycast** (ou Raycast) | Ler e acionar o menu do Deezer. O "System Events" não aparece nessa lista e não precisa aparecer. |
| Automação | **Tinycast → System Events** | O macOS pergunta na primeira execução. Deixe ligado. |

Tocar/pausar, próxima e anterior não pedem permissão nenhuma: usam o utilitário
`deezer-ctl` (veja [Como funciona](#como-funciona)).

Quando falta uma permissão, a extensão mostra o aviso e abre o painel certo dos Ajustes.

## Comandos

| Comando | Tipo | O que faz | Resposta (HUD) |
| --- | --- | --- | --- |
| Tocar/Pausar | sem tela | Alterna. Se o Deezer estiver fechado, abre o app (não começa a tocar sozinho). | `▶︎ Tocando` / `⏸ Pausado` / `Abrindo o Deezer…` |
| Tocar | sem tela | Só toca. Abre o Deezer se estiver fechado. | `▶︎ Tocando` ou `▶︎ Já está tocando` |
| Pausar | sem tela | Só pausa. | `⏸ Pausado` ou `⏸ Já está pausado` |
| Próxima Faixa | sem tela | Pula e espera até 3 s pela faixa nova. | `⏭ título — artista` |
| Faixa Anterior | sem tela | Volta e espera até 3 s pela faixa nova. | `⏮ título — artista` |
| Aumentar Volume | sem tela | Sobe o volume do Deezer (não o do Mac). | `🔊 Volume +` |
| Diminuir Volume | sem tela | Desce o volume do Deezer. | `🔉 Volume −` |
| Alternar Aleatório | sem tela | Liga/desliga o aleatório. | `🔀 Aleatório ligado` / `➡️ Aleatório desligado` |
| Alternar Repetição | sem tela | Desligado → todas → uma → desligado. | `🔁 Repetir: todas` |
| Faixa Atual | sem tela | Mostra o que está tocando. | `▶︎ título — artista`, `Faça login no Deezer` ou `Nada carregado no Deezer` |
| Player na Barra de Menus | barra de menus | Ícone ▶︎/⏸ com o nome da faixa, atualizado a cada 10 s. O menu tem a faixa, tocar/pausar, próxima, anterior, aleatório, submenu de repetir (com ✓ no modo atual), volume e "Abrir o Deezer". | — |
| Diagnóstico do Deezer | tela | Mostra os campos lidos do Deezer e a saída bruta, com ação para copiar. Útil para abrir um issue. | — |

Os comandos sem tela combinam com atalhos de teclado, se o seu launcher permitir configurá-los.

## Preferências

Da extensão (valem para todos os comandos):

| Preferência | Padrão | Efeito |
| --- | --- | --- |
| Passos de volume | 1 | Quantos passos do Deezer cada "Aumentar/Diminuir Volume" anda (1, 2, 3 ou 5). |
| Mostrar a faixa ao pular | ligado | Depois de próxima/anterior, mostra o nome da nova faixa. Desligado, mostra só "Próxima faixa"/"Faixa anterior", sem esperar. |

Do Player na Barra de Menus:

| Preferência | Padrão | Efeito |
| --- | --- | --- |
| Mostrar o nome da faixa na barra | ligado | Desligado, mostra só o ícone. |
| Tamanho máximo do título | 30 | Caracteres antes de cortar com reticências. |

## Como funciona

O Deezer para Mac é um app Electron sem dicionário AppleScript, ou seja, não dá para mandar
"play" para ele como no Spotify ou no Música. A extensão usa dois caminhos:

```
Comando no Tinycast
  └─ src/deezer.ts
       ├─ osascript + System Events ──► menu "Play" do Deezer
       │     estado, volume, aleatório, repetir, faixa atual
       └─ assets/deezer-ctl ──► depurador do processo principal do Deezer
             tocar/pausar, próxima, anterior
```

### 1. O menu "Play" do Deezer (System Events)

A barra de menus do Deezer tem um menu "Play" ("Reproduzir" em português) com 9 itens fixos:

| # | Item | Atalho |
| --- | --- | --- |
| 1 | Play/Pause (o rótulo vira "Pause" enquanto toca) | Espaço |
| 2 | Next | ⇧→ |
| 3 | Previous | ⇧← |
| 4 | — | |
| 5 | Shuffle ▸ [On, Off] | |
| 6 | Repeat ▸ [Off, All, One] | |
| 7 | — | |
| 8 | Volume up | ⌘↑ |
| 9 | Volume down | ⌘↓ |

Um AppleScript embutido em `src/deezer.ts` roda via `osascript`, com o Deezer em segundo plano:

- **Acha o menu pela estrutura**: tenta a posição 5 da barra (Apple, Deezer, Edit, View,
  Play…) e, se não bater, varre as outras procurando um menu de 9 itens cujos itens 5 e 6
  tenham submenus de 2 e 3 opções. Por isso funciona em qualquer idioma.
- **Lê o estado**:
  - tocando: o rótulo do item 1 é diferente do título do menu (pausado, os dois dizem
    "Play"/"Reproduzir");
  - aleatório e repetir: qual item do submenu tem a marca ✓ (atributo `AXMenuItemMarkChar`);
  - itens habilitados: sem usuário logado, o Deezer desabilita o menu inteiro;
  - faixa atual: o título da janela, no formato `título - artista - Deezer`. O texto é
    dividido no último " - ", então títulos com hífen continuam certos. Se não houver
    janela, tenta o tooltip do ícone do Deezer na barra de menus.
- **Aciona** volume, aleatório e repetir clicando nos itens via Acessibilidade.

A saída do script é uma lista `chave=valor` (`playing=true`, `shuffle=1`, `windows=…`),
que `parseStatus` transforma em `DeezerStatus`. Os códigos de erro do AppleScript (1000
Deezer fechado, 1001 menu não achado, 1002 item desabilitado, −1743 sem Automação, −1719
sem Acessibilidade) viram as mensagens da seção [Mensagens de erro](#mensagens-de-erro).

O Deezer leva até ~3 s para atualizar o rótulo de tocar/pausar depois de uma mudança.
Por isso o HUD de tocar/pausar se baseia no estado de antes do comando, e o player da
barra de menus espera um pouco antes de se atualizar.

### 2. Por que tocar/pausar/pular precisam de outro caminho

O Deezer embrulha o handler desses três itens assim:

```js
function noAcceleratorTrigger(fn) {
  return (item, window, event) => { event.triggeredByAccelerator || fn(); };
}
```

O Electron marca como `triggeredByAccelerator` todo acionamento que não é um clique de
mouse de verdade, então um clique por Acessibilidade chega como "atalho" e é descartado. O
item parece ter sido clicado, mas nada acontece. Aleatório, repetir e volume não têm esse
embrulho, por isso funcionam pelo caminho 1.

Antes da solução atual, foram tentados e descartados:

| Tentativa | Resultado |
| --- | --- |
| Clique por Acessibilidade (System Events / `AXPress`) | Descartado pelo `noAcceleratorTrigger`. |
| Teclas de mídia (⏯ ⏭ ⏮) simuladas | O Deezer não reage e a tecla pode ir para outro app. |
| Atalho de teclado (Espaço) com o Deezer na frente | Não funciona e rouba o foco. |
| Eventos de mouse falsos enviados ao processo | Ignorados. |
| Clique de mouse real no menu do ícone do Deezer | Funciona, mas o cursor anda e o menu pisca. Descartado por ser visível. |

### 3. O utilitário `deezer-ctl`

O Deezer vem com o depurador do Node habilitado no processo principal (fuse do Electron
`NodeCliInspect`). Mandar `SIGUSR1` a esse processo liga o depurador em `127.0.0.1:9229`.
Por ele, a extensão aciona o item do menu como se fosse um clique de mouse, com
`item.click({ triggeredByAccelerator: false })`. Nada no Deezer é instalado ou alterado.

`helper/deezer-ctl.swift` (compilado em `assets/deezer-ctl`) faz, a cada comando:

1. **Uma execução por vez**: pega uma trava em `$TMPDIR/deezer-ctl.lock` (espera até 6 s).
2. **Confere a porta sem conectar nela**: lê a tabela de sockets do processo do Deezer
   (`proc_pidinfo`/`proc_pidfdinfo`). Se o depurador de uma execução anterior ainda está
   desligando, espera ele fechar (até 1,5 s).
3. **Liga o depurador**: `kill(pid, SIGUSR1)` e espera o Deezer abrir a porta 9229 (até 3 s).
4. **Descobre o endereço da sessão**: `GET http://127.0.0.1:9229/json/list` com
   `Connection: close`, que devolve o `webSocketDebuggerUrl`.
5. **Executa o comando**: abre o WebSocket e manda um único `Runtime.evaluate` com um
   trecho que:
   - confere `process.pid`: se o processo do outro lado não for o Deezer, não faz nada;
   - percorre `Menu.getApplicationMenu()` e acha o item pelo atalho (`Space`,
     `Shift+Right`, `Shift+Left`), nunca pelo texto;
   - verifica se o item está habilitado e chama `item.click({ triggeredByAccelerator: false })`;
   - fica inteiro dentro de `try/catch` e agenda `inspector.close()` para 400 ms depois.
6. **Desconecta na hora**: fecha o WebSocket e a sessão HTTP. Quando o depurador desliga,
   400 ms depois, não há mais nenhuma conexão aberta.

Cada comando leva por volta de 100 ms, e a porta fica aberta por cerca de meio segundo.

Códigos de saída do `deezer-ctl` (a extensão os converte em mensagens):

| Código | Significado |
| --- | --- |
| 0 | Ok. Imprime `{"ok":true,"clicked":"Next"}`. |
| 2 | Uso errado (ação desconhecida). |
| 10 | Deezer fechado. |
| 13 | Item ou menu não achado. |
| 14 | Item desabilitado (ex.: nada na fila). |
| 15 | O Deezer não respondeu ou a resposta veio inesperada. |
| 16 | Outro processo está na porta 9229. |
| 17 | O depurador não abriu. |
| 18 | Outra execução segurou a trava por mais de 6 s. |

Com `DEEZER_CTL_DEBUG=1`, o utilitário descreve cada passo em stderr:

```bash
DEEZER_CTL_DEBUG=1 ./assets/deezer-ctl next
```

## Segurança

Enquanto o depurador está ligado (cerca de 0,5 s por comando), qualquer programa do seu
Mac poderia se conectar a ele e rodar código dentro do Deezer, onde sua conta está logada.
Ele só aceita conexões do próprio Mac (`127.0.0.1`) e fecha sozinho logo depois. No resto do
tempo, a porta fica fechada.

Durante o desenvolvimento, dois problemas fizeram o Deezer fechar. Os cuidados abaixo
existem por causa deles:

- **Qualquer erro não capturado no processo principal encerra o Deezer.** O Sentry (Raven)
  do Deezer chama `process.exit(1)` nesses casos. Por isso todo o código avaliado fica dentro
  de `try/catch`, e o callback que desliga o depurador usa uma referência guardada antes
  (o `require` do console do depurador não existe mais quando um `setTimeout` roda).
- **Desligar o depurador com uma conexão ainda aberta pode derrubar o Deezer.** O crash
  (SIGSEGV) acontece na thread do depurador enquanto a thread principal espera por ela
  dentro do `inspector.close()`. Por isso:
  - o desligamento só acontece 400 ms depois, quando o `deezer-ctl` já se desconectou;
  - as execuções são uma de cada vez, para um comando não conectar enquanto o anterior
    desliga;
  - a porta é verificada pela tabela de sockets, sem abrir conexões extras nela;
  - o pedido HTTP usa `Connection: close`, para não deixar conexão pendurada.

Com essas medidas, a versão atual passou por mais de 200 execuções em um processo de teste
isolado, incluindo rajadas de comandos simultâneos, e por 42 execuções no Deezer real, sem
nenhum crash.

Se preferir não usar o depurador, apague `assets/deezer-ctl`. Tocar/pausar, próxima e
anterior passam a mostrar um erro, e o resto continua funcionando.

## Mensagens de erro

| Mensagem | Causa | O que fazer |
| --- | --- | --- |
| O Deezer não está aberto | O app não está rodando. | Abra o Deezer. Tocar/Pausar e Tocar já abrem o app. |
| Ative o Tinycast em Ajustes › Privacidade e Segurança › Acessibilidade | Falta a permissão de Acessibilidade. | Ligue o Tinycast nesse painel (a extensão o abre). |
| Permita o Tinycast controlar o System Events em Ajustes › Privacidade e Segurança › Automação | Falta a permissão de Automação. | Ligue "Tinycast → System Events" nesse painel. |
| Não achei o menu Reproduzir do Deezer (o app mudou?) | O menu Play mudou de formato numa atualização do Deezer. | Rode **Diagnóstico do Deezer** e abra um issue com a saída. |
| Ação indisponível agora no Deezer | O item está desabilitado: nada carregado, sem próxima faixa ou sem login. | Toque algo no Deezer ou faça login. |
| Outro programa está usando a porta 9229, feche-o e tente de novo | Outro processo está escutando na 9229, como um Node com `--inspect`. | Feche esse programa. O resto da extensão continua funcionando. |
| O Deezer não ligou o modo de controle, tente de novo | O depurador não abriu em 3 s, ou uma atualização do Deezer o desabilitou. | Tente de novo. Se persistir, veja o código de saída com `DEEZER_CTL_DEBUG=1`. |
| O Deezer não respondeu ao comando, tente de novo | O depurador abriu, mas a resposta não veio. | Tente de novo. |
| Utilitário deezer-ctl não encontrado (reinstale a extensão) | Falta `assets/deezer-ctl` na cópia instalada. | Rode `npm run build` e reinstale. |
| O Deezer demorou demais para responder | `osascript` passou de 10 s, o `deezer-ctl` passou de 8 s, ou a trava ficou presa por mais de 6 s. | Tente de novo. O Deezer pode estar travado. |
| Não consegui falar com o Deezer | Erro inesperado. | Rode **Diagnóstico do Deezer**. |

## Desenvolvimento

### Scripts

```bash
npm install
npm run typecheck      # tsc --noEmit
npm run build          # ray build -e dist → ~/.config/raycast/extensions/deezer-controls
npm run build:helper   # recompila assets/deezer-ctl
npm run dev            # ray develop (Raycast)
```

`npm run build:helper` precisa do `swiftc`. Se o Xcode estiver instalado sem a licença
aceita, chame o compilador das Command Line Tools direto:

```bash
/Library/Developer/CommandLineTools/usr/bin/swiftc -O \
  -sdk /Library/Developer/CommandLineTools/SDKs/MacOSX.sdk \
  -target arm64-apple-macos13 \
  -o assets/deezer-ctl helper/deezer-ctl.swift
```

Para Mac Intel, troque o alvo por `x86_64-apple-macos13`.

### Estrutura

```
├── assets/
│   ├── deezer-ctl          # utilitário compilado (arm64)
│   └── icon.png            # ícone da extensão
├── helper/
│   └── deezer-ctl.swift    # código do utilitário
├── src/
│   ├── deezer.ts           # motor: AppleScript, deezer-ctl, parsing e erros
│   ├── feedback.ts         # HUDs, tratamento de erro e lógica de tocar/pular
│   ├── play-pause.ts, play.ts, pause.ts
│   ├── next-track.ts, previous-track.ts
│   ├── volume-up.ts, volume-down.ts
│   ├── toggle-shuffle.ts, cycle-repeat.ts
│   ├── current-track.ts
│   ├── menu-bar-player.tsx # player na barra de menus
│   └── diagnose.tsx        # tela de diagnóstico
├── package.json            # manifesto: comandos e preferências
└── tsconfig.json
```

### Testar o depurador sem tocar no Deezer aberto

Compilado com `-D TESTING`, o `deezer-ctl` ganha a ação `ping` (abre e fecha o depurador sem
mexer no menu) e aceita a variável `TARGET_PID`. O próprio binário do Deezer roda como Node
puro (fuse `RunAsNode`), com o mesmo Electron e o mesmo Node do app, o que serve de alvo
isolado e sem interface:

```bash
swiftc -O -D TESTING -o /tmp/deezer-ctl-test helper/deezer-ctl.swift
echo 'setInterval(() => {}, 1000)' > /tmp/alvo.js
ELECTRON_RUN_AS_NODE=1 /Applications/Deezer.app/Contents/MacOS/Deezer /tmp/alvo.js &
TARGET_PID=$! /tmp/deezer-ctl-test ping
```

Repetir o `ping` em loop e conferir se o processo alvo continua vivo é um bom teste de
estabilidade antes de mudar a lógica de abrir e fechar o depurador.

### Depurar

- **Diagnóstico do Deezer** mostra tudo o que o AppleScript lê: rótulos, itens, marcas de
  aleatório e repetir, tooltip do ícone e títulos das janelas.
- `DEEZER_CTL_DEBUG=1 ./assets/deezer-ctl <playpause|next|previous>` mostra cada passo do
  utilitário.
- O log do Deezer fica em `~/Library/Logs/Deezer/main.log`, e os crashes em
  `~/Library/Application Support/Deezer/Crashpad/completed`.

## Limitações

- O Deezer leva até ~3 s para mostrar o novo estado (tocando/pausado) no menu.
- Se outro programa estiver usando a porta 9229, tocar/pausar/pular não funcionam até ele
  fechar. O Deezer não deixa trocar essa porta sem ser aberto com um parâmetro especial.
- Uma atualização do Deezer pode desligar o depurador embutido. Nesse caso, esses três
  comandos passam a falhar com "O Deezer não ligou o modo de controle".
- O volume só anda em passos. Não há avançar/voltar X segundos, curtir faixa nem copiar link.
- Com a janela do Deezer fechada (só o ícone na barra), o nome da faixa pode não aparecer.
- Depois de mexer no aleatório, o próprio Deezer às vezes tira a marca de "Repetir".
- `assets/deezer-ctl` foi compilado para Apple Silicon (arm64).

## Créditos

Inspirada na extensão [Spotify Controls](https://github.com/raycast/extensions/tree/main/extensions/spotify-controls)
do Raycast.
