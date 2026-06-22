const {
  walkTimeMinutes,
  haversineDistance,
  isCrowdedNow,
  isSuitableFor,
  isKidFriendly,
  getCurrentTime,
  isTimeInRange,
  getActiveDiscountsByPlaceId,
  calculatePlaceScore,
} = require("./utils");

const MAX_QUEUE_TIME = 15;
const MAX_SINGLE_WALK_MINUTES = 15;
const MAX_SINGLE_WALK_HEAVY_LUGGAGE_MINUTES = 8;
const MAX_SINGLE_WALK_ELDERLY_MINUTES = 10;
const DEFAULT_WALK_BUFFER = 5;

const getMaxWalkMinutes = (options = {}) => {
  const { luggageLevel = "none", hasElderly = false } = options;
  let maxWalk = MAX_SINGLE_WALK_MINUTES;
  if (luggageLevel === "heavy") maxWalk = MAX_SINGLE_WALK_HEAVY_LUGGAGE_MINUTES;
  else if (hasElderly) maxWalk = MAX_SINGLE_WALK_ELDERLY_MINUTES;
  return maxWalk;
};

const isPlaceAccessible = (place, options = {}) => {
  const {
    currentTime = null,
    weather = "sunny",
    fromLat = null,
    fromLng = null,
    walkOptions = {},
    maxWalkMinutes = null,
  } = options;

  if (!place.is_open) return false;

  const now = currentTime || getCurrentTime();
  if (!isTimeInRange(now, place.open_time, place.close_time)) return false;

  if (weather === "rainy" && place.type === "scenic") return false;

  if (fromLat !== null && fromLng !== null) {
    const walkMin = walkTimeMinutes(fromLat, fromLng, place.lat, place.lng, walkOptions);
    const maxWalk = maxWalkMinutes !== null ? maxWalkMinutes : getMaxWalkMinutes(walkOptions);
    if (walkMin > maxWalk) return false;
  }

  return true;
};

const isPlaceFamilyFriendly = (place, options = {}) => {
  const { companionType = "solo", kidFriendly = false } = options;

  if (kidFriendly && !isKidFriendly(place)) return false;

  if (!isSuitableFor(place, companionType)) return false;

  return true;
};

const isPlaceCrowdAcceptable = (place, options = {}) => {
  const {
    avoidCrowded = true,
    avoidLongQueue = true,
    maxQueueTime = MAX_QUEUE_TIME,
  } = options;

  if (avoidCrowded && isCrowdedNow(place) && place.queue_time > maxQueueTime / 2) {
    return false;
  }

  if (avoidLongQueue && place.queue_time > maxQueueTime) {
    return false;
  }

  return true;
};

const getPlaceDiscountInfo = (place, options = {}) => {
  const { currentTime = null } = options;
  const now = currentTime || getCurrentTime();
  const discounts = getActiveDiscountsByPlaceId(place.id, now);
  const hasDiscount = discounts.length > 0;
  const bestDiscount = hasDiscount
    ? discounts.sort((a, b) => b.value - a.value)[0]
    : null;

  return {
    discounts,
    hasDiscount,
    bestDiscount,
    discountValue: bestDiscount ? bestDiscount.value : 0,
  };
};

const filterPlaces = (places, options = {}) => {
  const {
    companionType = "solo",
    avoidCrowded = true,
    avoidLongQueue = true,
    kidFriendly = false,
    maxQueueTime = MAX_QUEUE_TIME,
    placeTypes = null,
    currentTime = null,
    weather = "sunny",
  } = options;

  const now = currentTime || getCurrentTime();

  return places.filter((place) => {
    if (!isPlaceAccessible(place, { currentTime: now, weather })) return false;

    if (placeTypes && placeTypes.length > 0 && !placeTypes.includes(place.type)) {
      return false;
    }

    if (!isPlaceCrowdAcceptable(place, { avoidCrowded, avoidLongQueue, maxQueueTime })) {
      return false;
    }

    if (!isPlaceFamilyFriendly(place, { companionType, kidFriendly })) {
      return false;
    }

    return true;
  });
};

const enrichPlaceWithWalkInfo = (place, fromLat, fromLng, options = {}) => {
  const { walkOptions = {}, currentTime = null, avoidCrowded = true } = options;

  const walkMin = walkTimeMinutes(fromLat, fromLng, place.lat, place.lng, walkOptions);
  const distanceKm = haversineDistance(fromLat, fromLng, place.lat, place.lng);
  const discountInfo = getPlaceDiscountInfo(place, { currentTime });
  const score = calculatePlaceScore(place, {
    walkTimeMinutes: walkMin,
    hasDiscount: discountInfo.hasDiscount,
    discountValue: discountInfo.discountValue,
    avoidCrowded,
  });

  return {
    ...place,
    walk_time_minutes: walkMin,
    distance_km: Math.round(distanceKm * 100) / 100,
    is_crowded_now: isCrowdedNow(place),
    has_discount: discountInfo.hasDiscount,
    best_discount: discountInfo.bestDiscount,
    recommendation_score: score,
  };
};

const sortByRecommendationScore = (a, b) => {
  if (b.recommendation_score !== a.recommendation_score) {
    return b.recommendation_score - a.recommendation_score;
  }
  return a.walk_time_minutes - b.walk_time_minutes;
};

const sortBySuitablePreference = (arr, suitableTag) => {
  return arr.sort((a, b) => {
    const aSuit = (a.suitable_for || []).includes(suitableTag) ? 1 : 0;
    const bSuit = (b.suitable_for || []).includes(suitableTag) ? 1 : 0;
    if (aSuit !== bSuit) return bSuit - aSuit;
    return sortByRecommendationScore(a, b);
  });
};

const findNearbyDiscounts = (discounts, fromLat, fromLng, options = {}) => {
  const {
    currentTime = null,
    weather = "sunny",
    walkOptions = {},
    maxWalkMinutes = null,
  } = options;

  const now = currentTime || getCurrentTime();
  const maxWalk = maxWalkMinutes !== null ? maxWalkMinutes : getMaxWalkMinutes(walkOptions);

  return discounts.filter((d) => {
    const place = d._place || null;
    if (!place) return false;
    if (!isPlaceAccessible(place, { currentTime: now, weather })) return false;

    const walkMin = walkTimeMinutes(fromLat, fromLng, place.lat, place.lng, walkOptions);
    if (walkMin > maxWalk) return false;

    return true;
  });
};

module.exports = {
  MAX_QUEUE_TIME,
  MAX_SINGLE_WALK_MINUTES,
  MAX_SINGLE_WALK_HEAVY_LUGGAGE_MINUTES,
  MAX_SINGLE_WALK_ELDERLY_MINUTES,
  DEFAULT_WALK_BUFFER,
  getMaxWalkMinutes,
  isPlaceAccessible,
  isPlaceFamilyFriendly,
  isPlaceCrowdAcceptable,
  getPlaceDiscountInfo,
  filterPlaces,
  enrichPlaceWithWalkInfo,
  sortByRecommendationScore,
  sortBySuitablePreference,
  findNearbyDiscounts,
};
