const db = require("./db");
const {
  parsePlace,
  getPlaceById,
  walkTimeMinutes,
  haversineDistance,
  isCrowdedNow,
  isSuitableFor,
  isKidFriendly,
  getCurrentTime,
  isTimeInRange,
} = require("./utils");

const DEFAULT_WALK_BUFFER = 5;
const MAX_QUEUE_TIME = 15;

const filterPlaces = (places, options = {}) => {
  const {
    companionType = "solo",
    avoidCrowded = true,
    avoidLongQueue = true,
    kidFriendly = false,
    maxQueueTime = MAX_QUEUE_TIME,
    placeTypes = null,
    currentTime = null,
  } = options;

  const now = currentTime || getCurrentTime();

  return places.filter((place) => {
    if (place.is_open === 0) return false;

    if (!isTimeInRange(now, place.open_time, place.close_time)) return false;

    if (
      placeTypes &&
      placeTypes.length > 0 &&
      !placeTypes.includes(place.type)
    ) {
      return false;
    }

    if (
      avoidCrowded &&
      isCrowdedNow(place) &&
      place.queue_time > maxQueueTime / 2
    ) {
      return false;
    }

    if (avoidLongQueue && place.queue_time > maxQueueTime) {
      return false;
    }

    if (kidFriendly && !isKidFriendly(place)) {
      return false;
    }

    if (!isSuitableFor(place, companionType)) {
      return false;
    }

    return true;
  });
};

const planRouteGreedy = (options) => {
  const {
    startLat,
    startLng,
    startPlaceId = null,
    totalTimeMinutes,
    returnToStart = false,
    placeTypes = null,
    companionType = "solo",
    avoidCrowded = true,
    avoidLongQueue = true,
    kidFriendly = false,
    budgetPreference = "medium",
    weather = "sunny",
    maxQueueTime = MAX_QUEUE_TIME,
    currentTime = null,
  } = options;

  const now = currentTime || getCurrentTime();

  let currentLat = startLat;
  let currentLng = startLng;

  if (startPlaceId) {
    const startPlace = getPlaceById(startPlaceId);
    if (startPlace) {
      currentLat = startPlace.lat;
      currentLng = startPlace.lng;
    }
  }

  const allPlaces = db
    .prepare("SELECT * FROM places WHERE is_open = 1")
    .all()
    .map(parsePlace);

  let candidates = allPlaces.filter((p) => {
    if (startPlaceId && p.id === startPlaceId) return false;
    if (p.type === "station" || p.type === "hotel") return false;
    return true;
  });

  candidates = filterPlaces(candidates, {
    companionType,
    avoidCrowded,
    avoidLongQueue,
    kidFriendly,
    maxQueueTime,
    currentTime: now,
  });

  if (placeTypes && placeTypes.length > 0) {
    candidates = candidates.filter((p) => placeTypes.includes(p.type));
  }

  candidates = candidates.map((p) => ({
    ...p,
    distance_km: haversineDistance(currentLat, currentLng, p.lat, p.lng),
    walk_time: walkTimeMinutes(currentLat, currentLng, p.lat, p.lng),
  }));

  const route = [];
  let remainingTime = totalTimeMinutes;
  let curLat = currentLat;
  let curLng = currentLng;
  let totalDistance = 0;
  let totalWalkTime = 0;
  const visited = new Set();

  if (startPlaceId) {
    visited.add(startPlaceId);
  }

  while (remainingTime > 0) {
    const available = candidates
      .filter((p) => !visited.has(p.id))
      .map((p) => {
        const walkTime = walkTimeMinutes(curLat, curLng, p.lat, p.lng);
        const totalNeeded = walkTime + p.avg_stay_minutes + DEFAULT_WALK_BUFFER;
        return {
          ...p,
          walk_time_from_current: walkTime,
          total_needed: totalNeeded,
        };
      })
      .filter((p) => p.total_needed <= remainingTime)
      .sort((a, b) => a.walk_time_from_current - b.walk_time_from_current);

    if (available.length === 0) break;

    let nextPlace;
    if (weather === "rainy") {
      nextPlace =
        available.find((p) => p.type === "mall" || p.type === "food") ||
        available[0];
    } else if (budgetPreference === "low") {
      nextPlace = available.find((p) => p.type === "scenic") || available[0];
    } else {
      nextPlace = available[0];
    }

    const walkToNext = nextPlace.walk_time_from_current;

    route.push({
      place: nextPlace,
      place_id: nextPlace.id,
      place_name: nextPlace.name,
      place_type: nextPlace.type,
      walk_from_prev_minutes: walkToNext,
      stay_minutes: nextPlace.avg_stay_minutes,
      distance_from_prev_km: haversineDistance(
        curLat,
        curLng,
        nextPlace.lat,
        nextPlace.lng,
      ),
    });

    visited.add(nextPlace.id);
    remainingTime -= walkToNext + nextPlace.avg_stay_minutes;
    totalDistance += haversineDistance(
      curLat,
      curLng,
      nextPlace.lat,
      nextPlace.lng,
    );
    totalWalkTime += walkToNext;
    curLat = nextPlace.lat;
    curLng = nextPlace.lng;

    if (route.length >= 8) break;
  }

  if (returnToStart && route.length > 0) {
    const returnWalkTime = walkTimeMinutes(
      curLat,
      curLng,
      currentLat,
      currentLng,
    );
    const returnNeeded = returnWalkTime + DEFAULT_WALK_BUFFER;

    if (returnNeeded <= remainingTime) {
      totalDistance += haversineDistance(
        curLat,
        curLng,
        currentLat,
        currentLng,
      );
      totalWalkTime += returnWalkTime;
      remainingTime -= returnWalkTime;
    } else {
      while (route.length > 0 && remainingTime < returnNeeded) {
        const last = route.pop();
        remainingTime += last.walk_from_prev_minutes + last.stay_minutes;
        totalDistance -= last.distance_from_prev_km;
        totalWalkTime -= last.walk_from_prev_minutes;
        if (route.length > 0) {
          curLat = route[route.length - 1].place.lat;
          curLng = route[route.length - 1].place.lng;
        } else {
          curLat = currentLat;
          curLng = currentLng;
        }
      }
      const finalReturnWalk = walkTimeMinutes(
        curLat,
        curLng,
        currentLat,
        currentLng,
      );
      totalDistance += haversineDistance(
        curLat,
        curLng,
        currentLat,
        currentLng,
      );
      totalWalkTime += finalReturnWalk;
    }
  }

  const totalStayTime = route.reduce((sum, r) => sum + r.stay_minutes, 0);

  return {
    places: route.map((r) => ({
      id: r.place.id,
      name: r.place.name,
      type: r.place.type,
      address: r.place.address,
      lat: r.place.lat,
      lng: r.place.lng,
      walk_from_prev_minutes: r.walk_from_prev_minutes,
      stay_minutes: r.stay_minutes,
      rating: r.place.rating,
      description: r.place.description,
      queue_time: r.place.queue_time,
      crowd_hours: r.place.crowd_hours,
    })),
    summary: {
      total_places: route.length,
      total_duration_minutes: totalWalkTime + totalStayTime,
      total_walk_time_minutes: totalWalkTime,
      total_stay_time_minutes: totalStayTime,
      total_distance_km: Math.round(totalDistance * 100) / 100,
      remaining_time_minutes: remainingTime,
      return_to_start: returnToStart,
    },
    filters: {
      companion_type: companionType,
      kid_friendly: kidFriendly,
      avoid_crowded: avoidCrowded,
      budget_preference: budgetPreference,
      weather,
    },
  };
};

