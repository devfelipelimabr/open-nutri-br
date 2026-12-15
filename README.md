# NutriVínculo — Plataforma Clínica SaaS para Nutricionistas

> **Software proprietário — Todos os direitos reservados.** Este repositório contém código-fonte comercial e confidencial do **NutriVínculo** (não open source). Consulte [LICENSE](LICENSE).

Plataforma SaaS multiusuário de apoio clínico para nutricionistas brasileiros e clínicas de nutrição, em conformidade com a Lei nº 13.709/2018 (LGPD).

- **Endereço de produção:** `https://nutri-vinculo.discloud.dev`
- **Público:** Nutricionistas (CRN) e clínicas de nutrição

> **Aviso clínico:** As calculadoras apoiam a decisão do nutricionista e não substituem a avaliação e o julgamento clínico profissional.

## Principais Recursos

- **55 calculadoras clínicas auditadas** organizadas por público (criança/adolescente, adulto e idoso) em Consultório, Hospitalar/UTI, Pediatria e Exames Laboratoriais.
- **Curvas de crescimento da OMS** (2006 e 2007) com escore-Z e classificação do SISVAN.
- **Prontuário eletrônico** com anamnese, evoluções antropométricas, gráficos, anexos, cálculos salvos com versão da fórmula e exportação em PDF.
- **Plano alimentar e recordatório 24h** com os 597 alimentos da Tabela TACO (4ª edição — NEPA/UNICAMP).
- **Agenda, tarefas clínicas e PWA instalável** com experiência mobile-first e temas claro/escuro.
- **Arquitetura multi-tenant isolada e adequação à LGPD:** banco SQLite dedicado por consultório, senhas com `scrypt`, sessões `HttpOnly`, mascaramento de CPF com auditoria, TCLE/Art. 14 para menores, portal DSAR/DPO, ROPA e backup cifrado (AES-256-GCM).
- **Painel administrativo SaaS** para gestão de contas, planos, solicitações LGPD e monitoramento operacional.

## Estrutura do Workspace

- `web/` — Aplicação SaaS Web (Node.js + Express + SQLite + React + Vite + PWA)
- `mobile/` — Domínio clínico compartilhado (calculadoras, TACO, OMS, schemas e app móvel)
- `backend/` — Implementação de referência das fórmulas clínicas
- `shared/` — Vetores de teste e auditoria científica dos métodos
- `docs/` — Documentação técnica, métodos científicos e guias

## Execução Local (SaaS Web)

Requer **Node.js 20+**.

```bash
npm install
npm run dev
```

### Verificação e Build de Produção

```bash
npm run lint
npm test
npm run build
npm start
```

## Segurança e Suporte

- **Relato de vulnerabilidades:** consulte [SECURITY.md](SECURITY.md)
- **Suporte técnico e dúvidas:** consulte [SUPPORT.md](SUPPORT.md)
- **Histórico de versões:** consulte [CHANGELOG.md](CHANGELOG.md)

## Propriedade Intelectual e Créditos de Terceiros

Copyright © 2026 NutriVínculo. Todos os direitos reservados.

Este software é proprietário e comercial (ver [LICENSE](LICENSE)). Não é distribuído sob licença de código aberto.

**Bases científicas e créditos:**
- **Tabela Brasileira de Composição de Alimentos (TACO), 4ª edição**, NEPA/UNICAMP, 2011.
- **Padrões de crescimento infantil da OMS (2006) e referência OMS 2007** (tabelas LMS oficiais).
- Componentes de software de terceiros mantêm seus respectivos avisos de direitos autorais e licenças.
