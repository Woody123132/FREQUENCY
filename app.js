import { mountProductStory } from "./product-story.js";

mountProductStory(document.querySelector("#f01-story"));

const finishes = {
  titanium: "Titanium Silver",
  obsidian: "Obsidian Black",
  arctic: "Arctic White"
};
const materials = {
  metal: ["Алюминий", "Радиальный рисунок шлифовки расходится от центра чашки. Свет скользит по нему, когда вы поворачиваете голову."],
  weave: ["Ткань", "Плотное плетение тянется вдоль оголовья. Вблизи видны отдельные нити и мягкая кромка в месте сгиба."],
  leather: ["Кожа", "Кожа огибает край амбушюры. Небольшие складки на внутренней стороне дают подушке сжиматься при посадке."]
};
const reduced = matchMedia("(prefers-reduced-motion: reduce)");

const specs = document.querySelector(".spec-list");
if (matchMedia("(hover: hover) and (pointer: fine)").matches) {
  specs?.addEventListener("pointermove", event => {
    if (reduced.matches || event.pointerType !== "mouse") return;
    const cell = event.target.closest(".spec-cell");
    if (!cell) return;
    const rect = cell.getBoundingClientRect();
    cell.style.setProperty("--light-x", ((event.clientX - rect.left) / rect.width * 100).toFixed(1) + "%");
    cell.style.setProperty("--light-y", ((event.clientY - rect.top) / rect.height * 100).toFixed(1) + "%");
  }, {passive:true});
}

// Keep keyboard focus in view when Tab skips a tall scroll-driven scene.
document.addEventListener("focusin", event => {
  const control = event.target;
  if (!control.matches(":is(a,button,input):focus-visible") || !control.closest("main, footer")) return;
  requestAnimationFrame(() => {
    if (control !== document.activeElement) return;
    const bounds = control.getBoundingClientRect();
    const header = document.querySelector(".site-header").getBoundingClientRect();
    if (bounds.top < header.bottom || bounds.bottom > innerHeight) {
      const centre = (innerHeight + header.bottom) / 2;
      window.scrollBy({top: bounds.top + bounds.height / 2 - centre, behavior: "instant"});
    }
  });
});

function bindImageChoice({attribute, image, select, update}) {
  const buttons = [...document.querySelectorAll("[" + attribute + "]")];
  let version = 0;
  for (const button of buttons) {
    button.addEventListener("click", async () => {
      const request = ++version;
      const name = button.getAttribute(attribute);
      const preload = new Image();
      const width = attribute === "data-finish" ? 960 : 1000;
      preload.sizes = image.sizes;
      preload.srcset = "./media/small/" + name + ".webp 640w, ./media/" + name + ".webp " + width + "w";
      preload.src = "./media/" + name + ".webp";
      try { await preload.decode(); } catch { return; }
      if (request !== version) return;
      image.srcset = preload.srcset;
      image.src = preload.src;
      image.alt = select(name);
      if (!reduced.matches) image.animate([{opacity:.55},{opacity:1}], {duration:320,easing:"ease-out"});
      update(name);
      buttons.forEach(option => option.setAttribute("aria-pressed", String(option === button)));
    });
  }
}
let finish = "titanium";
bindImageChoice({
  attribute:"data-finish", image:document.querySelector("#finish-image"),
  select:key => "F01 в отделке " + finishes[key],
  update:key => {
    finish = key;
    document.querySelector("#finishes").dataset.colour = key;
    document.querySelector("#finish-name").textContent = finishes[key];
  }
});
bindImageChoice({
  attribute:"data-material", image:document.querySelector("#material-image"),
  select:key => "Материал F01 крупным планом — " + materials[key][0],
  update:key => { document.querySelector("#material-info").textContent = materials[key][1]; }
});

