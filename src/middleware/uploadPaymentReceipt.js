const multer = require("multer");
const AppError = require("../utils/AppError");

const maximumReceiptSize = 5 * 1024 * 1024;
const allowedTypes = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"]
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maximumReceiptSize, files: 1, fields: 0, parts: 1 }
});
const signupUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maximumReceiptSize, files: 1, fields: 7, parts: 8 }
});

function mapUploadError(error) {
  if (error.code === "LIMIT_FILE_SIZE") {
    return new AppError(400, "VALIDATION_ERROR", "Payment receipts must be 5 MB or smaller.", {
      receipt: "Choose an image no larger than 5 MB."
    });
  }
  if (error.code === "LIMIT_UNEXPECTED_FILE" || error.code === "LIMIT_FILE_COUNT") {
    return new AppError(400, "VALIDATION_ERROR", "Upload one payment receipt at a time.", {
      receipt: "Choose one receipt image."
    });
  }
  if (error.code === "LIMIT_FIELD_COUNT" || error.code === "LIMIT_PART_COUNT") {
    return new AppError(400, "VALIDATION_ERROR", "The upload contains unexpected form fields.", {
      receipt: "Choose a receipt image without extra fields."
    });
  }
  return error;
}

function validateReceipt(req, next) {
  if (!req.file) {
    return next(new AppError(400, "VALIDATION_ERROR", "Choose a payment receipt.", {
      receipt: "Choose a JPG or PNG image."
    }));
  }

  import("file-type")
    .then(({ fileTypeFromBuffer }) => fileTypeFromBuffer(req.file.buffer))
    .then((detectedType) => {
      const extension = detectedType && allowedTypes.get(detectedType.mime);
      if (!extension) {
        return next(new AppError(400, "VALIDATION_ERROR", "Payment receipts must be JPG or PNG images.", {
          receipt: "Choose a JPG or PNG image."
        }));
      }
      req.validatedReceipt = {
        ...req.file,
        detectedExtension: extension,
        detectedMimeType: detectedType.mime
      };
      return next();
    })
    .catch(next);
}

function createReceiptUploadMiddleware(uploadMiddleware) {
  return (req, res, next) => {
    uploadMiddleware.single("receipt")(req, res, (error) => {
      if (error) {
        return next(mapUploadError(error));
      }
      return validateReceipt(req, next);
    });
  };
}

const uploadPaymentReceipt = createReceiptUploadMiddleware(upload);
const uploadSignupPaymentReceipt = createReceiptUploadMiddleware(signupUpload);

module.exports = {
  maximumReceiptSize,
  uploadPaymentReceipt,
  uploadSignupPaymentReceipt
};
