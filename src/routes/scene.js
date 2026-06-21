const express = require("express");
const router = express.Router();
const db = require("../db");
const {
  parsePlace,
  getPlaceById,
  walkTimeMinutes,
  haversineDistance,
  isCrowdedNow,
  getDiscountsByPlaceId,
} = require("../utils");
const { planRouteGreedy, saveRouteRecord } = require("../routePlanner");

router.get("/arrival/:station/:stationId", (req, res) => {
  const { stationId } = req.params;
  const {
    total_time_minutes = 15,
    companion_type = "solo",
    kid_friendly = false,
    budget_preference = "medium",
    weather = "sunny",
  } = req.query;

  const station = getPlaceById(stationId);
  if (!station || station.type !== "station") {
    return res.status(404).json({ error: "Station not found" });
  }

  const exits = db
    .prepare("SELECT * FROM station_exits WHERE station_id = ?")
    .all(stationId);

  const exitsWithPlaces = exits.map((exit) => {
    const nearbyPlaceIds = JSON.parse(exit.nearby_places || "[]");
    const places = nearbyPlaceIds.map((id) => getPlaceById(id)).filter(Boolean);
    return {
      id: exit.id,
      exit_name: exit.exit_name,
      direction: exit.direction,
      landmarks: JSON.parse(exit.landmarks || "[]"),
      nearby_places: places.map((p) => ({
        id: p.id,
        name: p.name,
        type: p.type,
        walk_time: walkTimeMinutes(station.lat, station.lng, p.lat, p.lng),
        rating: p.rating,
      })),
    };
  });

  let quickEats = db
    .prepare(
      `
    SELECT * FROM places
    WHERE type = 'food' AND is_open = 1
    ORDER BY queue_time <= 10
  `,
    )
    .all()
    .map(parsePlace);

  quickEats = quickEats
    .map((p) => ({
      ...p,
      walk_time_minutes: walkTimeMinutes(
        station.lat,
        station.lng,
        p.lat,
        p.lng,
      ),
      is_crowded_now: isCrowdedNow(p),
    }))
    .filter((p) => p.walk_time_minutes <= 10)
    .sort((a, b) => a.walk_time_minutes - b.walk_time_minutes)
    .slice(0, 5);

  const waitingOptions = planRouteGreedy({
    startLat: station.lat,
    startLng: station.lng,
    startPlaceId: station.id,
    totalTimeMinutes: parseInt(total_time_minutes),
    returnToStart: true,
    placeTypes: ["scenic", "mall", "food"],
    companionType: companion_type,
    avoidCrowded: true,
    kidFriendly: kid_friendly === "true",
    budgetPreference: budget_preference,
    weather,
  });

  res.json({
    station: {
      id: station.id,
      name: station.name,
      address: station.address,
    },
    exits: exitsWithPlaces,
    quick_eats: quickEats,
    quick_walk_route: waitingOptions,
    tips: [
      "出站前可先查看出口指引，避免走冤枉路",
      "赶时间建议先存行李再轻装逛",
      "高峰期建议错峰用餐，避开饭点排队久",
      "雨天推荐室内场所不怕雨棚下散步也惬意",
    ],
  });
});

router.post("/hotel/nearby", (req, res) => {
  const {
    hotel_id,
    max_walk_time = 15,
    companion_type = "solo",
    kid_friendly = false,
    budget_preference = "medium",
    categories,
  } = req.body;

  const hotel = getPlaceById(hotel_id);
  if (!hotel || hotel.type !== "hotel") {
    return res.status(404).json({ error: "Hotel not found" });
  }

  const maxWalk = parseInt(max_walk_time);

  const allPlaces = db
    .prepare(
      `
    SELECT * FROM places WHERE is_open = 1 AND type != 'station' AND type != 'hotel'
  `,
    )
    .all()
    .map(parsePlace);

  let nearby = allPlaces
    .map((p) => ({
      ...p,
      walk_time_minutes: walkTimeMinutes(hotel.lat, hotel.lng, p.lat, p.lng),
      distance_km:
        Math.round(
          haversineDistance(hotel.lat, hotel.lng, p.lat, p.lng) * 100,
        ) / 100,
      is_crowded_now: isCrowdedNow(p),
    }))
    .filter((p) => p.walk_time_minutes <= maxWalk);

  if (categories && categories.length > 0) {
    nearby = nearby.filter((p) => categories.includes(p.type));
  }

  const scenicSpots = nearby
    .filter((p) => p.type === "scenic")
    .sort((a, b) => b.rating - a.rating);

  const foodSpots = nearby
    .filter((p) => p.type === "food")
    .sort((a, b) => b.rating - a.rating);

  const malls = nearby
    .filter((p) => p.type === "mall")
    .sort((a, b) => b.rating - a.rating);

  const suggestedRoute = planRouteGreedy({
    startLat: hotel.lat,
    startLng: hotel.lng,
    startPlaceId: hotel.id,
    totalTimeMinutes: 60,
    returnToStart: true,
    placeTypes: categories || ["scenic", "food", "mall"],
    companionType: companion_type,
    avoidCrowded: true,
    kidFriendly: kid_friendly,
    budgetPreference: budget_preference,
    weather: "sunny",
  });

  res.json({
    hotel: {
      id: hotel.id,
      name: hotel.name,
      address: hotel.address,
    },
    walk_radius_minutes: maxWalk,
    nearby_scenic: scenicSpots.slice(0, 5),
    nearby_food: foodSpots.slice(0, 5),
    nearby_malls: malls.slice(0, 3),
    suggested_route: suggestedRoute,
  });
});

