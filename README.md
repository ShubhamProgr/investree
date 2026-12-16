# Investree

**Simulate today. Invest smarter tomorrow.**

Investree is an educational stock-market **paper-trading simulator**. Users pick stocks,
allocate virtual money, and track a simulated portfolio while a Random Forest classifier
estimates whether each stock is likely to move up or down over the next few sessions.

> Investree is not a brokerage. It does not place real trades, connect to brokerage
> accounts, or guarantee returns. Predictions are probabilities, not price targets, and
> nothing here is personalised financial advice.

---

## Architecture

```
┌──────────────────────────┐        ┌───────────────────────────────────────────┐
│  Next.js + React + TS    │        │                  AWS                       │
│  (frontend)              │        │                                           │
│  • portfolio builder     │        │  EventBridge Scheduler                     │
│  • dashboard / charts    │        │        │                                   │
│  • correlation heatmap   │        │        ▼                                   │
└───────────┬──────────────┘        │  Lambda: refresh_handler                   │
            │                       │   • yfinance download + validation        │
            │ REST                  │   • feature engineering                    │
            ▼                       │   • train RF if no model                   │
┌──────────────────────────┐        │   • inference + predictions               │
│  Flask API               │        │        │                                   │
│  • portfolios/holdings   │        │        ▼                                   │
│  • yfinance history      │        │  Amazon S3 (raw/processed/models/preds)    │
│  • valuation + P/L       │        │        ▲                                   │
│  • correlation           │        │        │                                   │
└───────────┬──────────────┘        │  API Gateway → Lambda: api_handler         │
            │                       │        ▲                                   │
            ▼                       │  CloudWatch logs + alarms                  │
┌──────────────────────────┐        │  IAM least-privilege roles                 │
│ Supabase Postgres        │        │  (optional) ECS Fargate for heavy batch    │
│ (or local SQLite)        │        └───────────────────────────────────────────┘
└──────────────────────────┘
```

Responsibilities are intentionally separated:

- **Flask + Supabase/SQLite** own user-specific portfolios, holdings, and snapshots.
- **AWS S3** owns market datasets, model artifacts, and prediction outputs.
- **API Gateway + Lambda** expose AWS-stored predictions/model/analysis to the UI.
- **EventBridge Scheduler** runs the refresh workflow on trading days.
- **CloudWatch** records logs and raises alarms on Lambda failures/throttles.

When `NEXT_PUBLIC_AWS_API_URL` is set, the frontend reads predictions, model metadata,
and correlation from API Gateway; otherwise it falls back to the Flask API.

---

## Repository layout

```
investree/
├── backend/
│   ├── app.py                     # Flask dev entry point
│   ├── requirements.txt
│   ├── supabase_schema.sql        # Postgres schema for Supabase
│   └── investree/
│       ├── app.py                 # Flask app factory + routes
│       ├── config.py              # env-based settings
│       ├── storage.py             # S3 / local object storage abstraction
│       ├── market_data.py         # yfinance download + validation
│       ├── features.py            # technical features + target
│       ├── analysis.py            # correlation, volatility, concentration
│       ├── portfolio.py           # simulation calculations
│       ├── db.py                  # Supabase PostgREST + SQLite fallback
│       ├── ml/train.py            # Random Forest training + evaluation
│       ├── ml/predict.py          # inference + prediction output
│       ├── jobs/refresh.py        # idempotent refresh workflow
│       └── aws/lambda_handler.py  # refresh_handler + api_handler
├── frontend/                      # Next.js App Router (TypeScript)
├── infra/
│   ├── template.yaml              # AWS SAM stack
│   ├── samconfig.toml
│   ├── deploy.sh
│   ├── build-fargate.sh
│   └── ecs/Dockerfile
└── Makefile
```

---

## Quick start (local, no cloud required)

### 1. Backend

```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate   # optional but recommended
pip install -r requirements.txt
python app.py                                         # http://localhost:5000
```

Configuration lives in the shared `.env` at the repository root (used by both backend and
frontend). It ships with local-storage + SQLite defaults; edit it to add Supabase or AWS
settings.

With the defaults the backend uses:

- **Storage:** `backend/.data/` (same key layout as S3)
- **Database:** `backend/.data/investree.db` (SQLite)

### 2. Seed data, train, and predict

```bash
cd backend

# Download OHLCV for the configured tickers into local storage
python -m investree.jobs.refresh --tickers RELIANCE.NS TCS.NS INFY.NS --retrain

# Or run the steps individually
python -m investree.ml.train --tickers RELIANCE.NS TCS.NS --horizon 5
python -m investree.ml.predict
```

The first refresh downloads 5 years of history, writes raw/processed CSVs, trains the
model, and writes predictions. Subsequent runs reuse stored data unless refreshed.

### 3. Frontend

```bash
cd frontend
npm install            # or: bun install
npm run dev            # http://localhost:3000
```

