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

const screening = document.querySelector(".screening");
const player = screening.querySelector(".screen-video");
const choices = screening.querySelectorAll("[data-project]");

function screenProject(id) {
  const project = document.getElementById(id);
  const clip = project.querySelector("video");
  if (clip.paused === false) clip.pause();
  player.poster = clip.poster;
  player.src = clip.currentSrc || clip.src;
  const title = project.querySelector("h3").textContent;
  player.setAttribute("aria-label", title + " · 宣传片节选");
  screening.querySelector("h2").textContent = title + " · 宣传片节选";
  choices.forEach(button => button.setAttribute("aria-pressed", String(button.dataset.project === id)));
  player.play().catch(() => { /* Native play is available when autoplay is blocked. */ });
}

document.querySelector("[data-screening]").addEventListener("click", event => {
  if (typeof screening.showModal !== "function") return;
  event.preventDefault();
  document.querySelectorAll(".gallery video").forEach(clip => clip.pause());
  screening.showModal();
  screenProject("mist");
});
choices.forEach(button => button.addEventListener("click", () => screenProject(button.dataset.project)));
screening.addEventListener("close", () => {
  player.pause();
  player.removeAttribute("src");
  player.load();
});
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
