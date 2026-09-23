# YouTube Report — Dashboard público sem login

Dashboard em HTML, CSS e JavaScript para visualizar dados públicos de um canal do YouTube usando somente a YouTube Data API v3.

## Experiência de uso

1. Configure a API Key uma única vez em `js/config.js`.
2. Abra o site.
3. O dashboard consulta o canal automaticamente e monta o relatório.
4. Use **Atualizar** quando quiser refazer a consulta.

Não existe login, OAuth ou escolha de conta.

## O que aparece no painel

- Inscritos públicos
- Visualizações do canal
- Quantidade de vídeos públicos
- Média e mediana de views
- Engajamento calculado a partir de likes + comentários / views
- Ritmo médio de publicação
- Vídeos publicados nos últimos 30 dias
- Ranking dos vídeos mais vistos
- Melhor velocidade média de views/dia
- Últimos vídeos com comparação de views/dia contra a mediana do canal
- Catálogo completo com pesquisa, filtro por período e ordenação
- Layout específico para celular, sem depender de tabela horizontal

## Configuração

Edite `js/config.js`:

```js
export const CHANNEL_ID = "UC7j2YvVEVc174XBQvm7Yvxg";
export const API_KEY = "COLE_SUA_API_KEY_AQUI";
```

A chave normalmente começa com `AIza...`.

No Google Cloud, habilite **YouTube Data API v3** e restrinja a chave:

- à YouTube Data API v3;
- aos HTTP referrers/domínios em que o site será hospedado.

## Métricas que não são exibidas

Tempo assistido, retenção, CTR, receita, impressões e origem de tráfego dependem da YouTube Analytics API e OAuth. O dashboard não tenta estimar essas métricas.

## Observação sobre views/dia

`views/dia` é uma média simples entre as views acumuladas e a idade do vídeo. É útil para comparar vídeos de idades diferentes, mas não representa o histórico real diário de visualizações.
