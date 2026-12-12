# Rideau Canal Monitoring Dashboard

## Overview

This Flask dashboard reads five-minute sensor aggregates from Azure Cosmos DB. It displays live conditions for Dow's Lake, Fifth Avenue, and NAC, along with an overall safety status and a one-hour ice thickness chart.

[Open the dashboard on Azure App Service](https://rideau-canal-dashboard-ellie-cua3fgg7ghf8a4d6.northcentralus-01.azurewebsites.net/)

## Prerequisites

- Python 3.12
- An Azure Cosmos DB for NoSQL account with `RideauCanalDB` and `SensorAggregations`
- A Cosmos DB account endpoint and read-only key
- Azure CLI for deployment

## Installation

In PowerShell, run the following from this repository's root:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

## Configuration and Local Usage

Copy `.env.example` to `.env` and fill in `COSMOS_ENDPOINT` and `COSMOS_KEY`. Then start Flask:

```powershell
.\.venv\Scripts\python.exe -m flask --app app run
```

Open `http://127.0.0.1:5000/`. The sensor simulator and Stream Analytics job should be running to produce new data.

## API Endpoints

| Endpoint | Description |
| --- | --- |
| `GET /` | Serves the dashboard. |
| `GET /api/latest` | Returns the latest available five-minute aggregate for each location. |
| `GET /api/history` | Returns average ice thickness records from the last hour for the trend chart. |

Example requests:

```text
GET /api/latest
GET /api/history
```

Example `/api/latest` response showing one location:

```json
[
  {
    "location": "Dow's Lake",
    "timestamp": "2026-12-12T22:20:00.0000000Z",
    "avgIceThickness": 33.9,
    "avgSurfaceTemperature": -3.9,
    "maxSnowAccumulation": 1.5,
    "avgExternalTemperature": -6.9,
    "readingCount": 30,
    "safetyStatus": "Safe"
  }
]
```

Example `/api/history` response showing one data point:

```json
[
  {
    "location": "Dow's Lake",
    "timestamp": "2026-12-12T22:20:00.0000000Z",
    "avgIceThickness": 33.9
  }
]
```

## Deployment to Azure App Service

1. Create a Linux Web App with the Python 3.12 runtime.
2. In **Settings → Environment variables → App settings**, add `COSMOS_ENDPOINT`, `COSMOS_KEY`, and `SCM_DO_BUILD_DURING_DEPLOYMENT=true`.
3. Create a ZIP containing `app.py`, `requirements.txt`, `templates/`, and `static/` at the root:

   ```powershell
   $dashboardZip = Join-Path $env:TEMP 'rideau-canal-dashboard.zip'
   .\.venv\Scripts\python.exe -m zipfile -c $dashboardZip app.py requirements.txt templates static
   ```

4. Sign in to Azure and deploy the ZIP. Replace the resource group and Web App names if using different resources:

   ```powershell
   az login
   az webapp deploy --resource-group cst8916-final --name rideau-canal-dashboard-ellie --src-path "$dashboardZip" --type zip
   ```

5. Open the Web App's default domain and verify the three cards and the historical chart.

## Dashboard Features

- **Live location cards:** Show the latest available aggregate and safety status at each site.
- **Overall system status:** Shows the most severe reported status. The dashboard only shows overall `Safe` when all three locations report `Safe`.
- **Automatic refresh:** The browser checks for new data approximately every 30 seconds. Stream Analytics produces new aggregates at five-minute window boundaries.
- **Historical trend:** Chart.js plots average ice thickness for all three sites over the last hour. The page displays times in the Ottawa time zone.

## Troubleshooting

- **No recent readings:** Check that the simulator and Stream Analytics job are running and that Cosmos DB contains recent records.
- **Azure returns HTTP 500:** Check **Monitoring → Log stream** for the Flask exception. If `/api/latest` also fails, check the App Service environment variables and Cosmos DB access.
- **`TemplateNotFound: index.html`:** Inspect the ZIP for `templates/index.html`, with `app.py` at the archive root. During this project, both packages contained the template and redeploying resolved the error. The underlying cause was not confirmed.

## AI Tools Used

ChatGPT assisted with the Flask routes, frontend code, comments, and deployment troubleshooting. I configured the Azure resources, tested the APIs and dashboard locally, and verified the live deployment.
