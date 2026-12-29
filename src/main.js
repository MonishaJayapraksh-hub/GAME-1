/**
 * Application entry point.
 */
window.addEventListener("DOMContentLoaded", () => {
  const canvas = document.getElementById("game-canvas");
  if (!canvas) {
    console.error("Fjord Manometer: #game-canvas element not found.");
    return;
  }

  const game = new window.FjordManometer.FjordManometerGame(canvas);
  window.FjordManometer.instance = game;
  game.boot();
});
