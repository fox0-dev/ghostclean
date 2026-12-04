<div align="center">

<a href="https://fox0-dev.github.io/ghostclean/">
  <img src="docs/banner.svg" alt="GhostClean — Inspeção binária de EXIF, remoção de GPS e censura local" width="100%" />
</a>

<br />

<p>
  <a href="https://fox0-dev.github.io/ghostclean/">
    <img src="https://img.shields.io/badge/ABRIR_APLICATIVO-USAR_AGORA_NO_NAVEGADOR-c81e1e?style=for-the-badge&labelColor=111111" alt="Abrir GhostClean" />
  </a>
  <a href="https://github.com/fox0-dev/ghostclean/archive/refs/heads/main.zip">
    <img src="https://img.shields.io/badge/VERSAO_PORTATIL-BAIXAR_.ZIP_OFFLINE-111111?style=for-the-badge&labelColor=3a3a36" alt="Baixar pacote ZIP" />
  </a>
</p>

<p>
  <img src="https://img.shields.io/badge/execucao-100%25_client--side-111111?style=flat-square&labelColor=e8e8e2" alt="100% Client-Side" />
  <img src="https://img.shields.io/badge/dependencias_externas-zero-111111?style=flat-square&labelColor=e8e8e2" alt="Zero Dependências" />
  <img src="https://img.shields.io/badge/plataformas-iOS_%C2%B7_Android_%C2%B7_Desktop-111111?style=flat-square&labelColor=e8e8e2" alt="Plataformas" />
  <a href="./LICENSE">
    <img src="https://img.shields.io/badge/licenca-MIT-c81e1e?style=flat-square&labelColor=e8e8e2" alt="Licença MIT" />
  </a>
</p>

<p>
  <a href="#o-que-uma-foto-entrega-sem-você-perceber">O Risco Oculto</a> ·
  <a href="#como-o-motor-opera">Como Funciona</a> ·
  <a href="#guias-interativos-por-dispositivo">Celular e PC</a> ·
  <a href="#formatos-e-estruturas-auditadas">Formatos</a> ·
  <a href="#comparativo-de-abordagens">Comparativo</a> ·
  <a href="#controles-e-atalhos">Atalhos e Gestos</a>
</p>

</div>

---

## O que uma foto entrega sem você perceber

Enviar uma foto como **"Arquivo / Documento"** no WhatsApp ou Telegram, anexar um comprovante em um chamado ou publicar uma imagem em fóruns preserva a estrutura binária bruta gerada pela câmera ou pelo sistema operacional. Além disso, cobrir textos usando o pincel marca-texto padrão de galerias móveis frequentemente deixa camadas translúcidas que podem ser reveladas ajustando níveis de brilho e contraste.

O **GhostClean** resolve as duas frentes na memória RAM do seu próprio aparelho, sem transmitir um único byte pela rede:

1. **Auditoria de bytes brutos (`ArrayBuffer` / `DataView`)**: lê os cabeçalhos do arquivo antes da limpeza e mostra na tela exatamente quais rastros estavam gravados — incluindo link direto para conferir onde a coordenada GPS aponta no mapa.
2. **Censura destrutiva e reconstrução limpa**: grava mosaico, desfoque multi-estágio ou tarja sólida diretamente sobre os pixels e gera um arquivo novo do zero contendo apenas a matriz visual, eliminando tabelas EXIF, GPS, histórico de edição e miniaturas antigas.

<p align="center">
  <img src="docs/pipeline.svg" alt="Fluxo binário antes e depois do GhostClean" width="100%" />
</p>

<details>
<summary><strong>Ver exemplo real de dados ocultos extraídos de uma única foto de celular (clique para expandir)</strong></summary>
<br />

| Offset / Bloco Binário | Tag Encontrada | Valor Exposto no Arquivo Original | Após Exportar no GhostClean |
| :--- | :--- | :--- | :--- |
| `Nome no sistema` | Padrão de origem | `IMG_20261203_WhatsApp_Recibo.jpg` | `doc_8f3a1c.png` (hash neutro) |
| `0x8825` (`GPS IFD`) | Latitude / Longitude | `-23.56139, -46.65583` (endereço exato) | **Bloco inexistente** |
| `0x010F` / `0x0110` | Fabricante e Modelo | `Apple iPhone 15 Pro` + lente `24mm f/1.78` | **Bloco inexistente** |
| `0x9003` (`ExifIFD`) | Horário exato do clique | `2026:12:03 18:45:12` | **Bloco inexistente** |
| `IFD1` (Thumbnail) | Miniatura JPEG interna | Foto original inteira antes de ser cortada | **Bloco inexistente** |
| `Pixels visíveis` | CPF / Chave PIX / Placa | Texto legível em alta resolução | **Substituído na matriz RGB** |