Frontend configuration lives in the shared root `.env` (API base URL and optional AWS API URL).

---

## Data pipeline (yfinance only)

`market_data.download_ticker` downloads OHLCV data with `yfinance`, then:

- flattens single/multi-index columns,
- normalises `Adj Close` → `adj_close`,
- coerces numeric values, drops duplicate dates (keeps last), sorts chronologically,
- drops rows without a valid positive close, clips volume to ≥ 0,
- retries transient provider failures with backoff,
- raises typed `InvalidTickerError` / `DownloadError`.

No news feeds, sentiment analysis, FinBERT, or secondary data providers are used.

### Storage layout

```
investree-data/
  raw/ticker=RELIANCE.NS/year=2026/month=12/ohlcv.csv
  processed/ticker=RELIANCE.NS/year=2026/month=12/features.csv
  processed/models/random-forest/model.joblib
  processed/predictions/prediction_date=2026-12-08/predictions.json
  processed/analysis/returns.csv
  processed/analysis/correlation.csv
  processed/analysis/covariance.csv
  processed/analysis/volatility.json
  processed/portfolio/performance.json
  metadata/datasets/raw.json
  metadata/datasets/processed.json
  metadata/models/random-forest/model_metadata.json
```

Three top-level folders form the data lake: `raw/` holds the untouched OHLCV
data from yfinance, `processed/` holds derived features, analysis matrices
(returns, correlation, covariance, volatility), equal-weight portfolio
performance, plus trained models and predictions, and `metadata/` holds dataset
manifests (source, symbols, period, last-update timestamp, version) and model
metadata.

Keys are derived from the data, never hardcoded. Rerunning the same ticker/date
overwrites the same key, so the workflow is idempotent.

---

## Machine learning

- **Model:** `RandomForestClassifier` (300 trees, max depth 8, balanced class weights).
- **Horizon:** next 5 trading sessions by default (`MODEL_HORIZON_DAYS`).
- **Target:** `1` if the future adjusted close is strictly higher than the current
  adjusted close, else `0`. **Unchanged prices are treated as down (0).**
- **Features (market data only):** daily and lagged returns, SMA 5/10/20/50 and
  price-to-SMA ratios, rolling volatility 5/10/20, volume change and volume/SMA ratio,
  RSI(14), MACD/signal/histogram, and high-low range.

### Evaluation

- **Chronological split only** (70% train / 15% validation / 15% test). Rows are never
  shuffled across time, and features use only information available at each timestamp.
- Reports accuracy, precision, recall, F1, ROC-AUC, and a confusion matrix.
- Reports a **majority-class baseline** on the same validation/test windows.
- Metrics and split date ranges are stored in `model_metadata.json` and exposed at
  `/api/model`.

Directional accuracy on noisy daily data is usually modest. The baseline is included so
results are not overstated, and probabilities are explicitly **not** price targets.

---

## Portfolio simulation assumptions

- Fractional shares are allowed (whole shares if `fractional=false`).
- The reference price for a simulated entry and for valuation is the **latest available
  adjusted close** from yfinance.
- Quantity = allocated amount ÷ entry price.
- Unused virtual cash is tracked separately and added to total value.
- Allocations cannot exceed the portfolio's starting cash.
- Virtual amounts are displayed in INR for simplicity; no currency conversion is applied
  when the selected universe mixes NSE (`.NS`) and US tickers.
- Valuation snapshots are upserted once per portfolio per day.

The dashboard shows total value, total P/L, per-stock performance, allocation weights,
a value-over-time chart, and model predictions kept separate from realised simulated
returns.

---

## API reference

Flask (`http://localhost:5000`):

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | Health + active storage/database backends |
| GET | `/api/stocks?q=` | Search supported tickers |
| GET | `/api/stocks/<ticker>/history?period=1y` | OHLCV history (stored or downloaded) |
| GET | `/api/predictions?date=` | Latest or dated predictions |
| GET | `/api/model` | Model metadata and evaluation |
| POST | `/api/portfolios` | Create a portfolio with allocations |
| GET | `/api/portfolios?user_id=` | List a user's portfolios |
| GET | `/api/portfolios/<id>` | Valuation, holdings, history |
| POST | `/api/portfolios/<id>/holdings` | Add a holding |
| DELETE | `/api/portfolios/<id>/holdings/<holding_id>` | Remove a holding |
| DELETE | `/api/portfolios/<id>` | Delete a portfolio |
| GET | `/api/analysis/correlation?tickers=A,B` | Correlation/volatility/concentration |
| POST | `/api/jobs/refresh` | Run the refresh workflow (optional `X-Refresh-Token`) |

AWS API Gateway (`api_handler`) exposes: `/health`, `/predictions`, `/model`, `/stocks`,
`/history`, `/correlation`.

---

## Supabase

