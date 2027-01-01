const assert = require("node:assert/strict");
const { test } = require("node:test");
const {
  maximumFileSize,
  maximumPhotos,
  validatePhotoFiles
} = require("../src/middleware/uploadPhotos");

const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lVQAAAAASUVORK5CYII=",
  "base64"
);

function photo(buffer = png) {
  return {
    buffer,
    size: buffer.length,
    mimetype: "image/png",
    originalname: "photo.png"
  };
}

test("accepts zero photos and up to five verified PNG photos", async () => {
  assert.deepEqual(await validatePhotoFiles([]), []);

  const result = await validatePhotoFiles(Array.from({ length: maximumPhotos }, () => photo()));
  assert.equal(result.length, maximumPhotos);
  assert.equal(result[0].detectedMimeType, "image/png");
  assert.equal(result[0].detectedExtension, "png");
});

test("detects JPEG content even when the submitted MIME type claims PNG", async () => {
  const jpeg = Buffer.from([255, 216, 255, 224, 0, 16, 74, 70, 73, 70, 0, 1]);
  const [result] = await validatePhotoFiles([photo(jpeg)]);
  assert.equal(result.detectedMimeType, "image/jpeg");
  assert.equal(result.detectedExtension, "jpg");
});

test("rejects more than five photos", async () => {
  await assert.rejects(
    validatePhotoFiles(Array.from({ length: maximumPhotos + 1 }, () => photo())),
    (error) => error.code === "VALIDATION_ERROR" && Boolean(error.fields.photos)
  );
});

test("rejects data without a JPG or PNG signature", async () => {
  const invalidImage = photo(Buffer.from("not an image"));
  await assert.rejects(
    validatePhotoFiles([invalidImage]),
    (error) => error.code === "VALIDATION_ERROR" && Boolean(error.fields.photos)
  );
});

test("rejects a photo larger than the configured maximum", async () => {
  const oversizedPhoto = photo(Buffer.alloc(maximumFileSize + 1));
  await assert.rejects(
    validatePhotoFiles([oversizedPhoto]),
    (error) => error.code === "VALIDATION_ERROR" && Boolean(error.fields.photos)
  );
});