> **Nota sobre miniaturas `IFD1`:** alguns editores simples cortam a imagem principal mas esquecem de apagar a miniatura original embutida no bloco EXIF. Como o GhostClean reconstrói um novo arquivo a partir do buffer de pixels visíveis, nenhuma miniatura residual sobrevive.

</details>

---

## Como o motor opera

Todo o fluxo roda isolado na thread local do navegador e continua funcionando mesmo se você ativar o modo avião após abrir a página:

```mermaid
flowchart LR
    A["Entrada Local (JPG, PNG, WebP, HEIC, AVIF)"] --> B["Parser Binario (DataView)"]
    B --> C["Relatorio de Riscos (EXIF, GPS, XMP, tEXt)"]
    A --> D["Decodificacao Segura (Teto 12.5 MP WebKit)"]
    D --> E["Mesa de Censura (Mosaico, Desfoque, Tarja)"]
    E --> F["Re-codificacao Pura (JPEG, PNG, WebP ou PDF)"]
    F --> G["Saida Limpa (Download ou Share Nativo)"]
```

---

## Guias interativos por dispositivo

Selecione abaixo a plataforma que você está usando para ver os recursos específicos disponíveis:

<details open>
<summary><strong>iPhone e iPad (iOS / Safari e App na Tela de Início)</strong></summary>
<br />

- **Suporte nativo a `.HEIC`:** inspeciona blocos EXIF/GPS dentro de containers `ISO-BMFF` gerados pela câmera da Apple e abre arquivos vindos tanto da *Fototeca* quanto do app *Arquivos*.
- **Exportação completa (`JPEG`, `PNG`, `WebP` e `PDF`):** como o WebKit do iOS não exporta WebP nativamente via `<canvas>`, o GhostClean inclui um codificador `VP8L` próprio em JavaScript puro para gerar `.webp` real também no iPhone e iPad, além de documentos `.pdf` sem metadados para comprovantes.
- **Salvar direto no app Fotos:** toque no botão **Compartilhar** na barra inferior para abrir a folha nativa do iOS e escolher **Salvar Imagem** (ou enviar direto para WhatsApp, Telegram e AirDrop).
- **Proteção contra crash em fotos de 24MP–48MP:** gerencia dinamicamente o limite de memória gráfica do WebKit e libera buffers auxiliares ao fim de cada traço.
- **Instalar para uso offline:** no Safari, toque em **Compartilhar** -> **Adicionar à Tela de Início**. O GhostClean passa a abrir em tela cheia, respeitando áreas seguras do notch e da barra inferior.

</details>

<details>
<summary><strong>Android (Chrome, Samsung Internet, Firefox e Atalho na Galeria)</strong></summary>
<br />

- **Instalação como aplicativo (WebAPK):** toque em **Instalar app** no topo da página para adicionar o GhostClean à gaveta de aplicativos com cache offline completo via Service Worker.
- **Integração com o menu Compartilhar da Galeria (*Web Share Target*):** depois de instalado no Android, você não precisa abrir o navegador primeiro — basta selecionar qualquer foto na sua Galeria, tocar em **Compartilhar** e escolher o **GhostClean**. A imagem é transferida localmente para a mesa de edição.
- **Pinça multitoque inteligente:** aproxime com 2 dedos (`100%` a `500%`) para censurar letras pequenas em comprovantes. Se o segundo dedo tocar a tela para fazer pinça, qualquer ponto inicial do primeiro dedo é descartado automaticamente para não marcar a imagem por engano.

</details>

<details>
<summary><strong>Computador — Windows, Linux e macOS (Navegador ou .ZIP 100% desconectado)</strong></summary>
<br />

