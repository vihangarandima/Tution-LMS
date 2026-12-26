import test from "node:test";
import assert from "node:assert/strict";
import { embedUrl } from "../lib/video.ts";
test("only known video links become a player", () => {
  const yt = "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0";
  for (const u of ["https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=5", "https://youtu.be/dQw4w9WgXcQ?si=x", "https://youtube.com/live/dQw4w9WgXcQ", "https://m.youtube.com/watch?v=dQw4w9WgXcQ"]) assert.equal(embedUrl(u), yt);
  assert.equal(embedUrl("https://vimeo.com/12345/ab12"), "https://player.vimeo.com/video/12345?h=ab12");
  assert.equal(embedUrl("https://drive.google.com/file/d/1AbCdEfGhIjK/view?usp=sharing"), "https://drive.google.com/file/d/1AbCdEfGhIjK/preview");
  for (const u of ["", "javascript:alert(1)", "http://youtu.be/dQw4w9WgXcQ", "https://evil.com/watch?v=dQw4w9WgXcQ", "https://youtube.com/watch?v=bad\"id"]) assert.equal(embedUrl(u), null, u);
});
