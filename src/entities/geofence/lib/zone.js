/**
 * Safe-zone checks for the maps (Home, Geofences and Live Track). Needs Leaflet (L).
 */
// Is this position inside the zone? (same check as isInsideGeofence() in server.js)
window.zoneContains = function (gf, lat, lng) {
  if (gf.shape === 'circle') {
    return L.latLng(lat, lng).distanceTo([gf.centerLat, gf.centerLng]) <= gf.radius;
  }
  // Ray casting point-in-polygon
  const pts = gf.coordinates || [];
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i].lng, yi = pts[i].lat, xj = pts[j].lng, yj = pts[j].lat;
    if (((yi > lat) !== (yj > lat)) && (lng < (xj - xi) * (lat - yi) / (yj - yi) + xi)) inside = !inside;
  }
  return inside;
};

// Zone color on the maps: green = pet inside, red = pet outside, main brand color = no position yet
window.zoneColor = function (gf, petPos) {
  if (!petPos) return APP_CONFIG.colorPrimary;
  return zoneContains(gf, petPos[0], petPos[1]) ? '#28a745' : '#dc3545';
};
