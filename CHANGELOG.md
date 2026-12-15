# Novidades — NutriVínculo

Todas as mudanças relevantes da plataforma **NutriVínculo** ficam registradas aqui.

O formato segue o [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e o [Versionamento Semântico](https://semver.org/lang/pt-BR/). Mudanças de fórmula, ponto de corte ou classificação aparecem também na versão da própria calculadora (`formula_version`) e na auditoria do método.

## [Não lançado]

### Alterado
- Atualização de avisos legais, Termos de Uso e documentação refletindo o licenciamento proprietário e comercial do NutriVínculo (não open source).

## [1.0.0] - 2026-11-19

Lançamento da plataforma NutriVínculo.

### Adicionado
- 55 calculadoras clínicas em consultório, hospitalar e UTI, pediatria e exames laboratoriais, organizadas por público (criança, adulto, idoso) e com resultado enquanto se digita.
- Auditoria científica documentada de cada método: fórmula, pontos de corte, fontes com grau de acesso, ressalvas e um exemplo resolvido que é também vetor de teste.
- Curvas de crescimento da OMS com escore-Z e classificação do SISVAN.
- Fichas de pacientes com atendimentos, gráfico de evolução, cálculos salvos com a versão da fórmula, arquivos e PDF da ficha.
- Plano alimentar e recordatório 24 h com os 597 alimentos da TACO (4ª edição), com totais, macronutrientes, meta de energia e PDF.
- Agenda e tarefas clínicas integradas ao consultório.
- Backup em arquivo protegido por senha (AES-256-GCM) e conformidade completa com a LGPD.
- Tela "Sobre e créditos" com versão, novidades, aviso de propriedade intelectual e créditos de terceiros.
- Central de ajuda integrada com busca nos guias e nas calculadoras.
- Visual acolhedor nos temas claro e escuro, com contraste AA medido e suporte a leitores de tela e acessibilidade.

### Segurança
- Isolamento físico de dados por consultório (banco SQLite dedicado), senhas com `scrypt`, sessões `HttpOnly` e zero cookies de rastreamento ou anúncios.
