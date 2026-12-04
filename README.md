# GhostClean

Ferramenta web para inspecionar e remover metadados ocultos em imagens (coordenadas GPS, modelo do celular, horário e cabeçalhos EXIF/XMP) e censurar partes sensíveis em documentos ou prints antes de compartilhar.

Todo o processamento acontece localmente na memória do navegador, em celular ou computador. Nenhum arquivo é enviado para servidores externos.

**Acesso online:** https://fox0-dev.github.io/ghostclean/

## Uso no celular (iOS e Android) e sem internet

- **iPhone e iPad (iOS):** abra no Safari, toque em **Compartilhar** e selecione **Adicionar à Tela de Início** para usar em tela cheia e offline. Suporta leitura de fotos `.HEIC` nativas da câmera e botão **Compartilhar** para salvar a cópia limpa direto no app Fotos ou enviar no WhatsApp/Telegram.
- **Android:** abra no Chrome ou navegador padrão, toque em **Instalar app** no topo e adicione como aplicativo. Depois de instalado, o GhostClean também aparece no menu **Compartilhar** da Galeria para limpar imagens sem precisar abrir o navegador antes.
- **Computador (.ZIP portátil):** [baixe o .ZIP aqui](https://github.com/fox0-dev/ghostclean/archive/refs/heads/main.zip), extraia a pasta e abra o `abrir.bat` (ou direto o `index.html`).

## O que faz

- Lê diretamente os bytes (`ArrayBuffer` / `DataView`) de arquivos JPG, PNG, WebP, HEIC e AVIF para listar tags EXIF, coordenadas GPS, software de edição e blocos ocultos.
- Recria o arquivo do zero apenas com os pixels visíveis na hora de exportar, descartando cabeçalhos antigos e miniaturas embutidas.
- Permite cobrir dados como CPF, chaves PIX, placas, rostos ou endereços usando mosaico, desfoque ou tarja sólida, com suporte a zoom em pinça de dois dedos em telas sensíveis ao toque.
- Opção para salvar com nome neutro aleatório (evitando nomes padrão como `IMG_2026_WhatsApp.jpg`).

## Licença

Distribuído sob a licença [MIT](./LICENSE).
