function smooth(from, to, value) {
  const amount = Math.max(0, Math.min(1, (value - from) / (to - from)));
  return amount * amount * (3 - 2 * amount);
}

export function mountProductStory(section) {
  const { gsap, ScrollTrigger } = window;
  if (!section || !gsap || !ScrollTrigger) return;
  gsap.registerPlugin(ScrollTrigger);
  const stage = section.querySelector(".story-stage");
  const heroCopy = section.querySelector(".hero-copy");
  const heroFoot = section.querySelector(".hero-foot");
  const controls = section.querySelector(".story-controls");
  const chapters = [...section.querySelectorAll(".story-chapter")];
  const links = [...section.querySelectorAll(".story-nav a")];
  const overview = section.querySelector("#overview");
  const anchors = [overview, ...chapters.map(chapter => chapter.querySelector(".story-stop"))];
  const anchorParents = anchors.map(anchor => anchor.parentElement);
  const copies = chapters.map(chapter => chapter.querySelector(".story-copy"));
  const mode = gsap.matchMedia();

  mode.add("(prefers-reduced-motion: no-preference) and (min-height: 570px)", () => {
    let active = true;
    let selected = -1;
    let model;
    const state = { progress:0 };
    section.classList.add("is-scroll-story");
    anchors.forEach((anchor, index) => {
      anchor.className = "story-anchor";
      anchor.style.setProperty("--chapter", Math.max(1, index) / chapters.length);
      section.prepend(anchor);
    });

    function render() {
      const { progress } = state;
      const time = progress * chapters.length;
      const next = Math.round(time) - 1;
      if (next !== selected) {
        selected = next;
        links.forEach((link, index) => {
          if (selected === index) link.setAttribute("aria-current", "step");
          else link.removeAttribute("aria-current");
          copies[index].classList.toggle("is-current", index === selected);
        });
      }

      chapters.forEach((chapter, index) => {
        const offset = time - index - 1;
        const opacity = 1 - smooth(.16, .56, Math.abs(offset));
        chapter.style.setProperty("--shot-opacity", opacity);
        chapter.style.setProperty("--shot-y", Math.max(-1, Math.min(1, -offset)) * 30 + "px");
      });
      const introFade = smooth(.12, .57, time);
      const footFade = smooth(.07, .43, time);
      const controlsOpacity = smooth(.48, .85, time);
      const flewIn = smooth(.15, .95, time);
      heroCopy.inert = introFade > .62;
      heroFoot.inert = footFade > .62;
      controls.inert = controlsOpacity < .5;
      stage.style.setProperty("--hero-opacity", 1 - introFade);
      stage.style.setProperty("--hero-foot-opacity", 1 - footFade);
      stage.style.setProperty("--hero-y", -34 * introFade + "px");
      stage.style.setProperty("--hero-image-scale", .45 + .62 * flewIn);
      stage.style.setProperty("--hero-flight-left", 1 - flewIn);
      stage.style.setProperty("--story-alpine", 1 - smooth(.08, 1.18, time));
      stage.style.setProperty("--story-controls-opacity", controlsOpacity);
      stage.style.setProperty("--story-mask-start", 100 - 40 * flewIn + "%");
      stage.style.setProperty("--story-mask-end", 116 - 40 * flewIn + "%");
      stage.style.setProperty("--story-progress", progress);
      stage.style.setProperty("--story-tone", smooth(0, 1, progress) * .8);
      model?.draw(progress);
    }

    function loadModel() {
      if (!("WebGL2RenderingContext" in window)) return;
      import("./story-model.js").then(({ mountStoryModel }) => {
        if (active) model = mountStoryModel(section, () => state.progress);
      }).catch(error => console.warn("F01 overview uses its still images", error));
    }

    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      loadModel();
    }, { rootMargin:"320px" });
    observer.observe(section);

    const tween = gsap.to(state, {
      progress:1,
      ease:"none",
      onUpdate:render,
      scrollTrigger:{
        trigger:section,
        start:() => "top " + getComputedStyle(stage).top,
        end:() => "+=" + (section.offsetHeight - stage.offsetHeight),
        scrub:.32,
        invalidateOnRefresh:true
      }
    });
    render();

    return () => {
      active = false;
      observer.disconnect();
      tween.scrollTrigger?.kill();
      model?.dispose();
      section.classList.remove("is-scroll-story");
      heroCopy.inert = heroFoot.inert = controls.inert = false;
      anchors.forEach((anchor, index) => {
        anchor.className = "story-stop";
        anchorParents[index].prepend(anchor);
      });
    };
  });
}
