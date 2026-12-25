// The test files of one worker share a browser profile, and the app reads the
// saved theme when it loads. Without this, a file that runs after one that
// switches themes starts in the last theme, which can put a "!" in its badges.
localStorage.clear();
