(() => {
  const engineering = document.querySelector('#engineering');
  if (!engineering) return;

  const partDescriptions = {
    pad: 'Мягкое кольцо повторяет контур вокруг уха. Плотная посадка приглушает внешние звуки.',
    driver: 'Медная катушка движется в магнитном поле. Вместе с ней колеблется мембрана, превращая сигнал в звук.',
    board: 'Процессор на плате обрабатывает сигнал с микрофонов и рассчитывает противофазу для шумоподавления.',
    shell: 'Алюминиевая чашка удерживает детали на одной оси и защищает тонкие элементы внутри.'
  };
  const diagram = engineering.querySelector('.fq-explosion');
  const detail = engineering.querySelector('.fq-detail');
  const picker = engineering.querySelector('.fq-part-picker');
  function inspectPart(input) {
    const part = input.value;
    if (!Object.hasOwn(partDescriptions, part)) return;
    if (diagram.dataset.component !== part) {
      diagram.dataset.component = part;
      detail.textContent = partDescriptions[part];
    }
    diagram.dataset.inspect = part;
    diagram.dispatchEvent(new Event('partinspect'));
  }
  picker.addEventListener('change', event => inspectPart(event.target));
  // A checked radio still opens the model when it is activated again.
  picker.addEventListener('click', event => {
    if (event.target.matches('input:checked') && event.target.value === diagram.dataset.component) {
      inspectPart(event.target);
    }
  });
})();
