const multer = require("multer");
const AppError = require("../utils/AppError");

const maximumBrandingSize = 5 * 1024 * 1024;
const allowedTypes = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"]
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maximumBrandingSize, files: 1, fields: 10, parts: 11 }
});

function uploadBranding(req, res, next) {
  upload.fields([
    { name: "logo", maxCount: 1 }
  ])(req, res, async (error) => {
    if (error) {
      if (error.code === "LIMIT_FILE_SIZE") {
        return next(new AppError(
          400,
          "VALIDATION_ERROR",
          "Logo images must be 5 MB or smaller.",
          { logo: "Choose a JPG or PNG image no larger than 5 MB." }
        ));
      }
      if (error.code === "LIMIT_UNEXPECTED_FILE" || error.code === "LIMIT_FILE_COUNT") {
        return next(new AppError(
          400,
          "VALIDATION_ERROR",
          "Upload one logo image at most.",
          { logo: "Use only the logo field." }
        ));
      }
      return next(error);
    }

    try {
      const { fileTypeFromBuffer } = await import("file-type");
      req.validatedBrandingFiles = {};
      const file = req.files && req.files.logo && req.files.logo[0];
      if (file) {
        const detectedType = await fileTypeFromBuffer(file.buffer);
        const extension = detectedType && allowedTypes.get(detectedType.mime);
        if (!extension) {
          return next(new AppError(
            400,
            "VALIDATION_ERROR",
            "Logo images must be JPG or PNG images.",
            { logo: "Choose a JPG or PNG image." }
          ));
        }
        req.validatedBrandingFiles.logo = {
          buffer: file.buffer,
          detectedExtension: extension,
          detectedMimeType: detectedType.mime
        };
      }
      return next();
    } catch (validationError) {
      return next(validationError);
    }
  });
}

module.exports = { maximumBrandingSize, uploadBranding };
