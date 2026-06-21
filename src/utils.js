const db = require("./db");

const EARTH_RADIUS_KM = 6371;

const toRad = (deg) => deg * (Math.PI / 180);

const haversineDistance = (lat1, lng1, lat2, lng2) => {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
};

const WALKING_SPEED_KMH = 4.5;

const walkTimeMinutes = (lat1, lng1, lat2, lng2) => {
  const distKm = haversineDistance(lat1, lng1, lat2, lng2);
  return Math.ceil((distKm / WALKING_SPEED_KMH) * 60);
};

const isTimeInRange = (currentTime, startTime, endTime) => {
  const toMinutes = (t) => {
    const [h, m] = t.split(":").map(Number);
    return h * 60 + m;
  };
  const cur = toMinutes(currentTime);
  const start = toMinutes(startTime);
  const end = toMinutes(endTime);
  if (start <= end) {
    return cur >= start && cur <= end;
  }
  return cur >= start || cur <= end;
};

const getCurrentTime = () => {
  const now = new Date();
  return now.toTimeString().slice(0, 5);
};

const safeParseJson = (val) => {
  if (Array.isArray(val)) return val;
  if (typeof val === "string") {
    try {
      return JSON.parse(val);
    } catch (e) {
      return [];
    }
  }
  return [];
};

const isPlaceOpenNow = (place) => {
  if (!place.is_open) return false;
  const now = getCurrentTime();
  return isTimeInRange(now, place.open_time, place.close_time);
};

const isCrowdedNow = (place) => {
  const now = getCurrentTime();
  const crowdHours = safeParseJson(place.crowd_hours || "[]");
  return crowdHours.some((range) => {
    const [start, end] = range.split("-");
    return isTimeInRange(now, start, end);
  });
};

const isSuitableFor = (place, companionType) => {
  const suitable = safeParseJson(place.suitable_for || "[]");
  if (suitable.includes("all")) return true;
  return suitable.includes(companionType);
};

const isKidFriendly = (place) => {
  const suitable = safeParseJson(place.suitable_for || "[]");
  return (
    suitable.includes("kids") ||
    suitable.includes("family") ||
    suitable.includes("all")
  );
};

const parsePlace = (row) => {
  if (!row) return null;
  return {
    ...row,
    crowd_hours: JSON.parse(row.crowd_hours || "[]"),
    suitable_for: JSON.parse(row.suitable_for || "[]"),
  };
};

const getPlaceById = (id) => {
  const row = db.prepare("SELECT * FROM places WHERE id = ?").get(id);
  return parsePlace(row);
};

const getAllPlaces = (filters = {}) => {
  let sql = "SELECT * FROM places WHERE 1=1";
  const params = [];

  if (filters.type) {
    sql += " AND type = ?";
    params.push(filters.type);
  }
  if (filters.is_open !== undefined) {
    sql += " AND is_open = ?";
    params.push(filters.is_open ? 1 : 0);
  }
  if (
    filters.max_walk_time !== undefined &&
    filters.from_lat &&
    filters.from_lng
  ) {
    const rows = db.prepare(sql).all(...params);
    return rows
      .map(parsePlace)
      .map((p) => ({
        ...p,
        distance_km: haversineDistance(
          filters.from_lat,
          filters.from_lng,
          p.lat,
          p.lng,
        ),
        walk_time: walkTimeMinutes(
          filters.from_lat,
          filters.from_lng,
          p.lat,
          p.lng,
        ),
      }))
      .filter((p) => p.walk_time <= filters.max_walk_time)
      .sort((a, b) => a.walk_time - b.walk_time);
  }

  const rows = db.prepare(sql).all(...params);
  return rows.map(parsePlace);
};

const getDiscountsByPlaceId = (placeId) => {
  return db
    .prepare(
      `
    SELECT d.*, p.name as place_name
    FROM discounts d
    JOIN places p ON d.place_id = p.id
    WHERE d.place_id = ?
  `,
    )
    .all(placeId);
};

module.exports = {
  haversineDistance,
  walkTimeMinutes,
  isTimeInRange,
  getCurrentTime,
  isPlaceOpenNow,
  isCrowdedNow,
  isSuitableFor,
  isKidFriendly,
  parsePlace,
  getPlaceById,
  getAllPlaces,
  getDiscountsByPlaceId,
};
