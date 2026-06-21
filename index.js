const app = require("./src/app");

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`CityWalk server is running on port ${PORT}`);
  console.log(`API root: http://localhost:${PORT}`);
});
