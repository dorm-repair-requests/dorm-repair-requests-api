function requestCode(id) {
  return `DF-${String(id).padStart(4, "0")}`;
}

module.exports = { requestCode };
