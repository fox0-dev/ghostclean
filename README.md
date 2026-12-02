# GhostClean

Ferramenta web para inspecionar e remover metadados ocultos em imagens (coordenadas GPS, modelo do celular, horário e cabeçalhos EXIF/XMP) e censurar partes sensíveis em documentos ou prints antes de compartilhar.

Todo o processamento acontece localmente na memória do navegador. Nenhum arquivo é enviado para servidores externos.

**Acesso online:** https://fox0-dev.github.io/ghostclean/

## Como rodar localmente (sem internet)

Não precisa instalar nada nem rodar comandos:

- **Pelo navegador:** abra o site acima, clique em **Usar offline** no topo e selecione **Instalar aplicativo**.
- **Por arquivo .ZIP:** [baixe o .ZIP aqui](https://github.com/fox0-dev/ghostclean/archive/refs/heads/main.zip), extraia a pasta no computador e dê dois cliques em `abrir.bat` (ou direto no `index.html`).

## O que faz

- Lê diretamente os bytes (`ArrayBuffer` / `DataView`) de arquivos JPG, PNG e WebP para listar tags EXIF, coordenadas GPS, software de edição e textos ocultos.
- Recria o arquivo apenas com a matriz de pixels visíveis na hora de exportar, descartando cabeçalhos antigos e miniaturas embutidas.
- Permite cobrir dados como CPF, chaves PIX, placas, rostos ou endereços usando mosaico, desfoque ou tarja sólida.
- Opção para salvar com nome neutro aleatório (evitando nomes padrão como `IMG_2026_WhatsApp.jpg`).

## Licença

Distribuído sob a licença [MIT](./LICENSE).
