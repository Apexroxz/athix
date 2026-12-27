/**
 * Pure offline GPX / TCX importer (no DOM dependency — works in browsers and Node tests).
 * Returns { distanceKm, durationSec, durationInput, paceSecPerKm, elevationGainM, splits } or null.
 */

function haversineMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function formatDurationInput(totalSec) {
  const sec = Math.max(0, Math.round(totalSec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function buildSplitsFromPoints(points) {
  const splits = [];
  if (points.length < 2) return { distanceM: 0, durationSec: 0, elevationGainM: 0, splits };

  let totalM = 0;
  let elevationGainM = 0;
  let lastEle = points[0].ele;
  let nextKm = 1;
  let splitStartTime = points[0].timeMs;

  for (let i = 1; i < points.length; i += 1) {
    const prev = points[i - 1];
    const curr = points[i];
    if (Number.isFinite(curr.distM) && Number.isFinite(prev.distM) && curr.distM >= prev.distM) {
      totalM = curr.distM;
    } else if (Number.isFinite(prev.lat) && Number.isFinite(curr.lat)) {
      totalM += haversineMeters(prev.lat, prev.lon, curr.lat, curr.lon);
    }

    if (Number.isFinite(curr.ele) && Number.isFinite(lastEle)) {
      const diff = curr.ele - lastEle;
      if (diff >= 1) {
        elevationGainM += diff;
        lastEle = curr.ele;
      } else if (diff <= -1) {
        lastEle = curr.ele;
      }
    } else if (Number.isFinite(curr.ele)) {
      lastEle = curr.ele;
    }

    if (
      totalM >= nextKm * 1000 &&
      Number.isFinite(curr.timeMs) &&
      Number.isFinite(splitStartTime) &&
      curr.timeMs > splitStartTime
    ) {
      const sec = Math.round((curr.timeMs - splitStartTime) / 1000);
      splits.push({ km: nextKm, durationSec: sec, paceText: formatDurationInput(sec) });
      splitStartTime = curr.timeMs;
      nextKm += 1;
    }
  }

  const firstTs = points.find((p) => Number.isFinite(p.timeMs))?.timeMs;
  const lastTs = [...points].reverse().find((p) => Number.isFinite(p.timeMs))?.timeMs;
  const durationSec =
    Number.isFinite(firstTs) && Number.isFinite(lastTs) && lastTs > firstTs
      ? Math.round((lastTs - firstTs) / 1000)
      : 0;

  return {
    distanceM: totalM,
    durationSec,
    elevationGainM: Math.round(elevationGainM),
    splits,
  };
}

export function parseGpxOrTcx(xmlText = '') {
  const text = String(xmlText || '');
  if (!text.trim()) return null;

  const points = [];
  if (/<trkpt\b/i.test(text)) {
    // GPX format
    const trkptRe = /<trkpt\b([^>]*)>([\s\S]*?)<\/trkpt>/gi;
    let m;
    while ((m = trkptRe.exec(text)) !== null) {
      const attrs = m[1];
      const body = m[2];
      const latM = attrs.match(/\blat=["'](-?\d+(?:\.\d+)?)["']/i);
      const lonM = attrs.match(/\blon=["'](-?\d+(?:\.\d+)?)["']/i);
      if (!latM || !lonM) continue;
      const eleM = body.match(/<ele>\s*(-?\d+(?:\.\d+)?)\s*<\/ele>/i);
      const timeM = body.match(/<time>\s*([^<]+)\s*<\/time>/i);
      const timeMs = timeM ? Date.parse(timeM[1].trim()) : NaN;
      points.push({
        lat: Number(latM[1]),
        lon: Number(lonM[1]),
        ele: eleM ? Number(eleM[1]) : NaN,
        timeMs,
        distM: NaN,
      });
    }
  } else if (/<Trackpoint\b/i.test(text)) {
    // TCX format
    const tpRe = /<Trackpoint\b[^>]*>([\s\S]*?)<\/Trackpoint>/gi;
    let m;
    while ((m = tpRe.exec(text)) !== null) {
      const body = m[1];
      const latM = body.match(/<LatitudeDegrees>\s*(-?\d+(?:\.\d+)?)\s*<\/LatitudeDegrees>/i);
      const lonM = body.match(/<LongitudeDegrees>\s*(-?\d+(?:\.\d+)?)\s*<\/LongitudeDegrees>/i);
      const eleM = body.match(/<AltitudeMeters>\s*(-?\d+(?:\.\d+)?)\s*<\/AltitudeMeters>/i);
      const distM = body.match(/<DistanceMeters>\s*(\d+(?:\.\d+)?)\s*<\/DistanceMeters>/i);
      const timeM = body.match(/<Time>\s*([^<]+)\s*<\/Time>/i);
      points.push({
        lat: latM ? Number(latM[1]) : NaN,
        lon: lonM ? Number(lonM[1]) : NaN,
        ele: eleM ? Number(eleM[1]) : NaN,
        distM: distM ? Number(distM[1]) : NaN,
        timeMs: timeM ? Date.parse(timeM[1].trim()) : NaN,
      });
    }
  } else {
    return null;
  }

  if (points.length < 2) return null;
  const { distanceM, durationSec, elevationGainM, splits } = buildSplitsFromPoints(points);
  const distanceKm = Number((distanceM / 1000).toFixed(2));
  if (!(distanceKm > 0)) return null;

  const paceSecPerKm = durationSec > 0 ? Math.round(durationSec / distanceKm) : null;
  return {
    distanceKm,
    durationSec,
    durationInput: durationSec > 0 ? formatDurationInput(durationSec) : '',
    paceSecPerKm,
    elevationGainM,
    splits,
  };
}
