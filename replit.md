# Workspace

## Overview

pnpm workspace monorepo using TypeScript. Each package manages its own dependencies.

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **API framework**: Express 5
- **Database**: PostgreSQL + Drizzle ORM
- **Validation**: Zod (`zod/v4`), `drizzle-zod`
- **API codegen**: Orval (from OpenAPI spec)
- **Build**: esbuild (CJS bundle)
- **Data source**: Binance US API (`api.binance.us`)
- **Indicators**: `technicalindicators` (RSI, MACD, Bollinger Bands)

## Key Commands

- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- `pnpm --filter @workspace/api-server run dev` — run API server locally

See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details.

## Trading Signal Endpoints

All endpoints served under `/api`:

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/signals/symbols` | List of 15 popular USDT pairs |
| GET | `/api/signals/:symbol` | Composite BUY/SELL/HOLD signal |
| GET | `/api/signals/:symbol/indicators` | Raw RSI, MACD, Bollinger values |

### Query parameters (`/signals/:symbol` and `/signals/:symbol/indicators`)

| Param | Default | Range |
|-------|---------|-------|
| `interval` | `1h` | `1m` `3m` `5m` `15m` `30m` `1h` `2h` `4h` `6h` `8h` `12h` `1d` `3d` `1w` `1M` |
| `limit` | `100` | 50–500 |

### Signal logic

- **RSI**: BUY < 30 (oversold), SELL > 70 (overbought), HOLD 30–70
- **MACD**: BUY on histogram crossover above zero or MACD > signal with positive histogram; SELL on crossover below zero or MACD < signal with negative histogram
- **Bollinger Bands**: BUY at/below lower band or %B < 20%, SELL at/above upper band or %B > 80%
- **Composite**: majority vote across the three indicators; confidence = HIGH (3/3), MEDIUM (2/3), LOW (split)
