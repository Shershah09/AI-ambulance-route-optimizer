// 📐 Haversine distance (heuristic)
function calculateHeuristic(lat1, lon1, lat2, lon2) {

    let R = 6371; // km

    let dLat = (lat2 - lat1) * Math.PI / 180;
    let dLon = (lon2 - lon1) * Math.PI / 180;

    let a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(lat1 * Math.PI / 180) *
        Math.cos(lat2 * Math.PI / 180) *
        Math.sin(dLon / 2) * Math.sin(dLon / 2);

    let c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

    return R * c; // in km


}// 🌍 Initialize Map (Akurdi - DY Patil area)
let map = L.map('map').setView([18.648, 73.7596], 14);

// 🗺️ Load OpenStreetMap
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '© OpenStreetMap'
}).addTo(map);

let userMarker;
let routeLine;
let userLat, userLon;

// 📍 Get Current Location
function getLocation() {
    if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(showPosition);
    } else {
        alert("Geolocation not supported");
    }
}

// 📌 Show User Location
function showPosition(position) {
    userLat = position.coords.latitude;
    userLon = position.coords.longitude;

    map.setView([userLat, userLon], 14);

    if (userMarker) map.removeLayer(userMarker);

    userMarker = L.marker([userLat, userLon])
        .addTo(map)
        .bindPopup("📍 You are here")
        .openPopup();

    findHospitals(userLat, userLon);
}

// 🏥 Fetch hospitals
function findHospitals(lat, lon) {

    let query = `
    [out:json];
    node["amenity"="hospital"](around:5000, ${lat}, ${lon});
    out;
    `;

    fetch("https://overpass-api.de/api/interpreter", {
        method: "POST",
        body: query
    })
    .then(res => res.json())
    .then(data => {

        let hospitals = [];

        data.elements.forEach(h => {
            hospitals.push({
                lat: h.lat,
                lon: h.lon,
                name: h.tags?.name || "Hospital"
            });
        });

        // 📏 Sort by straight distance (only for filtering)
        hospitals.sort((a, b) => {
            let d1 = Math.hypot(lat - a.lat, lon - a.lon);
            let d2 = Math.hypot(lat - b.lat, lon - b.lon);
            return d1 - d2;
        });

        // 🎯 Take only 5 nearest
        hospitals = hospitals.slice(0, 5);

        // 📍 Show markers
       hospitals.forEach(h => {

    let marker = L.marker([h.lat, h.lon]).addTo(map);

    marker.bindPopup("🏥 " + h.name);

    // 🔥 store data inside marker
    marker.hospitalData = h;

    // 👉 CLICK → show A*
    marker.on("click", function () {

        let item = results.find(r => r.hospital.name === h.name);

        drawRoute(userLat, userLon, h.lat, h.lon);

        updateUI(item);
    });

    // 👉 HOVER → show quick info
    marker.on("mouseover", function () {

        let item = results.find(r => r.hospital.name === h.name);

        marker.bindPopup(`
            🏥 ${h.name}<br>
            ⏱ ${(item.duration/60).toFixed(1)} mins<br>
            🧠 A*: ${item.score.toFixed(2)}
        `).openPopup();
    });

});

        // 🤖 Find best hospital (smart logic)
        findBestHospital(lat, lon, hospitals);

    })
    .catch(err => console.error(err));
}


