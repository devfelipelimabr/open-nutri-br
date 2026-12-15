# Política de Segurança — NutriVínculo

O **NutriVínculo** trata dados sensíveis de saúde sob a LGPD (Lei nº 13.709/2018). Falhas de segurança são tratadas com prioridade máxima pela equipe responsável pela plataforma.

## Como relatar uma vulnerabilidade

**Não divulgue vulnerabilidades publicamente.** Envie o relato de forma confidencial para o canal do Encarregado de Dados / Segurança:

- **E-mail:** `privacidade@nutrivinculo.com.br`
- **Portal LGPD / DSAR:** `https://nutri-vinculo.discloud.dev/privacidade`

Inclua, sempre que possível:

- a URL ou tela afetada, navegador e sistema operacional;
- o impacto observado (ex.: quebra de isolamento entre contas, bypass de autenticação ou falha na cifra de backup);
- os passos para reproduzir utilizando apenas **dados fictícios** (nunca envie dados reais de pacientes).

## Escopo prioritário

- **Isolamento multi-tenant:** qualquer acesso indevido entre bancos SQLite isolados de consultórios distintos.
- **Autenticação, sessões e CSRF:** falhas em `scrypt`, cookies `HttpOnly`, OAuth 2.0 Google ou proteção CSRF.
- **Backup cifrado:** vulnerabilidades na criptografia AES-256-GCM / PBKDF2-SHA256 ou na validação de arquivos na restauração.
- **Privacidade e LGPD:** vazamento de dados pessoais sensíveis, registros de auditoria ou painel administrativo.

## Propriedade

Copyright © 2026 NutriVínculo. Todos os direitos reservados.
