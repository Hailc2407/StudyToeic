/* Runs before first paint: theme (shared with English Room) and frame guard. */
(function () {
  if (window.top !== window.self) document.documentElement.style.display = "none";
  var t = null;
  try { t = localStorage.getItem("theme"); } catch (e) {}
  if (t !== "light" && t !== "dark") t = window.matchMedia && matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  document.documentElement.dataset.theme = t;
})();