1. Create a Supabase project.
2. Run `backend/supabase_schema.sql` in the SQL editor.
3. Set `SUPABASE_URL` and `SUPABASE_KEY` in the root `.env`.
4. Restart the backend. `GET /api/health` should report `"database": "supabase"`.

If those variables are absent, Investree automatically uses SQLite with the same schema.

---

## AWS deployment (SAM)

Prerequisites: AWS CLI v2, AWS SAM CLI, Docker, and configured credentials. Check current
pricing and create a budget/alert before deploying.

```bash
cd infra
sam build --use-container
sam deploy --guided
```

Useful parameters:

| Parameter | Default | Notes |
|---|---|---|
| `BucketName` | auto | Globally unique S3 bucket name |
| `ScheduleExpression` | `cron(30 12 ? * MON-FRI *)` | UTC, weekdays after close |
| `ModelHorizonDays` | `5` | Prediction horizon |
| `Tickers` | sample list | Comma-separated supported universe |
| `EnableFargate` | `false` | Deploy optional ECS cluster/task |
| `AlarmEmail` | empty | Subscribes an email to the SNS alarm topic |

The stack creates:

- **S3 bucket** with versioning, encryption, public-access block, and lifecycle rule.
- **Lambda `investree-refresh`** (900 s) invoked by **EventBridge Scheduler**.
- **Lambda `investree-api`** behind **API Gateway (HTTP API)**.
- **CloudWatch** log groups, `Errors` and `Throttles` alarms, and an SNS topic.
- **IAM roles** scoped to the bucket/prefixes and specific log groups.
- Optional **ECS Fargate** cluster, task definition, and IAM roles.

Trigger the workflow manually:

```bash
aws lambda invoke --function-name investree-refresh --payload '{"retrain": true}' out.json
cat out.json
```

Point the frontend at the AWS data API using the `ApiUrl` stack output:

```bash
NEXT_PUBLIC_AWS_API_URL=https://<api-id>.execute-api.<region>.amazonaws.com
```

### Optional Fargate compute

For heavier training or long batch jobs, build and push the container, then redeploy with
Fargate enabled:

```bash
cd infra
./build-fargate.sh
sam deploy --parameter-overrides EnableFargate=true ContainerImage=<ecr-image-uri>
```

Run the task on demand with `aws ecs run-task` (awsvpc networking, public subnet or NAT
gateway required for yfinance access).

---

## Configuration

| Variable | Default | Purpose |
|---|---|---|
| `USE_LOCAL_STORAGE` | `true` | Use local directory instead of S3 |
| `INVESTREE_S3_BUCKET` | — | S3 bucket name |
| `AWS_REGION` | `us-east-1` | AWS region |
| `LOCAL_DATA_DIR` | `.data` | Local object-storage root |
| `SUPABASE_URL` / `SUPABASE_KEY` | — | Enable Supabase Postgres |
| `SQLITE_PATH` | `.data/investree.db` | SQLite fallback path |
| `MODEL_HORIZON_DAYS` | `5` | Prediction horizon |
| `HISTORY_PERIOD` | `5y` | yfinance history window |
| `INVESTREE_TICKERS` | sample list | Supported universe |
| `REFRESH_TOKEN` | — | Protects `POST /api/jobs/refresh` |
| `INVESTREE_API_KEY` | — | Shared key required on `/api/portfolios/*` when set |
| `NEXT_PUBLIC_API_URL` | `http://localhost:5000` | Flask base URL |
| `NEXT_PUBLIC_AWS_API_URL` | — | API Gateway base URL |
| `NEXT_PUBLIC_API_KEY` | — | Sent as `X-API-Key` to the Flask API |

---

## Testing

```bash
cd backend
python -m pytest -q
```

Coverage includes feature/target correctness and leak checks, market-data cleaning with a
mocked yfinance provider, portfolio math against known prices, storage/SQLite behaviour,
training + inference on synthetic data, and the Flask API flow.

Frontend checks:

```bash
cd frontend
npm run typecheck
npm run build
```

---

## Security, reliability, and cost

- No secrets are committed; use environment variables or a secrets manager.
- Lambda/ECS use IAM roles, never long-lived AWS keys; permissions are least-privilege.
- S3 blocks public access and restricts reads/writes to the bucket.
- `/api/portfolios/*` can be gated with `INVESTREE_API_KEY`; the refresh job can be
  gated with `REFRESH_TOKEN`.
- The current user id is a browser-generated demo identifier. Add real authentication
  and Supabase row-level security before exposing the app publicly.
- Downloads retry with backoff and failures are logged and collected per ticker.
- CloudWatch alarms notify on Lambda errors/throttles.
- Create an AWS Budget/billing alert and remove unused resources after testing.

---

## Out of scope

News analysis, sentiment analysis, real-money trading, brokerage integration, social
features, and AI chat are intentionally excluded. The app uses yfinance only.
