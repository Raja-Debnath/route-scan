async function load() {
  const mod = await import("./legacy");
  return mod.default;
}
module.exports = load;
