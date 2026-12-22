const express = require("express");
const cors = require("cors");
const path = require("path");
const errorHandler = require("./middleware/errorHandler");
const { NotFoundError } = require("./utils/errors");

const app = express();

app.use(cors({
  origin: process.env.CORS_ORIGIN || "http://localhost:5500",
  methods: ["GET", "POST", "PATCH", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
  optionsSuccessStatus: 204
}));
app.use(express.json());
app.use("/uploads", express.static(
  path.resolve(process.env.UPLOAD_DIR || "uploads")
));

app.use("/api/auth", require("./routes/auth.routes"));
app.use("/api/requests", require("./routes/requests.routes"));
app.use("/api/users", require("./routes/users.routes"));
app.use("/api/notifications", require("./routes/notifications.routes"));

app.use((req, res, next) => {
  next(new NotFoundError("Route not found."));
});

app.use(errorHandler);

module.exports = app;
