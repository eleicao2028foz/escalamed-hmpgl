# Hermes 3D (avatar)

- `avatar.js` é o código-fonte; `../../hermes-avatar.js` na raiz é o arquivo gerado (Three.js 0.170 embutido, sem rede, sem chaves).
- Gerar de novo: `npm i three@0.170.0 esbuild@0.24.0` e
  `npx esbuild tools/hermes-avatar/avatar.js --bundle --minify --format=iife --target=es2019 --legal-comments=none --outfile=hermes-avatar.js`
- Prévia: `avatar-preview.html` (botões para cada estado).
- O avatar não altera o `hermes.js`: ele lê o `data-state` e a variável `--mouth` do `#hermesVisor`.
- Desligar só no seu navegador: `localStorage.hermes3d = 'off'` ou abrir com `?hermes3d=0`.
- Tirar do site: apagar a linha `<script src="hermes-avatar.js...">` do `index.html` (o rosto antigo volta sozinho)
  ou `git revert` do commit do avatar.

- O girinho (360°) acontece sozinho uns 8–12 s depois de abrir e depois a cada 20–40 s no ocioso. Não é desligado por `prefers-reduced-motion` (no Windows isso é a opção “Efeitos de animação”); só fica um pouco mais suave. Na prévia, use o botão Girinho.
