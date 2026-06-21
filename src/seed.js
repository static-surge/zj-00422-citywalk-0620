const db = require("./db");

const seedData = () => {
  const count = db.prepare("SELECT COUNT(*) as cnt FROM places").get().cnt;
  if (count > 0) {
    console.log("Seed data already exists, skipping.");
    return;
  }

  const insertPlace = db.prepare(`
    INSERT INTO places (name, type, address, lat, lng, walk_time, crowd_hours, suitable_for,
      description, open_time, close_time, avg_stay_minutes, rating, is_open, queue_time)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const places = [
    {
      name: "杭州东站",
      type: "station",
      address: "杭州市上城区全福桥路2号",
      lat: 30.2906,
      lng: 120.213,
      walk_time: 0,
      crowd_hours: JSON.stringify(["07:00-09:00", "17:00-20:00"]),
      suitable_for: JSON.stringify(["all"]),
      description: "杭州主要铁路枢纽，地铁1、4、6、19号线换乘站",
      open_time: "05:30",
      close_time: "23:30",
      avg_stay_minutes: 15,
      rating: 4.5,
      is_open: 1,
      queue_time: 0,
    },
    {
      name: "东站万象汇",
      type: "mall",
      address: "杭州市上城区东宁路501号",
      lat: 30.2912,
      lng: 120.218,
      walk_time: 8,
      crowd_hours: JSON.stringify(["12:00-14:00", "18:00-21:00"]),
      suitable_for: JSON.stringify(["couple", "family", "friends"]),
      description: "东站旁的综合商业体，餐饮购物齐全",
      open_time: "10:00",
      close_time: "22:00",
      avg_stay_minutes: 60,
      rating: 4.3,
      is_open: 1,
      queue_time: 0,
    },
    {
      name: "全季酒店(杭州东站店)",
      type: "hotel",
      address: "杭州市上城区天城路1号",
      lat: 30.2885,
      lng: 120.2095,
      walk_time: 5,
      crowd_hours: JSON.stringify([]),
      suitable_for: JSON.stringify(["business", "couple", "family"]),
      description: "舒适型商务酒店，步行5分钟到东站",
      open_time: "00:00",
      close_time: "23:59",
      avg_stay_minutes: 0,
      rating: 4.4,
      is_open: 1,
      queue_time: 0,
    },
    {
      name: "杭州东站智选假日酒店",
      type: "hotel",
      address: "杭州市上城区东宁路379号",
      lat: 30.292,
      lng: 120.2165,
      walk_time: 6,
      crowd_hours: JSON.stringify([]),
      suitable_for: JSON.stringify(["business", "solo"]),
      description: "IHG旗下中端酒店，交通便利",
      open_time: "00:00",
      close_time: "23:59",
      avg_stay_minutes: 0,
      rating: 4.2,
      is_open: 1,
      queue_time: 0,
    },
    {
      name: "东站小公园",
      type: "scenic",
      address: "杭州市上城区东宁路与天城路交叉口",
      lat: 30.2895,
      lng: 120.215,
      walk_time: 4,
      crowd_hours: JSON.stringify(["06:00-08:00", "19:00-21:00"]),
      suitable_for: JSON.stringify(["elderly", "family", "kids"]),
      description: "东站旁的街心公园，适合短暂休息散步",
      open_time: "00:00",
      close_time: "23:59",
      avg_stay_minutes: 20,
      rating: 3.8,
      is_open: 1,
      queue_time: 0,
    },
    {
      name: "知竹素食(东站店)",
      type: "food",
      address: "杭州市上城区天城路88号",
      lat: 30.289,
      lng: 120.211,
      walk_time: 3,
      crowd_hours: JSON.stringify(["11:30-13:00", "17:30-19:00"]),
      suitable_for: JSON.stringify(["vegetarian", "elderly", "health"]),
      description: "精致素食自助，健康轻食首选",
      open_time: "11:00",
      close_time: "20:30",
      avg_stay_minutes: 45,
      rating: 4.5,
      is_open: 1,
      queue_time: 5,
    },
    {
      name: "新白鹿餐厅(东站万象汇店)",
      type: "food",
      address: "杭州市上城区东宁路501号万象汇L4",
      lat: 30.2912,
      lng: 120.218,
      walk_time: 8,
      crowd_hours: JSON.stringify(["11:30-13:30", "17:30-20:00"]),
      suitable_for: JSON.stringify(["family", "friends", "couple"]),
      description: "杭州本地人气杭帮菜连锁",
      open_time: "10:30",
      close_time: "21:00",
      avg_stay_minutes: 60,
      rating: 4.4,
      is_open: 1,
      queue_time: 20,
    },
    {
      name: "麦当劳(东站到达层店)",
      type: "food",
      address: "杭州东站到达层",
      lat: 30.29,
      lng: 120.2125,
      walk_time: 2,
      crowd_hours: JSON.stringify(["07:00-09:00", "12:00-13:00"]),
      suitable_for: JSON.stringify(["solo", "friends", "fast"]),
      description: "24小时营业，赶车快速解决",
      open_time: "00:00",
      close_time: "23:59",
      avg_stay_minutes: 20,
      rating: 3.9,
      is_open: 1,
      queue_time: 3,
    },
    {
      name: "喜茶(东站万象汇店)",
      type: "food",
      address: "杭州市上城区东宁路501号万象汇L1",
      lat: 30.2912,
      lng: 120.218,
      walk_time: 8,
      crowd_hours: JSON.stringify(["13:00-15:00", "19:00-21:00"]),
      suitable_for: JSON.stringify(["young", "couple", "friends"]),
      description: "人气奶茶店，可手机点单",
      open_time: "10:00",
      close_time: "22:00",
      avg_stay_minutes: 10,
      rating: 4.2,
      is_open: 1,
      queue_time: 10,
    },
    {
      name: "皋塘运河公园",
      type: "scenic",
      address: "杭州市上城区艮山西路",
      lat: 30.285,
      lng: 120.218,
      walk_time: 12,
      crowd_hours: JSON.stringify(["06:00-08:00", "18:00-20:00"]),
      suitable_for: JSON.stringify(["elderly", "family", "outdoor"]),
      description: "运河旁的带状公园，有绿道和观景台",
      open_time: "00:00",
      close_time: "23:59",
      avg_stay_minutes: 30,
      rating: 4.0,
      is_open: 1,
      queue_time: 0,
    },
    {
      name: "罗森便利店(东站西广场店)",
      type: "food",
      address: "杭州市上城区天城路东站西广场",
      lat: 30.2898,
      lng: 120.21,
      walk_time: 3,
      crowd_hours: JSON.stringify(["07:00-09:00", "21:00-23:00"]),
      suitable_for: JSON.stringify(["solo", "fast", "budget"]),
      description: "24小时便利店，饭团三明治很方便",
      open_time: "00:00",
      close_time: "23:59",
      avg_stay_minutes: 5,
      rating: 4.0,
      is_open: 1,
      queue_time: 1,
    },
    {
      name: "星程酒店(杭州东站店)",
      type: "hotel",
      address: "杭州市上城区天城路120号",
      lat: 30.288,
      lng: 120.212,
      walk_time: 7,
      crowd_hours: JSON.stringify([]),
      suitable_for: JSON.stringify(["budget", "solo", "friends"]),
      description: "经济型连锁酒店，性价比高",
      open_time: "00:00",
      close_time: "23:59",
      avg_stay_minutes: 0,
      rating: 3.9,
      is_open: 1,
      queue_time: 0,
    },
    {
      name: "东站地下商业街",
      type: "mall",
      address: "杭州东站地下一层",
      lat: 30.2905,
      lng: 120.213,
      walk_time: 1,
      crowd_hours: JSON.stringify(["09:00-11:00", "16:00-19:00"]),
      suitable_for: JSON.stringify(["transit", "solo", "quick"]),
      description: "站内商业街，各类小吃和便利店",
      open_time: "06:00",
      close_time: "23:00",
      avg_stay_minutes: 20,
      rating: 3.7,
      is_open: 1,
      queue_time: 0,
    },
    {
      name: "老娘舅(东站店)",
      type: "food",
      address: "杭州东站出发层",
      lat: 30.2908,
      lng: 120.2135,
      walk_time: 2,
      crowd_hours: JSON.stringify(["11:00-13:00", "17:00-19:00"]),
      suitable_for: JSON.stringify(["family", "budget", "quick"]),
      description: "中式快餐连锁，米饭套餐为主",
      open_time: "06:30",
      close_time: "22:00",
      avg_stay_minutes: 25,
      rating: 4.1,
      is_open: 1,
      queue_time: 8,
    },
    {
      name: "闸弄口地铁美食街",
      type: "mall",
      address: "杭州市上城区地铁1号线闸弄口站",
      lat: 30.283,
      lng: 120.205,
      walk_time: 15,
      crowd_hours: JSON.stringify(["11:30-13:30", "17:30-20:30"]),
      suitable_for: JSON.stringify(["young", "budget", "friends"]),
      description: "地铁口小吃一条街，平价美食多",
      open_time: "10:00",
      close_time: "22:00",
      avg_stay_minutes: 40,
      rating: 4.0,
      is_open: 1,
      queue_time: 0,
    },
  ];

  const placeIds = [];
  places.forEach((p) => {
    const info = insertPlace.run(
      p.name,
      p.type,
      p.address,
      p.lat,
      p.lng,
      p.walk_time,
      p.crowd_hours,
      p.suitable_for,
      p.description,
      p.open_time,
      p.close_time,
      p.avg_stay_minutes,
      p.rating,
      p.is_open,
      p.queue_time,
    );
    placeIds.push(info.lastInsertRowid);
  });

  const stationId = placeIds[0];

  const insertExit = db.prepare(`
    INSERT INTO station_exits (station_id, exit_name, direction, nearby_places, landmarks)
    VALUES (?, ?, ?, ?, ?)
  `);

  const exits = [
    {
      station_id: stationId,
      exit_name: "A出口",
      direction: "西广场/天城路",
      nearby_places: JSON.stringify([3, 5, 10]),
      landmarks: JSON.stringify(["西广场公交站", "全季酒店", "东站小公园"]),
    },
    {
      station_id: stationId,
      exit_name: "B出口",
      direction: "东广场/东宁路",
      nearby_places: JSON.stringify([2, 4, 7, 8]),
      landmarks: JSON.stringify(["东广场停车场", "东站万象汇", "智选假日酒店"]),
    },
    {
      station_id: stationId,
      exit_name: "C出口",
      direction: "南广场/艮山西路",
      nearby_places: JSON.stringify([9]),
      landmarks: JSON.stringify(["南广场", "皋塘运河公园"]),
    },
    {
      station_id: stationId,
      exit_name: "D出口",
      direction: "北广场/全福桥路",
      nearby_places: JSON.stringify([12]),
      landmarks: JSON.stringify(["北广场", "长途汽车站"]),
    },
  ];

  exits.forEach((e) => {
    insertExit.run(
      e.station_id,
      e.exit_name,
      e.direction,
      e.nearby_places,
      e.landmarks,
    );
  });

  const insertDiscount = db.prepare(`
    INSERT INTO discounts (place_id, title, description, discount_type, value, condition, valid_from, valid_to, usage_count)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const discounts = [
    {
      place_id: placeIds[5],
      title: "午餐特惠自助",
      description: "工作日午餐自助餐立减15元",
      discount_type: "amount",
      value: 15,
      condition: "工作日11:00-14:00使用",
      valid_from: "2024-01-01",
      valid_to: "2026-12-31",
      usage_count: 128,
    },
    {
      place_id: placeIds[6],
      title: "新客9折券",
      description: "首次到店消费享9折优惠",
      discount_type: "percent",
      value: 0.9,
      condition: "新用户专享，每桌限用1张",
      valid_from: "2024-01-01",
      valid_to: "2026-12-31",
      usage_count: 256,
    },
    {
      place_id: placeIds[8],
      title: "第二杯半价",
      description: "购买任意饮品第二杯半价",
      discount_type: "percent",
      value: 0.5,
      condition: "限同款饮品，每单限1次",
      valid_from: "2024-06-01",
      valid_to: "2026-08-31",
      usage_count: 512,
    },
    {
      place_id: placeIds[2],
      title: "连住2晚优惠",
      description: "连住2晚及以上享8.5折",
      discount_type: "percent",
      value: 0.85,
      condition: "需连续入住，含双早",
      valid_from: "2024-01-01",
      valid_to: "2026-12-31",
      usage_count: 89,
    },
    {
      place_id: placeIds[1],
      title: "新人停车券",
      description: "新会员注册送2小时免费停车",
      discount_type: "amount",
      value: 20,
      condition: "首次注册万象汇会员",
      valid_from: "2024-01-01",
      valid_to: "2026-12-31",
      usage_count: 1024,
    },
    {
      place_id: placeIds[10],
      title: "早餐套餐特惠",
      description: "饭团+豆浆组合立减3元",
      discount_type: "amount",
      value: 3,
      condition: "每日06:00-10:00使用",
      valid_from: "2024-01-01",
      valid_to: "2026-12-31",
      usage_count: 768,
    },
  ];

  discounts.forEach((d) => {
    insertDiscount.run(
      d.place_id,
      d.title,
      d.description,
      d.discount_type,
      d.value,
      d.condition,
      d.valid_from,
      d.valid_to,
      d.usage_count,
    );
  });

  const insertRoute = db.prepare(`
    INSERT INTO route_records (user_id, start_place_id, total_duration, total_distance, status, abandon_reason, weather, scenario)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertRouteItem = db.prepare(`
    INSERT INTO route_items (route_id, place_id, order_index, walk_from_prev_minutes, stay_minutes, discount_id)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const historicalRoutes = [
    {
      userId: null,
      startPlace: 1,
      duration: 45,
      distance: 0.8,
      status: "completed",
      reason: null,
      weather: "sunny",
      scenario: "arrival",
      items: [
        { place: 5, walk: 4, stay: 20, discount: null },
        { place: 1, walk: 4, stay: 0, discount: null },
      ],
    },
    {
      userId: null,
      startPlace: 1,
      duration: 30,
      distance: 0.5,
      status: "abandoned",
      reason: "下雨",
      weather: "rainy",
      scenario: "walk",
      items: [{ place: 3, walk: 5, stay: 0, discount: null }],
    },
    {
      userId: null,
      startPlace: 3,
      duration: 90,
      distance: 1.2,
      status: "completed",
      reason: null,
      weather: "sunny",
      scenario: "hotel",
      items: [
        { place: 5, walk: 4, stay: 15, discount: null },
        { place: 2, walk: 5, stay: 60, discount: 5 },
        { place: 6, walk: 0, stay: 30, discount: 1 },
      ],
    },
    {
      userId: null,
      startPlace: 1,
      duration: 20,
      distance: 0.3,
      status: "abandoned",
      reason: "太累了",
      weather: "sunny",
      scenario: "walk",
      items: [{ place: 7, walk: 2, stay: 15, discount: null }],
    },
    {
      userId: null,
      startPlace: 4,
      duration: 75,
      distance: 1.0,
      status: "completed",
      reason: null,
      weather: "cloudy",
      scenario: "hotel",
      items: [
        { place: 2, walk: 3, stay: 40, discount: 5 },
        { place: 8, walk: 0, stay: 10, discount: 3 },
        { place: 9, walk: 10, stay: 25, discount: null },
      ],
    },
    {
      userId: null,
      startPlace: 1,
      duration: 60,
      distance: 1.5,
      status: "completed",
      reason: null,
      weather: "sunny",
      scenario: "departure",
      items: [
        { place: 2, walk: 8, stay: 30, discount: null },
        { place: 9, walk: 8, stay: 25, discount: null },
        { place: 1, walk: 12, stay: 0, discount: null },
      ],
    },
    {
      userId: null,
      startPlace: 1,
      duration: 35,
      distance: 0.6,
      status: "abandoned",
      reason: "人太多",
      weather: "sunny",
      scenario: "walk",
      items: [{ place: 6, walk: 8, stay: 10, discount: null }],
    },
    {
      userId: null,
      startPlace: 3,
      duration: 120,
      distance: 2.0,
      status: "completed",
      reason: null,
      weather: "sunny",
      scenario: "hotel",
      items: [
        { place: 5, walk: 4, stay: 20, discount: null },
        { place: 2, walk: 5, stay: 50, discount: 5 },
        { place: 6, walk: 0, stay: 45, discount: 2 },
        { place: 9, walk: 10, stay: 20, discount: null },
      ],
    },
    {
      userId: null,
      startPlace: 1,
      duration: 25,
      distance: 0.4,
      status: "completed",
      reason: null,
      weather: "cloudy",
      scenario: "transit",
      items: [{ place: 12, walk: 3, stay: 20, discount: null }],
    },
    {
      userId: null,
      startPlace: 11,
      duration: 50,
      distance: 0.9,
      status: "completed",
      reason: null,
      weather: "sunny",
      scenario: "walk",
      items: [
        { place: 9, walk: 12, stay: 25, discount: null },
        { place: 2, walk: 10, stay: 20, discount: null },
      ],
    },
  ];

  historicalRoutes.forEach((route) => {
    const routeInfo = insertRoute.run(
      route.userId,
      route.startPlace,
      route.duration,
      route.distance,
      route.status,
      route.reason,
      route.weather,
      route.scenario,
    );
    const routeId = routeInfo.lastInsertRowid;
    route.items.forEach((item, idx) => {
      insertRouteItem.run(
        routeId,
        item.place,
        idx,
        item.walk,
        item.stay,
        item.discount,
      );
    });
  });

  console.log(
    `Seed data inserted: ${places.length} places, ${exits.length} station exits, ${discounts.length} discounts, ${historicalRoutes.length} historical routes.`,
  );
};

module.exports = { seedData };
