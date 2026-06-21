const express = require("express");
const cors = require("cors");
const { initSchema } = require("./schema");
const { seedData } = require("./seed");

const placesRouter = require("./routes/places");
const routesRouter = require("./routes/routes");
const sceneRouter = require("./routes/scene");
const statsRouter = require("./routes/stats");

const app = express();

app.use(cors());
app.use(express.json());

app.use((req, res, next) => {
  console.log(`${req.method} ${req.url}`);
  next();
});

app.get("/", (req, res) => {
  res.json({
    name: "CityWalk API",
    version: "1.0.0",
    description: "城市漫步路线规划服务端",
    endpoints: {
      places: "/api/places",
      routes: "/api/routes",
      scene: "/api/scene",
      stats: "/api/stats",
    },
  });
});

app.use("/api/places", placesRouter);
app.use("/api/routes", routesRouter);
app.use("/api/scene", sceneRouter);
app.use("/api/stats", statsRouter);

app.use((req, res) => {
  res
    .status(404)
    .json({
      error: "Not Found",
      message: `Route ${req.method} ${req.url} not found`,
    });
});

app.use((err, req, res, next) => {
  console.error("Error:", err.message);
  console.error(err.stack);
  res.status(500).json({
    error: "Internal Server Error",
    message:
      process.env.NODE_ENV === "development"
        ? err.message
        : "Something went wrong",
  });
});

const initDatabase = () => {
  initSchema();
  seedData();
};

initDatabase();

module.exports = app;
