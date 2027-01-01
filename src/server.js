const app = require("./app");
const config = require("./config/env");

if (!config.jwtSecret || config.jwtSecret === "replace-this-with-a-long-random-secret") {
  throw new Error("Set a private JWT_SECRET in backend/.env before starting the API.");
}

const server = app.listen(config.port, () => {
  console.log(`DormFix API listening on http://localhost:${config.port}/api`);
});

server.on("error", (error) => {
  console.error("Could not start the DormFix API:", error.message);
  process.exitCode = 1;
});