router.get("/departure/travel-note/:routeId", (req, res) => {
  const { routeId } = req.params;

  const route = db
    .prepare("SELECT * FROM route_records WHERE id = ?")
    .get(routeId);
  if (!route) {
    return res.status(404).json({ error: "Route not found" });
  }

  const items = db
    .prepare(
      `
    SELECT ri.*, p.name as place_name, p.type as place_type,
           p.description, p.rating
    FROM route_items ri
    JOIN places p ON ri.place_id = p.id
    WHERE ri.route_id = ?
    ORDER BY ri.order_index
  `,
    )
    .all(routeId);

  const placeIds = items.map((i) => i.place_id);
  const discounts = [];
  items.forEach((item) => {
    const placeDiscounts = getDiscountsByPlaceId(item.place_id);
    discounts.push(...placeDiscounts);
  });

  const highlights = items
    .filter((i) => i.rating >= 4.2 || i.place_type === "scenic")
    .map((i) => ({
      place_name: i.place_name,
      place_type: i.place_type,
      stay_minutes: i.stay_minutes,
      reason:
        i.rating >= 4.5
          ? "高分推荐"
          : i.place_type === "scenic"
            ? "特色景点"
            : "值得停留",
    }));

  const totalWalkTime = items.reduce(
    (sum, i) => sum + i.walk_from_prev_minutes,
    0,
  );
  const totalStayTime = items.reduce((sum, i) => sum + i.stay_minutes, 0);

  const typeSummary = {};
  items.forEach((i) => {
    if (!typeSummary[i.place_type]) {
      typeSummary[i.place_type] = { count: 0, total_stay: 0 };
    }
    typeSummary[i.place_type].count++;
    typeSummary[i.place_type].total_stay += i.stay_minutes;
  });

  const travelNote = {
    route_id: route.id,
    scenario: route.scenario,
    total_duration_minutes: totalWalkTime + totalStayTime,
    total_walk_minutes: totalWalkTime,
    total_stay_minutes: totalStayTime,
    places_visited: items.map((i) => ({
      name: i.place_name,
      type: i.place_type,
      stay_minutes: i.stay_minutes,
      walk_from_prev_minutes: i.walk_from_prev_minutes,
      description: i.description,
      rating: i.rating,
    })),
    highlights,
    used_discounts: discounts.slice(0, 3),
    type_summary: typeSummary,
    weather: route.weather,
    status: route.status,
  };

  const template = `
【${route.scenario === "hotel" ? "酒店周边漫步" : route.scenario === "arrival" ? "到站轻游" : "城市漫步"}游记

📍 共走过 ${items.length} 个地方
⏱️ 总耗时 ${totalWalkTime + totalStayTime} 分钟（步行 ${totalWalkTime} 分钟）

${
  highlights.length > 0
    ? `
✨ 亮点推荐
${highlights.map((h) => `- ${h.place_name}（${h.reason}）`).join("\n")}
`
    : ""
}
${
  discounts.length > 0
    ? `
🎫 用到的优惠
${discounts
  .slice(0, 3)
  .map((d) => `- ${d.title}`)
  .join("\n")}
`
    : ""
}

💡 小建议：${items.length >= 3 ? "今天走了不少地方，记得好好休息一下吧～" : "轻松漫步，感受城市的温度～"}
`.trim();

  const existingNote = db
    .prepare("SELECT * FROM travel_notes WHERE route_id = ?")
    .get(routeId);

  if (!existingNote) {
    db.prepare(
      `
      INSERT INTO travel_notes (route_id, content, highlights, photos)
      VALUES (?, ?, ?, ?)
    `,
    ).run(routeId, template, JSON.stringify(highlights), JSON.stringify([]));
  }

  res.json({
    ...travelNote,
    template_text: template,
  });
});

module.exports = router;
