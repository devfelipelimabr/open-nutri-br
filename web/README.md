# NutriVínculo — Plataforma SaaS Web (Node.js + SQLite)

> **Software proprietário — Todos os direitos reservados.** Ver [LICENSE](../LICENSE).

Plataforma SaaS web multiusuário do **NutriVínculo** com servidor **Node.js (Express) + SQLite (`sql.js`)** e interface **React + Vite + PWA**.

## Arquitetura

- **Reuso direto do domínio clínico auditado (`../mobile/src`):** 55 calculadoras clínicas, curvas oficiais da OMS, 597 alimentos da TACO (4ª edição), migrações SQLite, repositórios, geradores de PDF e criptografia de backup (AES-256-GCM).
- **Isolamento físico por consultório:** contas, sessões, auditoria LGPD e gestão SaaS ficam em `data/contas.sqlite` (senhas com `scrypt` e cookies `HttpOnly`), enquanto os dados clínicos de cada nutricionista ficam isolados em `data/usuarios/<id>.sqlite`.
- **Cálculos verificados no servidor:** além do cálculo em tempo real no navegador, ao salvar um cálculo o servidor recalcula o resultado usando a fórmula auditada antes de gravar.

## Como rodar

Requer **Node.js 20+**.

```bash
cd web
npm install
```

### Desenvolvimento

```bash
npm run dev
```

- Frontend (Vite): `http://localhost:5173` (com proxy `/api` para a porta `3000`)
- Backend (Express): `http://localhost:3000`

### Produção

```bash
npm run build
npm start
```

Em produção, o servidor Express serve tanto a API (`/api/*`) quanto o bundle estático do React (`dist/`).

## Variáveis de ambiente

| Variável | Padrão | Descrição |
|---|---|---|
| `PORT` | `3000` | Porta HTTP do servidor |
| `DATA_DIR` | `./data` | Pasta onde ficam `contas.sqlite` e `usuarios/*.sqlite` |
| `ALLOW_REGISTRATION` | `true` | Permite (`true`) ou bloqueia (`false`) cadastro de novas contas |
| `COOKIE_SECURE` | `true` em produção | Exige HTTPS para o cookie de sessão (defina `false` em HTTP local) |
| `SESSION_DAYS` | `30` | Duração da sessão em dias |
| `TRUST_PROXY` | `true` em produção | Confia em `X-Forwarded-For` atrás de proxy reverso |
| `SAAS_OWNER_EMAIL` | `felipelima85@gmail.com` | E-mail do proprietário (Owner) do painel administrativo SaaS |

## Testes e verificação

```bash
npm run typecheck
npm test
npm run build
```

## Licença

Copyright © 2026 NutriVínculo. Todos os direitos reservados. Software proprietário (`UNLICENSED`).