const saveRouteRecord = (routePlan, options = {}) => {
  const {
    userId = null,
    startPlaceId,
    scenario = "walk",
    weather = "sunny",
    status = "planning",
  } = options;

  const insertRoute = db.prepare(`
    INSERT INTO route_records (user_id, start_place_id, total_duration, total_distance, status, weather, scenario)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  const result = insertRoute.run(
    userId,
    startPlaceId,
    routePlan.summary.total_duration_minutes,
    routePlan.summary.total_distance_km,
    status,
    weather,
    scenario,
  );

  const routeId = result.lastInsertRowid;

  const insertItem = db.prepare(`
    INSERT INTO route_items (route_id, place_id, order_index, walk_from_prev_minutes, stay_minutes)
    VALUES (?, ?, ?, ?, ?)
  `);

  routePlan.places.forEach((place, idx) => {
    insertItem.run(
      routeId,
      place.id,
      idx,
      place.walk_from_prev_minutes,
      place.stay_minutes,
    );
  });

  return { route_id: routeId, ...routePlan };
};

const updateRouteStatus = (routeId, status, abandonReason = null) => {
  const stmt = db.prepare(`
    UPDATE route_records SET status = ?, abandon_reason = ? WHERE id = ?
  `);
  stmt.run(status, abandonReason, routeId);
  return { id: routeId, status, abandon_reason: abandonReason };
};

const getRouteById = (routeId) => {
  const route = db
    .prepare("SELECT * FROM route_records WHERE id = ?")
    .get(routeId);
  if (!route) return null;

  const items = db
    .prepare(
      `
    SELECT ri.*, p.name as place_name, p.type as place_type, p.address, p.lat, p.lng,
           p.rating, p.description, p.queue_time
    FROM route_items ri
    JOIN places p ON ri.place_id = p.id
    WHERE ri.route_id = ?
    ORDER BY ri.order_index
  `,
    )
    .all(routeId);

  return {
    ...route,
    items: items,
  };
};

module.exports = {
  planRouteGreedy,
  saveRouteRecord,
  updateRouteStatus,
  getRouteById,
  filterPlaces,
};
