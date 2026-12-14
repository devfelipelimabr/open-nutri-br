# OpenNutri BR — Versão Web (Node.js + SQLite)

Versão web multiusuário do **OpenNutri BR** com servidor **Node.js (Express) + SQLite (`better-sqlite3`)** e interface **React + Vite**.

## Arquitetura

- **Reuso direto do domínio auditado (`../mobile/src`)**: as 55 calculadoras clínicas, curvas oficiais da OMS, 597 alimentos da TACO (4ª edição), migrações do SQLite, repositórios, geradores de PDF e criptografia de backup (AES-256-GCM) são os **mesmos arquivos** do aplicativo móvel — sem duplicação.
- **Um SQLite por profissional**: as contas e sessões ficam em `data/contas.sqlite` (senhas com `scrypt` e cookies `HttpOnly`), enquanto os dados clínicos de cada nutricionista ficam isolados em `data/usuarios/<id>.sqlite` usando exatamente o mesmo esquema do app Android/iOS.
- **Backup intercambiável**: um backup cifrado (`.onutri.json`) exportado na web restaura no app Android/iOS e vice-versa.
- **Cálculos verificados no servidor**: além do cálculo em tempo real no navegador, ao salvar um cálculo o servidor recalcula o resultado usando a fórmula auditada antes de gravar no SQLite.

## Como rodar

Requer **Node.js 22+**.

```bash
cd web
npm install
```

### Desenvolvimento (API + Vite com hot reload)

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
| `TRUST_PROXY` | `true` em produção | Confia em `X-Forwarded-For` atrás de proxy reverso (Nginx, Render, etc.) |

## Testes e verificação

```bash
npm run typecheck
npm test
npm run build
```
