const express = require("express");
const router = express.Router();
const {
  planRouteGreedy,
  saveRouteRecord,
  updateRouteStatus,
  getRouteById,
} = require("../routePlanner");

router.post("/plan", (req, res) => {
  const {
    start_lat,
    start_lng,
    start_place_id,
    total_time_minutes,
    return_to_start = false,
    place_types,
    companion_type = "solo",
    avoid_crowded = true,
    avoid_long_queue = true,
    kid_friendly = false,
    budget_preference = "medium",
    weather = "sunny",
    max_queue_time = 15,
    current_time,
  } = req.body;

  if (!start_lat && !start_lng && !start_place_id) {
    return res.status(400).json({
      error: "Either start_lat/start_lng or start_place_id is required",
    });
  }

  if (!total_time_minutes) {
    return res.status(400).json({ error: "total_time_minutes is required" });
  }

  const route = planRouteGreedy({
    startLat: parseFloat(start_lat) || null,
    startLng: parseFloat(start_lng) || null,
    startPlaceId: start_place_id ? parseInt(start_place_id) : null,
    totalTimeMinutes: parseInt(total_time_minutes),
    returnToStart: return_to_start,
    placeTypes: place_types,
    companionType: companion_type,
    avoidCrowded: avoid_crowded,
    avoidLongQueue: avoid_long_queue,
    kidFriendly: kid_friendly,
    budgetPreference: budget_preference,
    weather,
    maxQueueTime: parseInt(max_queue_time),
    currentTime: current_time,
  });

  res.json(route);
});

router.post("/save", (req, res) => {
  const {
    route_plan,
    user_id,
    start_place_id,
    scenario = "walk",
    weather = "sunny",
    status = "planning",
    luggage_level = "none",
    has_elderly = false,
    has_children = false,
    free_time_minutes = 0,
    exit_choice = null,
  } = req.body;

  if (!route_plan) {
    return res.status(400).json({ error: "route_plan is required" });
  }

  const result = saveRouteRecord(route_plan, {
    userId: user_id,
    startPlaceId: start_place_id,
    scenario,
    weather,
    status,
    luggageLevel: luggage_level,
    hasElderly: has_elderly,
    hasChildren: has_children,
    freeTimeMinutes: free_time_minutes,
    exitChoice: exit_choice,
  });

  res.status(201).json(result);
});

router.get("/:id", (req, res) => {
  const route = getRouteById(req.params.id);
  if (!route) {
    return res.status(404).json({ error: "Route not found" });
  }
  res.json(route);
});

router.patch("/:id/status", (req, res) => {
  const { status, abandon_reason } = req.body;

  if (!status) {
    return res.status(400).json({ error: "status is required" });
  }

  const validStatuses = ["planning", "ongoing", "completed", "abandoned"];
  if (!validStatuses.includes(status)) {
    return res.status(400).json({
      error: `Invalid status. Must be one of: ${validStatuses.join(", ")}`,
    });
  }

  if (status === "abandoned" && !abandon_reason) {
    return res
      .status(400)
      .json({ error: "abandon_reason is required when status is abandoned" });
  }

  const result = updateRouteStatus(req.params.id, status, abandon_reason);
  if (!result) {
    return res.status(404).json({ error: "Route not found" });
  }

  res.json(result);
});

module.exports = router;