- **Colar direto da área de transferência:** tirou um print com `Win + Shift + S` ou `PrintScreen`? Basta pressionar `Ctrl + V` em qualquer lugar da página para carregar e limpar na hora.
- **Execução local sem servidor:** [baixe o pacote `.ZIP`](https://github.com/fox0-dev/ghostclean/archive/refs/heads/main.zip), extraia em qualquer pasta ou pendrive e abra `abrir.bat` (no Windows) ou diretamente o arquivo `index.html`.
- **Zero telemetria e zero pacotes NPM:** código-fonte enxuto em HTML, CSS e JavaScript puro, simples de auditar linha por linha no navegador (`F12`).

</details>

---

## Formatos e estruturas auditadas

| Formato | Assinatura Binária | Segmentos Inspecionados Antes da Limpeza |
| :--- | :--- | :--- |
| **JPEG / JPG** | `FF D8 FF` | Tabelas TIFF em `APP1` (`Exif`, `GPS`, `IFD0`), histórico Adobe `XMP`, cabeçalhos editoriais `IPTC` (`APP13`) e comentários `COM` (`FF FE`). |
| **HEIC / HEIF / AVIF** | `ftyp` (`heic`, `mif1`, `avif`) | Varredura de payloads `Exif\0\0` (`II*` little-endian / `MM*` big-endian) e blocos `XMP` em fotos nativas de smartphones. |
| **PNG** | `89 50 4E 47` | Chunks `eXIf`, carimbos de modificação `tIME` e blocos de texto ocultos (`tEXt`, `iTXt`, `zTXt` gerados por ferramentas de captura e IA). |
| **WebP** | `RIFF .... WEBP` | Sub-chunks `EXIF` e metadados estruturados `XMP`. |

---

## Comparativo de abordagens

| Critério de Privacidade | GhostClean | Sites comuns de "Remover EXIF" | Riscar foto na Galeria do celular |
| :--- | :---: | :---: | :---: |
| **Foto nunca sai do seu aparelho** | **Sim** | Não (faz upload para terceiros) | Sim |
| **Mostra o que estava oculto antes de limpar** | **Sim (com link de GPS)** | Parcial | Não |
| **Remove EXIF, GPS, XMP e miniatura `IFD1`** | **Sim** | Sim | Não (mantém EXIF original) |
| **Censura irreversível (destrói pixels originais)** | **Sim** | Não possui editor | Risco de transparência no pincel |
| **Renomeia arquivo para hash anônimo** | **Sim (`doc_xxxxxx`)** | Não | Não |
| **Funciona em modo avião / sem internet** | **Sim (PWA + .ZIP)** | Não | Sim |

---

## Controles e atalhos

<details>
<summary><strong>Abrir tabela rápida de comandos de teclado, mouse e gestos de toque</strong></summary>
<br />

| Ação | No Computador (Mouse e Teclado) | No Celular ou Tablet (Toque) |
| :--- | :--- | :--- |
| **Abrir imagem rápida** | Arrastar arquivo para a tela ou `Ctrl + V` | Toque na bandeja ou menu *Compartilhar* (Android) |
| **Censurar retângulo** | Modo **Área** + clique e arraste | Modo **Área** + arraste com 1 dedo |
| **Censurar texto livre** | Modo **Traço** + ajuste de **Pincel** | Modo **Traço** + arraste com 1 dedo |
| **Dar zoom na imagem** | Roda do mouse (`Scroll`) ou botões `-` / `+` | Pinça com 2 dedos ou botões `-` / `+` |
| **Mover imagem ampliada** | Modo **Mover** + arrastar | Pinça com 2 dedos ou modo **Mover** com 1 dedo |
| **Restaurar enquadramento** | Clique no indicador percentual (`100%`) | Toque no indicador percentual (`100%`) |
| **Desfazer última marcação** | `Ctrl + Z` (`Cmd + Z` no Mac) ou botão **Desfazer** | Botão **Desfazer** na barra superior |
| **Salvar na Galeria / Apps** | Botão **Baixar limpa** | Botão **Compartilhar** -> *Salvar Imagem* |

</details>

---

## Estrutura do repositório

```text
ghostclean/
├── index.html       # Interface principal (Landing + Mesa de Censura + Modal PWA)
├── style.css        # Layout responsivo (safe-area iOS/Android, 100dvh, estilo papel e tinta)
├── app.js           # Parser binário (EXIF/GPS/HEIC), motor de censura em canvas e gestos
├── sw.js            # Service Worker offline + receptor local de Web Share Target
├── manifest.json    # Manifesto PWA com ícones adaptativos e configuração mobile
├── icons/           # Ícones PNG nativos (Apple Touch 180px, 192px, 512px e Maskable)
├── docs/            # Diagramas vetoriais SVG da documentação
└── abrir.bat        # Atalho rápido para abertura local no Windows
```

## Licença

Distribuído sob a licença [MIT](./LICENSE).