const menuButton = document.querySelector(".menu-key");
const nav = document.querySelector("#navigation");
function setMenu(open) {
  nav.classList.toggle("open", open);
  document.body.classList.toggle("menu-open", open);
  menuButton.setAttribute("aria-expanded", String(open));
  menuButton.setAttribute("aria-label", open ? "Закрыть меню" : "Открыть меню");
}
menuButton.addEventListener("click", () => {
  const open = !nav.classList.contains("open");
  setMenu(open);
  if (open) nav.querySelector("a").focus();
});
nav.addEventListener("click", event => {
  const link = event.target.closest("a");
  if (!link || !nav.classList.contains("open")) return;
  setMenu(false);
  const target = document.querySelector(link.hash);
  target.tabIndex = -1;
  target.focus({preventScroll:true});
});
document.querySelectorAll(".header-inner > a").forEach(link => link.addEventListener("click", () => setMenu(false)));
document.addEventListener("keydown", event => {
  if (!nav.classList.contains("open")) return;
  if (event.key === "Escape") { setMenu(false); menuButton.focus(); }
  if (event.key === "Tab") {
    const first = nav.querySelector("a");
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); menuButton.focus(); }
    if (!event.shiftKey && document.activeElement === menuButton) { event.preventDefault(); first.focus(); }
  }
});
matchMedia("(min-width:1024px)").addEventListener("change", () => setMenu(false));

const dialog = document.querySelector("#order");
const orderStatus = dialog.querySelector(".order-status");
const save = dialog.querySelector("#confirm-order");
let opener;
for (const button of document.querySelectorAll("[data-order]")) {
  button.addEventListener("click", () => {
    opener = button;
    dialog.querySelector(".order-finish").textContent = "F01 / " + finishes[finish];
    orderStatus.textContent = "";
    dialog.showModal();
  });
}
dialog.querySelector(".dialog-close").addEventListener("click", () => dialog.close());
dialog.addEventListener("close", () => {
  if (document.activeElement === document.body) opener?.focus({preventScroll:true});
});
dialog.addEventListener("click", event => {
  const r = dialog.getBoundingClientRect();
  if (event.target === dialog && (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom)) dialog.close();
});
save.addEventListener("click", async () => {
  const selectedFinish = finish;
  save.disabled = true;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 1200;
    canvas.height = 1400;
    const drawing = canvas.getContext("2d");
    const product = new Image();
    product.src = "./media/" + selectedFinish + ".webp";
    await product.decode();
    drawing.fillStyle = "#eeede8";
    drawing.fillRect(0,0,1200,1400);
    const scale = Math.min(1080/product.width, 930/product.height);
    drawing.drawImage(product,(1200-product.width*scale)/2,170+(930-product.height*scale)/2,product.width*scale,product.height*scale);
    drawing.fillStyle = "#20211e";
    drawing.font = 'bold 52px "Host Grotesk",sans-serif';
    drawing.fillText("FREQUENCY",62,99);
    drawing.font = '32px monospace';
    drawing.fillText("F01",1070,98);
    drawing.fillRect(62,1150,1076,2);
    drawing.font = '76px "Host Grotesk",sans-serif';
    drawing.fillText(finishes[selectedFinish],62,1253);
    drawing.font = '26px sans-serif';
    drawing.fillText("Портфолио-концепт HALO Studio",65,1330);
    const blob = await new Promise(resolve => canvas.toBlob(resolve,"image/png"));
    if (!blob) throw new Error("Export failed");
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url; link.download = "FREQUENCY-F01-" + selectedFinish + ".png";
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    orderStatus.textContent = "Карточка готова к скачиванию в формате PNG.";
  } catch {
    orderStatus.textContent = "Не удалось создать файл. Попробуйте сохранить ещё раз.";
  } finally { save.disabled = false; }
});

const engineering = document.querySelector("#engineering");
if (engineering && "WebGL2RenderingContext" in window) {
  const view = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    view.disconnect();
    import("./engineering.js").then(({mountEngineering}) => mountEngineering(engineering)).catch(error => {
      console.warn("F01 3D scene unavailable",error);
    });
  }, {rootMargin:"360px"});
  view.observe(engineering);
}
