# Módulo Mobilização Musical

## Objetivo

Monitorar eventos musicais e agendas de missas, organizar locais e mobilizações e apoiar a confirmação cadastral da equipe vinculada ao tenant.

## Dados principais

`music_event_candidates`, `music_venues`, `music_monitor_runs`, `music_monitor_errors`, `music_source_posts`, `sunday_mass_schedules`, `sunday_mobilizations`, `sunday_mass_runs`, `weekday_mass_schedules` e `weekday_mass_runs`.

## Acesso

Administradores do tenant possuem acesso conforme função. Há permissões específicas de líder implementadas para fluxos musicais existentes; qualquer generalização deve substituir verificações nominais por permissão explícita e ser registrada em ADR.

## Fluxos

1. Monitores coletam ou auditam fontes configuradas.
2. Candidatos a evento e locais são persistidos com tenant.
3. Usuário autorizado aceita, rejeita ou complementa dados.
4. Agendas de domingo e dias úteis alimentam mobilizações.
5. Comunicações de confirmação cadastral usam WhatsApp quando configurado.

## Regras

- Resultado de monitor deve informar execução, falha e fonte.
- Itens repetidos precisam de deduplicação antes de criar mobilização.
- Operação agendada não deve atravessar tenants.
- Geocodificação ou classificação automatizada não substitui revisão quando houver ambiguidade.
- Dados de contato e comunidade religiosa são pessoais e devem seguir o modelo de segurança.

## Implementação

- Interface: `app/music-events-view.tsx`, `app/sunday-masses-view.tsx`, `app/weekday-masses-view.tsx`.
- Backend: `functions/src/music-monitor.ts` e handlers relacionados em `functions/src/index.ts`.
- Segurança: `firestore.rules`.
