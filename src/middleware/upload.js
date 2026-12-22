const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const multer = require("multer");
const { ValidationError } = require("../utils/errors");

const uploadDir = path.resolve(process.env.UPLOAD_DIR || "uploads");

fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination(req, file, callback) {
    callback(null, uploadDir);
  },
  filename(req, file, callback) {
    const extension = file.mimetype === "image/png" ? ".png" : ".jpg";
    callback(null, `${crypto.randomBytes(18).toString("hex")}${extension}`);
  }
});

const maxUploadBytes =
  Number(process.env.MAX_UPLOAD_MB || 5) * 1024 * 1024;

const upload = multer({
  storage,
  limits: { fileSize: maxUploadBytes },
  fileFilter(req, file, callback) {
    if (!["image/jpeg", "image/png"].includes(file.mimetype)) {
      callback(new ValidationError(
        "Photo must be a JPG or PNG.",
        { photo: "JPG or PNG required" }
      ));
      return;
    }

    callback(null, true);
  }
});

function verifyImage(req, res, next) {
  if (!req.file) {
    next();
    return;
  }

  const signature = fs.readFileSync(req.file.path).subarray(0, 12);
  const jpeg = signature[0] === 0xff &&
    signature[1] === 0xd8 &&
    signature[2] === 0xff;
  const png = signature.subarray(0, 8).equals(
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  );

  if (!jpeg && !png) {
    fs.unlinkSync(req.file.path);
    next(new ValidationError(
      "Photo must be a real JPG or PNG.",
      { photo: "Invalid image type" }
    ));
    return;
  }

  next();
}

module.exports = {
  upload,
  verifyImage,
  uploadDir
};
