const express = require("express");
const cors = require("cors");
const errorHandler = require("./middleware/errorHandler");
const { NotFoundError } = require("./utils/errors");

const app = express();

app.use(cors());
app.use(express.json());

app.use((req, res, next) => {
  next(new NotFoundError("Route not found."));
});

app.use(errorHandler);

module.exports = app;