// 🧠 Find BEST + Top 3 hospitals
function findBestHospital(userLat, userLon, hospitals) {

    let apiKey = "eyJvcmciOiI1YjNjZTM1OTc4NTExMTAwMDFjZjYyNDgiLCJpZCI6Ijc3OTVlZGYxMjZkODQ4MWViYzllZTRmYjFiZjA0OTI2IiwiaCI6Im11cm11cjY0In0=";

    let promises = hospitals.map(h => {

        return fetch("https://api.openrouteservice.org/v2/directions/driving-car", {
            method: "POST",
            headers: {
                "Authorization": apiKey,
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                coordinates: [
                    [userLon, userLat],
                    [h.lon, h.lat]
                ]
            })
        })
        .then(res => res.json())
        .then(data => {

            let summary = data.routes[0].summary;

            let g = summary.duration; // actual cost (seconds)
let hScore = calculateHeuristic(userLat, userLon, h.lat, h.lon) * 60; 
// convert km → approx time (1km ≈ 60 sec rough)

let f = g + hScore;

return {
    hospital: h,
    duration: g,
    distance: summary.distance,
    heuristic: hScore,
    score: f
};
        });

    });

    Promise.all(promises).then(results => {

    // 🔥 sort by A*
    results.sort((a, b) => a.score - b.score);

    let best = results[0];

    // 🧹 remove old markers
    map.eachLayer(layer => {
        if (layer instanceof L.Marker && layer !== userMarker) {
            map.removeLayer(layer);
        }
    });

    // 🏥 create markers with A*
    results.forEach(item => {

        let marker = L.marker([
            item.hospital.lat,
            item.hospital.lon
        ]).addTo(map);

        marker.bindPopup(`🏥 ${item.hospital.name}`);

        marker.on("click", function () {
            drawRoute(userLat, userLon,
                item.hospital.lat,
                item.hospital.lon
            );

            updateUI(item);
        });

        marker.on("mouseover", function () {
            marker.bindPopup(`
                🏥 ${item.hospital.name}<br>
                ⏱ ${(item.duration/60).toFixed(1)} mins<br>
                🧠 A*: ${item.score.toFixed(2)}
            `).openPopup();
        });

    });

    // 🚑 auto best
    drawRoute(userLat, userLon,
        best.hospital.lat,
        best.hospital.lon
    );

    updateUI(best);
});
}


// 🎯 Select hospital manually
function selectHospital(lat, lon, name) {

    drawRoute(userLat, userLon, lat, lon);

    document.getElementById("hospitalName").innerText =
        "🏥 Selected: " + name;
}


// 🚗 Draw route
function drawRoute(userLat, userLon, hospLat, hospLon) {

    let apiKey = "eyJvcmciOiI1YjNjZTM1OTc4NTExMTAwMDFjZjYyNDgiLCJpZCI6Ijc3OTVlZGYxMjZkODQ4MWViYzllZTRmYjFiZjA0OTI2IiwiaCI6Im11cm11cjY0In0=";

    fetch("https://api.openrouteservice.org/v2/directions/driving-car/geojson", {
        method: "POST",
        headers: {
            "Authorization": apiKey,
            "Content-Type": "application/json"
        },
        body: JSON.stringify({
            coordinates: [
                [userLon, userLat],
                [hospLon, hospLat]
            ]
        })
    })
    .then(res => {
        if (!res.ok) throw new Error("API Error: " + res.status);
        return res.json();
    })
    .then(data => {

        let coords = data.features[0].geometry.coordinates;

        let latlngs = coords.map(c => [c[1], c[0]]);

        if (routeLine) map.removeLayer(routeLine);

        routeLine = L.polyline(latlngs, {
            color: "red",
            weight: 5
        }).addTo(map);

    })
    .catch(err => {
        console.error(err);
        alert("Route failed ❌");
    });
}

// 🧠 Update UI with A* details
function updateUI(item) {

    let g = (item.duration / 60); // actual time (mins)
    let h = (item.heuristic / 60); // heuristic (mins)
    let f = item.score / 60; // A* total

    document.getElementById("hospitalName").innerText =
        "🏥 Selected: " + item.hospital.name;

    document.getElementById("distance").innerText =
        "📏 Distance: " + (item.distance / 1000).toFixed(2) + " km";

    document.getElementById("time").innerText =
        "⏱ Time (g): " + g.toFixed(2) + " mins";

    document.getElementById("astar").innerText =
        "🧠 A*: f = g + h = " + f.toFixed(2) +
        " (" + g.toFixed(2) + " + " + h.toFixed(2) + ")";

    document.getElementById("infoPanel").style.display = "block";
}