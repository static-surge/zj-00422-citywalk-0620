const express = require("express");
const router = express.Router();
const db = require("../db");

router.get("/overview", (req, res) => {
  const totalRoutes = db
    .prepare("SELECT COUNT(*) as cnt FROM route_records")
    .get().cnt;
  const completedRoutes = db
    .prepare(
      "SELECT COUNT(*) as cnt FROM route_records WHERE status = 'completed'",
    )
    .get().cnt;
  const abandonedRoutes = db
    .prepare(
      "SELECT COUNT(*) as cnt FROM route_records WHERE status = 'abandoned'",
    )
    .get().cnt;
  const totalPlaces = db
    .prepare("SELECT COUNT(*) as cnt FROM places")
    .get().cnt;
  const totalDiscounts = db
    .prepare("SELECT COUNT(*) as cnt FROM discounts")
    .get().cnt;
  const totalDiscountUsage =
    db.prepare("SELECT SUM(usage_count) as total FROM discounts").get().total ||
    0;

  const avgDuration =
    db
      .prepare(
        `
    SELECT AVG(total_duration) as avg FROM route_records WHERE total_duration > 0
  `,
      )
      .get().avg || 0;

  res.json({
    total_routes: totalRoutes,
    completed_routes: completedRoutes,
    abandoned_routes: abandonedRoutes,
    completion_rate:
      totalRoutes > 0
        ? Math.round((completedRoutes / totalRoutes) * 100) / 100
        : 0,
    total_places: totalPlaces,
    total_discounts: totalDiscounts,
    total_discount_usage: totalDiscountUsage,
    average_route_duration_minutes: Math.round(avgDuration),
  });
});

router.get("/high-frequency-stops", (req, res) => {
  const { limit = 10, type } = req.query;

  let sql = `
    SELECT p.id, p.name, p.type, p.rating, p.address,
           COUNT(ri.id) as visit_count,
           SUM(ri.stay_minutes) as total_stay_minutes,
           AVG(ri.stay_minutes) as avg_stay_minutes
    FROM route_items ri
    JOIN places p ON ri.place_id = p.id
    WHERE 1=1
  `;
  const params = [];

  if (type) {
    sql += " AND p.type = ?";
    params.push(type);
  }

  sql += `
    GROUP BY p.id, p.name, p.type, p.rating, p.address
    ORDER BY visit_count DESC, total_stay_minutes DESC
    LIMIT ?
  `;
  params.push(parseInt(limit));

  const results = db.prepare(sql).all(...params);

  const totalVisits = results.reduce((sum, r) => sum + r.visit_count, 0);

  const data = results.map((r) => ({
    id: r.id,
    name: r.name,
    type: r.type,
    rating: r.rating,
    address: r.address,
    visit_count: r.visit_count,
    total_stay_minutes: r.total_stay_minutes,
    avg_stay_minutes: Math.round(r.avg_stay_minutes),
    visit_share:
      totalVisits > 0
        ? Math.round((r.visit_count / totalVisits) * 100) / 100
        : 0,
  }));

  res.json({
    total_unique_places: results.length,
    total_visits: totalVisits,
    data,
  });
});

router.get("/discount-usage", (req, res) => {
  const { sort_by = "usage_count", limit = 10 } = req.query;

  const validSorts = ["usage_count", "value", "place_id"];
  const sortBy = validSorts.includes(sort_by) ? sort_by : "usage_count";

  const sql = `
    SELECT d.id, d.title, d.description, d.discount_type, d.value,
           d.condition, d.valid_from, d.valid_to, d.usage_count,
           p.id as place_id, p.name as place_name, p.type as place_type, p.rating
    FROM discounts d
    JOIN places p ON d.place_id = p.id
    ORDER BY ${sortBy} DESC
    LIMIT ?
  `;

  const discounts = db.prepare(sql).all(parseInt(limit));

  const totalUsage = discounts.reduce((sum, d) => sum + d.usage_count, 0);
  const avgUsage = discounts.length > 0 ? totalUsage / discounts.length : 0;

  const typeBreakdown = {};
  discounts.forEach((d) => {
    if (!typeBreakdown[d.discount_type]) {
      typeBreakdown[d.discount_type] = { count: 0, total_usage: 0 };
    }
    typeBreakdown[d.discount_type].count++;
    typeBreakdown[d.discount_type].total_usage += d.usage_count;
  });

  res.json({
    total_discounts: discounts.length,
    total_usage: totalUsage,
    average_usage_per_discount: Math.round(avgUsage),
    type_breakdown: typeBreakdown,
    data: discounts.map((d) => ({
      ...d,
      usage_share:
        totalUsage > 0
          ? Math.round((d.usage_count / totalUsage) * 100) / 100
          : 0,
    })),
  });
});

