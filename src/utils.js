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

const LUGGAGE_SPEED_FACTOR = {
  none: 1.0,
  light: 0.85,
  heavy: 0.65,
};

const ELDERLY_SPEED_FACTOR = 0.7;
const CHILDREN_SPEED_FACTOR = 0.75;

const walkTimeMinutes = (lat1, lng1, lat2, lng2, options = {}) => {
  const distKm = haversineDistance(lat1, lng1, lat2, lng2);
  let speedKmh = WALKING_SPEED_KMH;
  const {
    luggageLevel = "none",
    hasElderly = false,
    hasChildren = false,
  } = options;
  speedKmh *= LUGGAGE_SPEED_FACTOR[luggageLevel] || 1.0;
  if (hasElderly) speedKmh *= ELDERLY_SPEED_FACTOR;
  if (hasChildren) speedKmh *= CHILDREN_SPEED_FACTOR;
  return Math.ceil((distKm / speedKmh) * 60);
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

const adjustStayMinutes = (baseStay, options = {}) => {
  let stay = baseStay;
  const {
    hasElderly = false,
    hasChildren = false,
    luggageLevel = "none",
  } = options;
  if (hasElderly) stay = Math.ceil(stay * 1.3);
  if (hasChildren) stay = Math.ceil(stay * 1.2);
  if (luggageLevel === "heavy") stay = Math.ceil(stay * 0.8);
  return stay;
};

const recommendExit = (exits, options = {}) => {
  const {
    luggageLevel = "none",
    hasElderly = false,
    hasChildren = false,
  } = options;
  const scored = exits.map((exit) => {
    let score = 0;
    const suitable = safeParseJson(exit.suitable_for || "[]");
    if (luggageLevel === "heavy" || luggageLevel === "light") {
      if (exit.luggage_friendly) score += 3;
      if (exit.has_elevator) score += 2;
      if (suitable.includes("heavy_luggage") && luggageLevel === "heavy")
        score += 3;
    }
    if (hasElderly) {
      if (exit.has_elevator) score += 3;
      if (suitable.includes("elderly")) score += 2;
    }
    if (hasChildren) {
      if (suitable.includes("family") || suitable.includes("stroller"))
        score += 3;
      if (exit.has_elevator) score += 1;
    }
    if (luggageLevel === "none" && !hasElderly && !hasChildren) {
      score += 1;
    }
    return { exit, score };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored.map((s) => ({
    ...s.exit,
    recommendation_score: s.score,
    recommended: s === scored[0],
  }));
};

const getActiveDiscountsByPlaceId = (placeId, currentTime = null) => {
  const now = currentTime || getCurrentTime();
  const today = new Date().toISOString().split("T")[0];
  return db
    .prepare(
      `
    SELECT d.*, p.name as place_name
    FROM discounts d
    JOIN places p ON d.place_id = p.id
    WHERE d.place_id = ?
      AND (d.valid_from IS NULL OR d.valid_from <= ?)
      AND (d.valid_to IS NULL OR d.valid_to >= ?)
  `,
    )
    .all(placeId, today, today);
};

const calculatePlaceScore = (place, options = {}) => {
  const {
    walkTimeMinutes = 0,
    hasDiscount = false,
    discountValue = 0,
    avoidCrowded = true,
  } = options;

  let score = place.rating * 20;

  if (walkTimeMinutes > 0) {
    score -= walkTimeMinutes * 1.5;
  }

  if (hasDiscount) {
    score += Math.min(discountValue * 0.5, 15);
  }

  if (avoidCrowded && isCrowdedNow(place)) {
    score -= 25;
    if (place.queue_time > 10) {
      score -= 15;
    }
  }

  return Math.max(0, score);
};

const recordDiscountUsage = (discountId) => {
  const stmt = db.prepare(`
    UPDATE discounts SET usage_count = usage_count + 1 WHERE id = ?
  `);
  return stmt.run(discountId);
};

const recordDiscountUsageByPlace = (placeId, routeId = null) => {
  const discounts = getActiveDiscountsByPlaceId(placeId);
  if (discounts.length === 0) return null;

  const bestDiscount = discounts.sort((a, b) => {
    if (a.discount_type === "percent" && b.discount_type !== "percent")
      return -1;
    if (b.discount_type === "percent" && a.discount_type !== "percent")
      return 1;
    return b.value - a.value;
  })[0];

  recordDiscountUsage(bestDiscount.id);

  if (routeId) {
    const updateItem = db.prepare(`
      UPDATE route_items SET discount_id = ?
      WHERE route_id = ? AND place_id = ?
      ORDER BY order_index ASC LIMIT 1
    `);
    updateItem.run(bestDiscount.id, routeId, placeId);
  }

  return bestDiscount;
};

const generateArrivalTips = (options = {}) => {
  const {
    luggageLevel = "none",
    hasElderly = false,
    hasChildren = false,
    freeTimeMinutes = 0,
    exitChoice = null,
    weather = "sunny",
  } = options;
  const tips = [];
  if (luggageLevel === "heavy") {
    tips.push("行李较多，建议走有电梯的A/B出口，出站后可寄存行李再轻装逛");
    if (freeTimeMinutes > 60) {
      tips.push("入住前空档较长，可以先到东站万象汇寄存行李再逛");
    }
  } else if (luggageLevel === "light") {
    tips.push("轻装出行，建议走离酒店最近的出口，出站即走不绕路");
  } else {
    tips.push("无行李出行最轻松，可根据兴趣选择出口和路线");
  }
  if (hasElderly) {
    tips.push("有老人同行，建议走有电梯的A出口，路线避开楼梯和长距离步行");
    if (freeTimeMinutes > 90) {
      tips.push("空档时间充裕，可在东站小公园或运河公园让老人休息散步");
    }
  }
  if (hasChildren) {
    tips.push("有儿童同行，建议走A出口到万象汇，有儿童设施和快餐选择");
    tips.push("万象汇有母婴室，带小朋友更方便");
  }
  if (freeTimeMinutes > 0 && freeTimeMinutes <= 30) {
    tips.push("空档时间不长，建议在站内或附近快速用餐，不要走远");
  } else if (freeTimeMinutes > 30 && freeTimeMinutes <= 60) {
    tips.push("有半小时到一小时的空档，可以到站旁公园或便利店稍作停留");
  } else if (freeTimeMinutes > 60 && freeTimeMinutes <= 120) {
    tips.push("空档较充裕，可以到万象汇逛逛或吃一顿再回酒店");
  } else if (freeTimeMinutes > 120) {
    tips.push("入住前时间很充裕，可以沿运河公园散步或深度逛万象汇");
  }
  if (weather === "rainy") {
    tips.push("雨天推荐走有遮挡的B出口到万象汇，室内活动为主");
  } else if (weather === "sunny" && freeTimeMinutes > 30) {
    tips.push("天气不错，可以考虑走C出口去运河公园晒晒太阳");
  }
  if (exitChoice) {
    const exitTipMap = {
      A出口: "A出口临近全季酒店和西广场，有电梯适合带行李和老人",
      B出口: "B出口直达万象汇和东宁路，吃喝购物最方便",
      C出口: "C出口去皋塘运河公园最近，但无电梯不适合重行李",
      D出口: "D出口靠近长途汽车站，适合换乘出行",
    };
    if (exitTipMap[exitChoice]) {
      tips.push(exitTipMap[exitChoice]);
    }
  }
  return tips;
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
  getActiveDiscountsByPlaceId,
  calculatePlaceScore,
  recordDiscountUsage,
  recordDiscountUsageByPlace,
  adjustStayMinutes,
  recommendExit,
  generateArrivalTips,
  LUGGAGE_SPEED_FACTOR,
  ELDERLY_SPEED_FACTOR,
  CHILDREN_SPEED_FACTOR,
};
