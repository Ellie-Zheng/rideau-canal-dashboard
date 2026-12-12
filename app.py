# AI Disclosure: ChatGPT assisted with writing and documenting the Flask API
# and the Azure Cosmos DB query.

import os
from datetime import datetime, timedelta, timezone
from azure.cosmos import CosmosClient
from dotenv import load_dotenv
from flask import Flask, jsonify, render_template


# README - Web Dashboard backend / Configuration:
# Load the Cosmos DB endpoint and read-only key from .env for local testing.
# Azure App Service will provide the same variables through its app settings
# when the dashboard is deployed.
load_dotenv()

# Create the Flask application that will serve the dashboard's API endpoints.
app = Flask(__name__)


# README - Technical Specifications 3: Data Storage (Cosmos DB):
# Connect to the existing RideauCanalDB database and SensorAggregations
# container. Stream Analytics writes the five-minute aggregates there,
# and Flask reads those saved results for the dashboard.
client = CosmosClient(
    os.environ["COSMOS_ENDPOINT"],
    credential=os.environ["COSMOS_KEY"],
)
database = client.get_database_client("RideauCanalDB")
container = database.get_container_client("SensorAggregations")


# README - Web Dashboard: Real-time data display (3 location cards):
# These names match the values stored in the Cosmos DB `location` field.
# Each location has its own card and is also a Cosmos DB partition value
# because the container's partition key is /location.
LOCATIONS = ("Dow's Lake", "Fifth Avenue", "NAC")


# README - Web Dashboard: Live readings and safety status badges:
# Sort by the five-minute window timestamp, newest first. TOP 1 returns
# only the latest aggregate from the location partition passed to the query.
#
# The API returns the location and timestamp so the card can identify the
# site and show when its latest window ended. It also returns the aggregate
# measurements and reading count. The frontend will use the safetyStatus
# already calculated by Stream Analytics to display Safe, Caution, or Unsafe.
LATEST_QUERY = """
SELECT TOP 1
    c.location,
    c["timestamp"],
    c.avgIceThickness,
    c.avgSurfaceTemperature,
    c.maxSnowAccumulation,
    c.avgExternalTemperature,
    c.readingCount,
    c.safetyStatus
FROM c
ORDER BY c["timestamp"] DESC
"""

# README - Web Dashboard frontend:
# Serve the dashboard at the root URL. The HTML loads JavaScript that calls
# /api/latest for live data, so the browser never needs the Cosmos DB key.
@app.get("/")
def dashboard():
    return render_template("index.html")

# README - Dashboard Repository: API Endpoints:
# GET /api/latest returns the latest available aggregate for each site.
# The frontend will call this endpoint to populate the three location cards.
@app.get("/api/latest")
def latest_readings():
    readings = []

    for location in LOCATIONS:
        # Query one location at a time so each card gets that site's latest
        # record, even if the sites' most recent timestamps are different.
        items = container.query_items(
            query=LATEST_QUERY,
            partition_key=location,
        )

        # A location can have no saved aggregate yet while the first
        # five-minute window is still being collected.
        latest = next(iter(items), None)
        if latest is not None:
            readings.append(latest)

    # Flask converts the list of records to a JSON response that the
    # dashboard's JavaScript can read.
    return jsonify(readings)

# README - Historical trend charts (last hour):
# Select the average ice thickness from each five-minute window in the
# requested period. The timestamp is stored in Cosmos DB as a UTC string.
HISTORY_QUERY = """
SELECT c.location, c["timestamp"], c.avgIceThickness
FROM c
WHERE c["timestamp"] >= @cutoff
ORDER BY c["timestamp"] ASC
"""


# README - Dashboard Repository: API Endpoints.
# GET /api/history returns the last hour of ice thickness readings for
# the three locations. Each location is queried using its /location partition.
@app.get("/api/history")
def ice_thickness_history():
    # Match the UTC timestamp format used by Stream Analytics, including
    # seven fractional digits, so Cosmos DB can compare the strings directly.
    one_hour_ago = datetime.now(timezone.utc) - timedelta(hours=1)
    cutoff = one_hour_ago.strftime("%Y-%m-%dT%H:%M:%S.%f") + "0Z"

    readings = []
    for location in LOCATIONS:
        items = container.query_items(
            query=HISTORY_QUERY,
            parameters=[{"name": "@cutoff", "value": cutoff}],
            partition_key=location,
        )
        readings.extend(items)

    # The dashboard groups these records by location to draw three lines.
    return jsonify(readings)