router.get("/abandon-reasons", (req, res) => {
  const { scenario, luggage_level, has_elderly, has_children } = req.query;

  let sql = `
    SELECT abandon_reason, luggage_level, has_elderly, has_children, exit_choice,
           COUNT(*) as count
    FROM route_records
    WHERE status = 'abandoned' AND abandon_reason IS NOT NULL
  `;
  const params = [];

  if (scenario) {
    sql += " AND scenario = ?";
    params.push(scenario);
  }
  if (luggage_level) {
    sql += " AND luggage_level = ?";
    params.push(luggage_level);
  }
  if (has_elderly !== undefined) {
    sql += " AND has_elderly = ?";
    params.push(has_elderly === "true" ? 1 : 0);
  }
  if (has_children !== undefined) {
    sql += " AND has_children = ?";
    params.push(has_children === "true" ? 1 : 0);
  }

  sql += " GROUP BY abandon_reason ORDER BY count DESC";

  const reasons = db.prepare(sql).all(...params);

  const total = reasons.reduce((sum, r) => sum + r.count, 0);

  const commonReasons = [
    { reason: "下雨", category: "weather" },
    { reason: "太累了", category: "physical" },
    { reason: "行李太重走不动", category: "luggage" },
    { reason: "行李太多找不到出口", category: "luggage" },
    { reason: "老人走累了", category: "elderly" },
    { reason: "孩子闹脾气", category: "children" },
    { reason: "人太多", category: "crowd" },
    { reason: "时间不够", category: "time" },
    { reason: "等不到入住想先休息", category: "waiting" },
    { reason: "不好玩", category: "experience" },
    { reason: "其他", category: "other" },
  ];

  const data = reasons.map((r) => {
    const matched = commonReasons.find(
      (cr) =>
        r.abandon_reason.includes(cr.reason) ||
        cr.reason.includes(r.abandon_reason),
    );
    return {
      reason: r.abandon_reason,
      count: r.count,
      percentage: total > 0 ? Math.round((r.count / total) * 100) / 100 : 0,
      category: matched ? matched.category : "other",
      context: {
        luggage_level: r.luggage_level,
        has_elderly: r.has_elderly,
        has_children: r.has_children,
        exit_choice: r.exit_choice,
      },
    };
  });

  const categoryBreakdown = {};
  data.forEach((d) => {
    if (!categoryBreakdown[d.category]) {
      categoryBreakdown[d.category] = { count: 0, reasons: [] };
    }
    categoryBreakdown[d.category].count += d.count;
    categoryBreakdown[d.category].reasons.push(d.reason);
  });

  const luggageBreakdown = {};
  const elderlyBreakdown = { with_elderly: 0, without_elderly: 0 };
  const childrenBreakdown = { with_children: 0, without_children: 0 };

  reasons.forEach((r) => {
    if (!luggageBreakdown[r.luggage_level]) {
      luggageBreakdown[r.luggage_level] = { count: 0, reasons: [] };
    }
    luggageBreakdown[r.luggage_level].count += r.count;
    luggageBreakdown[r.luggage_level].reasons.push(r.abandon_reason);

    if (r.has_elderly) {
      elderlyBreakdown.with_elderly += r.count;
    } else {
      elderlyBreakdown.without_elderly += r.count;
    }

    if (r.has_children) {
      childrenBreakdown.with_children += r.count;
    } else {
      childrenBreakdown.without_children += r.count;
    }
  });

  res.json({
    total_abandoned: total,
    category_breakdown: categoryBreakdown,
    luggage_breakdown: luggageBreakdown,
    elderly_breakdown: elderlyBreakdown,
    children_breakdown: childrenBreakdown,
    data,
  });
});

router.get("/scenarios", (req, res) => {
  const sql = `
    SELECT scenario,
           COUNT(*) as total_routes,
           SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) as completed_routes,
           SUM(CASE WHEN status = 'abandoned' THEN 1 ELSE 0 END) as abandoned_routes,
           AVG(total_duration) as avg_duration,
           AVG(total_distance) as avg_distance
    FROM route_records
    GROUP BY scenario
    ORDER BY total_routes DESC
  `;

  const results = db.prepare(sql).all();

  const data = results.map((r) => ({
    scenario: r.scenario,
    total_routes: r.total_routes,
    completed_routes: r.completed_routes,
    abandoned_routes: r.abandoned_routes,
    completion_rate:
      r.total_routes > 0
        ? Math.round((r.completed_routes / r.total_routes) * 100) / 100
        : 0,
    avg_duration_minutes: Math.round(r.avg_duration || 0),
    avg_distance_km: Math.round((r.avg_distance || 0) * 100) / 100,
  }));

  res.json({
    total_scenarios: results.length,
    data,
  });
});

router.get("/weather-impact", (req, res) => {
  const sql = `
    SELECT weather,
           COUNT(*) as total_routes,
           SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) as completed_routes,
           SUM(CASE WHEN status = 'abandoned' THEN 1 ELSE 0 END) as abandoned_routes,
           AVG(total_duration) as avg_duration
    FROM route_records
    GROUP BY weather
    ORDER BY total_routes DESC
  `;

  const results = db.prepare(sql).all();

  const data = results.map((r) => ({
    weather: r.weather,
    total_routes: r.total_routes,
    completion_rate:
      r.total_routes > 0
        ? Math.round((r.completed_routes / r.total_routes) * 100) / 100
        : 0,
    abandon_rate:
      r.total_routes > 0
        ? Math.round((r.abandoned_routes / r.total_routes) * 100) / 100
        : 0,
    avg_duration_minutes: Math.round(r.avg_duration || 0),
  }));

  res.json({
    weather_types: results.length,
    data,
  });
});

module.exports = router;
