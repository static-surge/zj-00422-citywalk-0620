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
  adjustStayMinutes,
  recommendExit,
  generateArrivalTips,
  isPlaceOpenNow,
  getCurrentTime,
  isTimeInRange,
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
    luggage_level = "none",
    has_elderly = false,
    has_children = false,
    free_time_minutes = 0,
    exit_choice = null,
  } = req.query;

  const station = getPlaceById(stationId);
  if (!station || station.type !== "station") {
    return res.status(404).json({ error: "Station not found" });
  }

  const walkOpts = {
    luggageLevel: luggage_level,
    hasElderly: has_elderly === "true",
    hasChildren: has_children === "true",
  };

  const exits = db
    .prepare("SELECT * FROM station_exits WHERE station_id = ?")
    .all(stationId);

  const exitRecommendations = recommendExit(exits, {
    luggageLevel: luggage_level,
    hasElderly: has_elderly === "true",
    hasChildren: has_children === "true",
  });

  const exitNow = getCurrentTime();

  const exitsWithPlaces = exitRecommendations.map((exit) => {
    const nearbyPlaceIds = JSON.parse(exit.nearby_places || "[]");
    const places = nearbyPlaceIds
      .map((id) => getPlaceById(id))
      .filter(Boolean)
      .filter((p) => p.is_open !== 0)
      .filter((p) => isTimeInRange(exitNow, p.open_time, p.close_time))
      .filter((p) => !(weather === "rainy" && p.type === "scenic"));
    return {
      id: exit.id,
      exit_name: exit.exit_name,
      direction: exit.direction,
      landmarks: JSON.parse(exit.landmarks || "[]"),
      has_elevator: exit.has_elevator,
      luggage_friendly: exit.luggage_friendly,
      suitable_for: JSON.parse(exit.suitable_for || "[]"),
      recommendation_score: exit.recommendation_score,
      recommended: exit.recommended,
      nearby_places: places.map((p) => ({
        id: p.id,
        name: p.name,
        type: p.type,
        walk_time: walkTimeMinutes(
          station.lat,
          station.lng,
          p.lat,
          p.lng,
          walkOpts,
        ),
        rating: p.rating,
      })),
    };
  });

  let selectedExit = exitsWithPlaces.find((e) => e.recommended);
  if (exit_choice) {
    const matched = exitsWithPlaces.find((e) => e.exit_name === exit_choice);
    if (matched) selectedExit = matched;
  }

  const now = getCurrentTime();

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
    .filter((p) => isTimeInRange(now, p.open_time, p.close_time))
    .map((p) => ({
      ...p,
      walk_time_minutes: walkTimeMinutes(
        station.lat,
        station.lng,
        p.lat,
        p.lng,
        walkOpts,
      ),
      is_crowded_now: isCrowdedNow(p),
      adjusted_stay_minutes: adjustStayMinutes(p.avg_stay_minutes, walkOpts),
    }))
    .filter((p) => {
      const maxWalk =
        luggage_level === "heavy" ? 8 : has_elderly === "true" ? 10 : 10;
      return p.walk_time_minutes <= maxWalk;
    })
    .sort((a, b) => a.walk_time_minutes - b.walk_time_minutes)
    .slice(0, 5);

  if (has_children === "true") {
    quickEats.sort((a, b) => {
      const aKid =
        (a.suitable_for || []).includes("family") ||
        (a.suitable_for || []).includes("kids")
          ? 0
          : 1;
      const bKid =
        (b.suitable_for || []).includes("family") ||
        (b.suitable_for || []).includes("kids")
          ? 0
          : 1;
      return aKid - bKid;
    });
  }

  if (has_elderly === "true") {
    quickEats.sort((a, b) => {
      const aEld =
        (a.suitable_for || []).includes("elderly") ||
        (a.suitable_for || []).includes("health")
          ? 0
          : 1;
      const bEld =
        (b.suitable_for || []).includes("elderly") ||
        (b.suitable_for || []).includes("health")
          ? 0
          : 1;
      return aEld - bEld;
    });
  }

  const routeTime = free_time_minutes
    ? Math.min(parseInt(free_time_minutes), parseInt(total_time_minutes))
    : parseInt(total_time_minutes);

  const waitingOptions = planRouteGreedy({
    startLat: station.lat,
    startLng: station.lng,
    startPlaceId: station.id,
    totalTimeMinutes: routeTime,
    returnToStart: true,
    placeTypes: ["scenic", "mall", "food"],
    companionType: companion_type,
    avoidCrowded: true,
    kidFriendly: kid_friendly === "true",
    budgetPreference: budget_preference,
    weather,
    luggageLevel: luggage_level,
    hasElderly: has_elderly === "true",
    hasChildren: has_children === "true",
  });

  const nearbyDiscounts = db
    .prepare(
      `
    SELECT d.*, p.name as place_name, p.type as place_type
    FROM discounts d
    JOIN places p ON d.place_id = p.id
    WHERE p.is_open = 1
  `,
    )
    .all();

  const relevantDiscounts = nearbyDiscounts
    .filter((d) => {
      const place = getPlaceById(d.place_id);
      if (!place) return false;
      if (!isTimeInRange(now, place.open_time, place.close_time)) return false;
      if (weather === "rainy" && place.type === "scenic") return false;
      const walkMin = walkTimeMinutes(
        station.lat,
        station.lng,
        place.lat,
        place.lng,
        walkOpts,
      );
      const maxWalk = luggage_level === "heavy" ? 8 : 15;
      if (walkMin > maxWalk) return false;
      if (has_children === "true" && d.discount_type === "combo") return true;
      if (
        budget_preference === "low" &&
        (d.discount_type === "amount" || d.discount_type === "percent")
      )
        return true;
      return true;
    })
    .slice(0, 5);

  const tips = generateArrivalTips({
    luggageLevel: luggage_level,
    hasElderly: has_elderly === "true",
    hasChildren: has_children === "true",
    freeTimeMinutes: parseInt(free_time_minutes) || 0,
    exitChoice: selectedExit ? selectedExit.exit_name : null,
    weather,
  });

  res.json({
    station: {
      id: station.id,
      name: station.name,
      address: station.address,
    },
    conditions: {
      luggage_level,
      has_elderly: has_elderly === "true",
      has_children: has_children === "true",
      free_time_minutes: parseInt(free_time_minutes) || 0,
      exit_choice: selectedExit ? selectedExit.exit_name : null,
      weather,
      companion_type,
    },
    recommended_exit: selectedExit
      ? {
          exit_name: selectedExit.exit_name,
          direction: selectedExit.direction,
          has_elevator: selectedExit.has_elevator,
          luggage_friendly: selectedExit.luggage_friendly,
          reason:
            selectedExit.recommendation_score >= 5
              ? "最适合您当前出行条件"
              : "距离较近的出口",
        }
      : null,
    exits: exitsWithPlaces,
    quick_eats: quickEats,
    quick_walk_route: waitingOptions,
    discount_tips: relevantDiscounts.map((d) => ({
      id: d.id,
      title: d.title,
      description: d.description,
      discount_type: d.discount_type,
      value: d.value,
      condition: d.condition,
      place_name: d.place_name,
      place_type: d.place_type,
    })),
    tips,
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
    luggage_level = "none",
    has_elderly = false,
    has_children = false,
    free_time_minutes = 0,
    weather = "sunny",
  } = req.body;

  const hotel = getPlaceById(hotel_id);
  if (!hotel || hotel.type !== "hotel") {
    return res.status(404).json({ error: "Hotel not found" });
  }

  const walkOpts = {
    luggageLevel: luggage_level,
    hasElderly: has_elderly,
    hasChildren: has_children,
  };

  let maxWalk = parseInt(max_walk_time);
  if (luggage_level === "heavy") maxWalk = Math.min(maxWalk, 10);
  if (has_elderly) maxWalk = Math.min(maxWalk, 12);

  const hotelNow = getCurrentTime();

  const allPlaces = db
    .prepare(
      `
    SELECT * FROM places WHERE is_open = 1 AND type != 'station' AND type != 'hotel'
  `,
    )
    .all()
    .map(parsePlace);

  let nearby = allPlaces
    .filter((p) => isTimeInRange(hotelNow, p.open_time, p.close_time))
    .map((p) => ({
      ...p,
      walk_time_minutes: walkTimeMinutes(
        hotel.lat,
        hotel.lng,
        p.lat,
        p.lng,
        walkOpts,
      ),
      distance_km:
        Math.round(
          haversineDistance(hotel.lat, hotel.lng, p.lat, p.lng) * 100,
        ) / 100,
      is_crowded_now: isCrowdedNow(p),
      adjusted_stay_minutes: adjustStayMinutes(p.avg_stay_minutes, walkOpts),
    }))
    .filter((p) => p.walk_time_minutes <= maxWalk);

  if (categories && categories.length > 0) {
    nearby = nearby.filter((p) => categories.includes(p.type));
  }

  let scenicSpots = nearby
    .filter((p) => p.type === "scenic")
    .sort((a, b) => b.rating - a.rating);

  if (has_elderly) {
    scenicSpots.sort((a, b) => {
      const aEld = (a.suitable_for || []).includes("elderly") ? 0 : 1;
      const bEld = (b.suitable_for || []).includes("elderly") ? 0 : 1;
      return aEld - bEld;
    });
  }

  let foodSpots = nearby
    .filter((p) => p.type === "food")
    .sort((a, b) => b.rating - a.rating);

  if (has_children) {
    foodSpots.sort((a, b) => {
      const aKid =
        (a.suitable_for || []).includes("family") ||
        (a.suitable_for || []).includes("kids")
          ? 0
          : 1;
      const bKid =
        (b.suitable_for || []).includes("family") ||
        (b.suitable_for || []).includes("kids")
          ? 0
          : 1;
      return aKid - bKid;
    });
  }

  const malls = nearby
    .filter((p) => p.type === "mall")
    .sort((a, b) => b.rating - a.rating);

  const routeTime =
    free_time_minutes > 0 ? Math.min(free_time_minutes, 60) : 60;

  const suggestedRoute = planRouteGreedy({
    startLat: hotel.lat,
    startLng: hotel.lng,
    startPlaceId: hotel.id,
    totalTimeMinutes: routeTime,
    returnToStart: true,
    placeTypes: categories || ["scenic", "food", "mall"],
    companionType: companion_type,
    avoidCrowded: true,
    kidFriendly: kid_friendly,
    budgetPreference: budget_preference,
    weather,
    luggageLevel: luggage_level,
    hasElderly: has_elderly,
    hasChildren: has_children,
  });

  const hotelDiscounts = db
    .prepare(
      `
    SELECT d.*, p.name as place_name, p.type as place_type
    FROM discounts d
    JOIN places p ON d.place_id = p.id
    WHERE p.is_open = 1
  `,
    )
    .all();

  const nearbyDiscounts = hotelDiscounts
    .filter((d) => {
      const place = getPlaceById(d.place_id);
      if (!place) return false;
      if (!isTimeInRange(hotelNow, place.open_time, place.close_time))
        return false;
      if (weather === "rainy" && place.type === "scenic") return false;
      const walkMin = walkTimeMinutes(
        hotel.lat,
        hotel.lng,
        place.lat,
        place.lng,
        walkOpts,
      );
      return walkMin <= maxWalk;
    })
    .slice(0, 5);

  res.json({
    hotel: {
      id: hotel.id,
      name: hotel.name,
      address: hotel.address,
    },
    conditions: {
      luggage_level,
      has_elderly,
      has_children,
      free_time_minutes,
      companion_type,
      budget_preference,
      weather,
    },
    walk_radius_minutes: maxWalk,
    nearby_scenic: scenicSpots.slice(0, 5),
    nearby_food: foodSpots.slice(0, 5),
    nearby_malls: malls.slice(0, 3),
    nearby_discounts: nearbyDiscounts.map((d) => ({
      id: d.id,
      title: d.title,
      description: d.description,
      discount_type: d.discount_type,
      value: d.value,
      condition: d.condition,
      place_name: d.place_name,
      place_type: d.place_type,
    })),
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

  let visitedItems = items;
  let skippedItems = [];

  if (route.status === "abandoned") {
    let visitedCount = 0;
    const reason = route.abandon_reason || "";
    if (
      reason.includes("找不到出口") ||
      reason.includes("等不到入住") ||
      reason.includes("行李太多")
    ) {
      visitedCount = 0;
    } else if (
      reason.includes("下雨") ||
      reason.includes("太累") ||
      reason.includes("行李太重") ||
      reason.includes("走累") ||
      reason.includes("闹脾气") ||
      reason.includes("人太多") ||
      reason.includes("时间不够") ||
      reason.includes("不好玩")
    ) {
      visitedCount = Math.min(items.length, 1);
    } else {
      visitedCount = Math.min(
        items.length,
        Math.max(1, Math.floor(items.length / 2)),
      );
    }
    visitedItems = items.slice(0, visitedCount);
    skippedItems = items.slice(visitedCount);
  }

  const discounts = [];
  visitedItems.forEach((item) => {
    const placeDiscounts = getDiscountsByPlaceId(item.place_id);
    discounts.push(...placeDiscounts);
  });

  const highlights = visitedItems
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

  const totalWalkTime = visitedItems.reduce(
    (sum, i) => sum + i.walk_from_prev_minutes,
    0,
  );
  const totalStayTime = visitedItems.reduce(
    (sum, i) => sum + i.stay_minutes,
    0,
  );

  const typeSummary = {};
  visitedItems.forEach((i) => {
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
    places_visited: visitedItems.map((i) => ({
      name: i.place_name,
      type: i.place_type,
      stay_minutes: i.stay_minutes,
      walk_from_prev_minutes: i.walk_from_prev_minutes,
      description: i.description,
      rating: i.rating,
    })),
    places_skipped: skippedItems.map((i) => ({
      name: i.place_name,
      type: i.place_type,
      stay_minutes: i.stay_minutes,
      walk_from_prev_minutes: i.walk_from_prev_minutes,
    })),
    highlights,
    used_discounts: discounts.slice(0, 3),
    type_summary: typeSummary,
    weather: route.weather,
    status: route.status,
    abandon_reason: route.abandon_reason,
  };

  const scenarioName =
    route.scenario === "hotel"
      ? "酒店周边漫步"
      : route.scenario === "arrival"
        ? "到站轻游"
        : "城市漫步";

  const statusTag =
    route.status === "completed"
      ? "圆满结束"
      : route.status === "abandoned"
        ? "提前结束"
        : "";

  const skippedText =
    skippedItems.length > 0
      ? `\n\n⚠️ 因${route.abandon_reason || "特殊原因"}，以下地点未及前往：\n${skippedItems
          .map((s) => `- ${s.place_name}`)
          .join("\n")}\n`
      : "";

  const template = `
【${scenarioName}${statusTag ? "·" + statusTag : ""}游记】

📍 共走过 ${visitedItems.length} 个地方
⏱️ 总耗时 ${totalWalkTime + totalStayTime} 分钟（步行 ${totalWalkTime} 分钟）

${
  highlights.length > 0
    ? `
✨ 亮点推荐
${highlights.map((h) => `- ${h.place_name}（${h.reason}）`).join("\n")}
`
    : ""
}${skippedText}${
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

💡 小建议：${visitedItems.length >= 3 ? "今天走了不少地方，记得好好休息一下吧～" : visitedItems.length > 0 ? "轻松漫步，感受城市的温度～" : "下次有机会再探索，留点小期待也不错～"}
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
