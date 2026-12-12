// AI Disclosure: ChatGPT assisted with dashboard rendering and refresh logic.

// README - Three location cards: use a fixed display order and match each
// card to the exact location name stored in Cosmos DB.
const locations = ["Dow's Lake", "Fifth Avenue", "NAC"];
const refreshIntervalMs = 30_000;
const cards = document.querySelector("#location-cards");
const overallBadge = document.querySelector("#overall-status");
const refreshStatus = document.querySelector("#refresh-status");

// Show times in Ottawa even if the visitor is in a different time zone.
const ottawaTime = new Intl.DateTimeFormat("en-CA", {
    dateStyle: "medium",
    timeStyle: "medium",
    timeZone: "America/Toronto",
});

function setBadge(element, status) {
    // README - Safety status badges: the data attribute controls the colour,
    // while the visible text identifies the actual status.
    element.textContent = status;
    element.dataset.status = status;
}

function addMetric(list, label, value) {
    // Use a description list to associate each measurement with its label.
    const term = document.createElement("dt");
    const description = document.createElement("dd");
    term.textContent = label;
    description.textContent = value;
    list.append(term, description);
}

function formatMeasurement(value, unit) {
    // Format real measurements to one decimal place and keep missing values
    // distinct from valid measurements of zero.
    return Number.isFinite(value)
        ? `${value.toFixed(1)} ${unit}`
        : "Unavailable";
}

function renderLocationCard(location, reading) {
    const card = document.createElement("article");
    card.className = "card";

    const heading = document.createElement("h3");
    heading.textContent = location;

    const badge = document.createElement("span");
    badge.className = "badge";
    setBadge(badge, reading?.safetyStatus ?? "Waiting for data");
    card.append(heading, badge);

    // README - Real-time data display: show the latest five-minute
    // aggregate for this site, with units and the window end time.
    if (reading) {
        const metrics = document.createElement("dl");
        addMetric(metrics, "Average ice thickness",
            formatMeasurement(reading.avgIceThickness, "cm"));
        addMetric(metrics, "Average surface temperature",
            formatMeasurement(reading.avgSurfaceTemperature, "°C"));
        addMetric(metrics, "Maximum snow accumulation",
            formatMeasurement(reading.maxSnowAccumulation, "cm"));
        addMetric(metrics, "Average external temperature",
            formatMeasurement(reading.avgExternalTemperature, "°C"));
        addMetric(metrics, "Readings", reading.readingCount);
        addMetric(metrics, "Window ended (Ottawa)",
            ottawaTime.format(new Date(reading.timestamp)));
        card.append(metrics);
    }

    return card;
}

function getOverallStatus(readingsByLocation) {
    // README - Overall System Status: report the most severe known status.
    // Only report Safe once there is a Safe result for all three locations.
    const statuses = locations.map(
        (location) => readingsByLocation.get(location)?.safetyStatus,
    );

    if (statuses.includes("Unsafe")) return "Unsafe";
    if (statuses.includes("Caution")) return "Caution";
    if (statuses.every((status) => status === "Safe")) return "Safe";
    return "Waiting for data";
}

// README - Historical trend charts: format the horizontal axis in Ottawa
// time and keep one Chart.js instance to update on every refresh.
const trendTime = new Intl.DateTimeFormat("en-CA", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Toronto",
});
const trendColors = ["#167752", "#a26717", "#b74150"];
let iceChart;

async function refreshIceTrend() {
    const status = document.querySelector("#trend-status");

    try {
        const response = await fetch("/api/history", { cache: "no-store" });
        if (!response.ok) {
            throw new Error(`History request failed: ${response.status}`);
        }

        const readings = await response.json();

        // Build one timeline shared by all sites. A missing reading stays
        // null, so a missing window is shown as a gap instead of zero ice.
        const timestamps = [...new Set(
            readings.map((reading) => reading.timestamp),
        )].sort();
        const labels = timestamps.map((timestamp) =>
            trendTime.format(new Date(timestamp)),
        );
        const datasets = locations.map((location, index) => {
            const valuesByTime = new Map(
                readings
                    .filter((reading) => reading.location === location)
                    .map((reading) => [reading.timestamp, reading.avgIceThickness]),
            );

            return {
                label: location,
                data: timestamps.map((timestamp) => valuesByTime.get(timestamp) ?? null),
                borderColor: trendColors[index],
                backgroundColor: trendColors[index],
            };
        });

        // Create the chart on the first successful request. Later requests
        // replace its data so the legend and axes remain in the same place.
        if (!iceChart) {
            iceChart = new Chart(document.querySelector("#ice-chart"), {
                type: "line",
                data: { labels, datasets },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: { legend: { position: "bottom" } },
                    scales: {
                        y: {
                            title: { display: true, text: "Ice thickness (cm)" },
                        },
                    },
                },
            });
        } else {
            iceChart.data = { labels, datasets };
            iceChart.update("none");
        }

        status.textContent = readings.length ? "" : "No readings in the last hour.";
    } catch (error) {
        console.error(error);
        status.textContent = "Could not refresh the historical trend.";
    }
}

async function refreshDashboard() {
    try {
        // README - Real-time data display: fetch the latest Cosmos DB
        // results through Flask. Rebuild the cards only after a successful
        // response so a temporary error leaves the previous readings visible.
        const response = await fetch("/api/latest", { cache: "no-store" });
        if (!response.ok) {
            throw new Error(`Latest readings request failed: ${response.status}`);
        }

        const readings = await response.json();
        const readingsByLocation = new Map(
            readings.map((reading) => [reading.location, reading]),
        );

        cards.replaceChildren(...locations.map(
            (location) => renderLocationCard(location, readingsByLocation.get(location)),
        ));
        setBadge(overallBadge, getOverallStatus(readingsByLocation));

        // Keep the time of the API check separate from the window timestamp
        // displayed inside each card.
        refreshStatus.textContent = `Last checked (Ottawa): ${ottawaTime.format(new Date())}`;
    } catch (error) {
        console.error(error);
        refreshStatus.textContent = "Could not refresh data. Retrying in 30 seconds.";
    } finally {
        // README - Auto-refresh every 30 seconds: refresh the trend with
        // the cards and wait for both requests before scheduling another check.
        await refreshIceTrend();
        window.setTimeout(refreshDashboard, refreshIntervalMs);
    }
}

// Load live data immediately when the page opens.
refreshDashboard();