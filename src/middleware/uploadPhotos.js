const multer = require("multer");
const AppError = require("../utils/AppError");
const config = require("../config/env");
const { getSystemSettings } = require("../services/systemSettings");

const maximumPhotos = 5;
const maximumFileSize = config.maxUploadMb * 1024 * 1024;
const megabyte = 1024 * 1024;
const allowedTypes = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"]
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: maximumFileSize,
    files: maximumPhotos,
    fields: maximumPhotos + 3,
    parts: maximumPhotos * 2 + 3
  }
});

async function validatePhotoFiles(
  files,
  { maxPhotos = maximumPhotos, maxFileSize = maximumFileSize } = {}
) {
  if (files.length > maxPhotos) {
    throw new AppError(400, "VALIDATION_ERROR", "Attach fewer photos.", {
      photos: `Choose up to ${maxPhotos} photos.`
    });
  }

  const { fileTypeFromBuffer } = await import("file-type");
  const validatedFiles = [];

  for (const file of files) {
    if (file.size > maxFileSize) {
      const maximumSizeMb = Math.floor(maxFileSize / megabyte);
      throw new AppError(400, "VALIDATION_ERROR", `Each photo must be ${maximumSizeMb} MB or smaller.`, {
        photos: `Each photo must be ${maximumSizeMb} MB or smaller.`
      });
    }

    const detectedType = await fileTypeFromBuffer(file.buffer);
    const extension = detectedType && allowedTypes.get(detectedType.mime);
    if (!extension) {
      throw new AppError(400, "VALIDATION_ERROR", "Photos must be JPG or PNG images.", {
        photos: "Choose JPG or PNG images only."
      });
    }

    validatedFiles.push({
      ...file,
      detectedMimeType: detectedType.mime,
      detectedExtension: extension
    });
  }

  return validatedFiles;
}

function mapUploadError(error) {
  if (error.code === "LIMIT_FILE_SIZE") {
    return new AppError(400, "VALIDATION_ERROR", `Each photo must be ${config.maxUploadMb} MB or smaller.`, {
      photos: `Each photo must be ${config.maxUploadMb} MB or smaller.`
    });
  }
  if (error.code === "LIMIT_FILE_COUNT" || error.code === "LIMIT_UNEXPECTED_FILE") {
    return new AppError(400, "VALIDATION_ERROR", "Attach no more than 5 photos.", {
      photos: "Choose up to 5 photos."
    });
  }
  if (error.code === "LIMIT_FIELD_COUNT" || error.code === "LIMIT_PART_COUNT") {
    return new AppError(400, "VALIDATION_ERROR", "The upload contains too many fields.", {
      photos: "Remove extra form fields and try again."
    });
  }
  return error;
}

function uploadPhotos(req, res, next) {
  upload.array("photos", maximumPhotos)(req, res, (error) => {
    if (error) {
      return next(mapUploadError(error));
    }

    getSystemSettings(req.user.dormId)
      .then((settings) => validatePhotoFiles(req.files || [], {
        maxPhotos: settings.photoMaxCount,
        maxFileSize: settings.photoMaxSizeMb * megabyte
      }))
      .then((files) => {
        req.validatedPhotos = files;
        return next();
      })
      .catch(next);
  });
}

module.exports = {
  maximumFileSize,
  maximumPhotos,
  uploadPhotos,
  validatePhotoFiles
};
