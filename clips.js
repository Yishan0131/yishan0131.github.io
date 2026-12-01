// The static host serves whole files even for Range requests. A local Blob gives
// the browser's native timeline random access to these short portfolio clips.
async function prepareClip(video) {
  try {
    const response = await fetch(video.currentSrc || video.src);
    if (!response.ok) return;
    const media = await response.blob();
    const position = video.currentTime;
    const resume = !video.paused && !video.ended;
    video.addEventListener("loadedmetadata", () => {
      if (position > 0) video.currentTime = Math.min(position, video.duration);
      if (resume) video.play().catch(() => {});
    }, { once: true });
    video.preload = "metadata";
    video.src = URL.createObjectURL(media);
  } catch {
    // Network failures leave the original MP4 available in the native player.
  }
}

if (location.protocol !== "file:") {
  const videos = document.querySelectorAll(".gallery video");
  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          observer.unobserve(entry.target);
          prepareClip(entry.target);
        }
      }
    }, { rootMargin: "400px" });
    videos.forEach(video => observer.observe(video));
  } else {
    videos.forEach(prepareClip);
  }
}

for (const preview of document.querySelectorAll("[data-video-src]")) {
  preview.addEventListener("click", () => {
    const video = document.createElement("video");
    video.controls = true;
    video.playsInline = true;
    video.poster = preview.querySelector("img").src;
    video.setAttribute("aria-label", preview.dataset.videoLabel);
    video.src = preview.dataset.videoSrc;
    preview.replaceWith(video);
    video.focus({ preventScroll: true });
    video.play().catch(() => { /* Native controls allow retrying playback. */ });
  }, { once: true });
}

for (const button of document.querySelectorAll("[data-clip]")) {
  const video = document.getElementById(button.dataset.clip);
  const label = button.firstChild;
  const icon = button.querySelector("span");
  const update = () => {
    const playing = !video.paused && !video.ended;
    label.textContent = playing ? "暂停播放" : "播放片段";
    icon.textContent = playing ? " Ⅱ" : " ▷";
  };
  button.addEventListener("click", () => {
    if (video.paused) video.play().catch(() => video.focus());
    else video.pause();
  });
  for (const event of ["play", "pause", "ended"]) video.addEventListener(event, update);
}

const menu = document.querySelector(".mobile-menu");
menu.querySelector("nav").addEventListener("click", event => {
  if (event.target.closest("a")) menu.open = false;
});
menu.addEventListener("keydown", event => {
  if (event.key === "Escape") {
    menu.open = false;
    menu.querySelector("summary").focus();
  }
});
