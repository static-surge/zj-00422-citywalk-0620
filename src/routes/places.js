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

router.get("/", (req, res) => {
  const {
    type,
    is_open,
    lat,
    lng,
    max_walk_time,
    kid_friendly,
    max_queue_time,
    limit = 50,
    offset = 0,
  } = req.query;

  let sql = "SELECT * FROM places WHERE 1=1";
  const params = [];

  if (type) {
    sql += " AND type = ?";
    params.push(type);
  }

  if (is_open !== undefined) {
    sql += " AND is_open = ?";
    params.push(is_open === "true" || is_open === "1" ? 1 : 0);
  }

  if (max_queue_time !== undefined) {
    sql += " AND queue_time <= ?";
    params.push(parseInt(max_queue_time));
  }

  sql += " ORDER BY rating DESC LIMIT ? OFFSET ?";
  params.push(parseInt(limit), parseInt(offset));

  let places = db
    .prepare(sql)
    .all(...params)
    .map(parsePlace);

  if (lat && lng) {
    const fromLat = parseFloat(lat);
    const fromLng = parseFloat(lng);
    places = places.map((p) => ({
      ...p,
      distance_km:
        Math.round(haversineDistance(fromLat, fromLng, p.lat, p.lng) * 1000) /
        1000,
      walk_time_minutes: walkTimeMinutes(fromLat, fromLng, p.lat, p.lng),
      is_crowded_now: isCrowdedNow(p),
    }));

    if (max_walk_time !== undefined) {
      places = places.filter(
        (p) => p.walk_time_minutes <= parseInt(max_walk_time),
      );
    }

    places.sort((a, b) => a.walk_time_minutes - b.walk_time_minutes);
  }

  res.json({
    total: places.length,
    data: places,
  });
});

router.get("/:id", (req, res) => {
  const place = getPlaceById(req.params.id);
  if (!place) {
    return res.status(404).json({ error: "Place not found" });
  }

  const discounts = getDiscountsByPlaceId(place.id);

  res.json({
    ...place,
    is_crowded_now: isCrowdedNow(place),
    discounts,
  });
});

router.post("/", (req, res) => {
  const {
    name,
    type,
    address,
    lat,
    lng,
    walk_time = 0,
    crowd_hours = [],
    suitable_for = [],
    description,
    open_time = "09:00",
    close_time = "21:00",
    avg_stay_minutes = 30,
    rating = 4.0,
    is_open = 1,
    queue_time = 0,
  } = req.body;

  if (!name || !type || !lat || !lng) {
    return res.status(400).json({ error: "name, type, lat, lng are required" });
  }

  const stmt = db.prepare(`
    INSERT INTO places (name, type, address, lat, lng, walk_time, crowd_hours, suitable_for,
      description, open_time, close_time, avg_stay_minutes, rating, is_open, queue_time)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const result = stmt.run(
    name,
    type,
    address || "",
    lat,
    lng,
    walk_time,
    JSON.stringify(crowd_hours),
    JSON.stringify(suitable_for),
    description || "",
    open_time,
    close_time,
    avg_stay_minutes,
    rating,
    is_open ? 1 : 0,
    queue_time,
  );

  const place = getPlaceById(result.lastInsertRowid);
  res.status(201).json(place);
});

router.put("/:id", (req, res) => {
  const place = getPlaceById(req.params.id);
  if (!place) {
    return res.status(404).json({ error: "Place not found" });
  }

  const fields = [
    "name",
    "type",
    "address",
    "lat",
    "lng",
    "walk_time",
    "description",
    "open_time",
    "close_time",
    "avg_stay_minutes",
    "rating",
    "is_open",
    "queue_time",
  ];

  const updates = [];
  const params = [];

  fields.forEach((field) => {
    if (req.body[field] !== undefined) {
      updates.push(`${field} = ?`);
      params.push(req.body[field]);
    }
  });

  if (req.body.crowd_hours !== undefined) {
    updates.push("crowd_hours = ?");
    params.push(JSON.stringify(req.body.crowd_hours));
  }

  if (req.body.suitable_for !== undefined) {
    updates.push("suitable_for = ?");
    params.push(JSON.stringify(req.body.suitable_for));
  }

  if (updates.length === 0) {
    return res.json(place);
  }

  params.push(req.params.id);
  const sql = `UPDATE places SET ${updates.join(", ")} WHERE id = ?`;
  db.prepare(sql).run(...params);

  res.json(getPlaceById(req.params.id));
});

router.delete("/:id", (req, res) => {
  const place = getPlaceById(req.params.id);
  if (!place) {
    return res.status(404).json({ error: "Place not found" });
  }

  db.prepare("DELETE FROM places WHERE id = ?").run(req.params.id);
  res.json({ message: "Place deleted successfully" });
});

router.get("/:id/discounts", (req, res) => {
  const place = getPlaceById(req.params.id);
  if (!place) {
    return res.status(404).json({ error: "Place not found" });
  }

  const discounts = getDiscountsByPlaceId(req.params.id);
  res.json({ total: discounts.length, data: discounts });
});

module.exports = router;
