const multer = require("multer");
const AppError = require("../utils/AppError");

const maximumFileSize = 5 * 1024 * 1024;
const allowedTypes = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"]
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maximumFileSize, files: 1, fields: 0, parts: 1 }
});

function uploadProfilePhoto(req, res, next) {
  upload.single("photo")(req, res, (error) => {
    if (error) {
      if (error.code === "LIMIT_FILE_SIZE") {
        return next(new AppError(
          400,
          "VALIDATION_ERROR",
          "Profile photos must be 5 MB or smaller.",
          { photo: "Choose an image no larger than 5 MB." }
        ));
      }
      if (error.code === "LIMIT_UNEXPECTED_FILE" || error.code === "LIMIT_FILE_COUNT") {
        return next(new AppError(
          400,
          "VALIDATION_ERROR",
          "Upload one profile photo at a time.",
          { photo: "Choose one photo." }
        ));
      }
      return next(error);
    }
    if (!req.file) {
      return next(new AppError(
        400,
        "VALIDATION_ERROR",
        "Choose a profile photo.",
        { photo: "Choose a JPG or PNG image." }
      ));
    }

    import("file-type")
      .then(({ fileTypeFromBuffer }) => fileTypeFromBuffer(req.file.buffer))
      .then((detectedType) => {
        const extension = detectedType && allowedTypes.get(detectedType.mime);
        if (!extension) {
          return next(new AppError(
            400,
            "VALIDATION_ERROR",
            "Profile photos must be JPG or PNG images.",
            { photo: "Choose a JPG or PNG image." }
          ));
        }
        req.validatedProfilePhoto = {
          ...req.file,
          detectedExtension: extension,
          detectedMimeType: detectedType.mime
        };
        return next();
      })
      .catch(next);
  });
}

module.exports = { maximumFileSize, uploadProfilePhoto };
