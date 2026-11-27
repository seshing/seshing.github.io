const requestedSlide = Number(new URLSearchParams(location.search).get('slide'));
if (Number.isInteger(requestedSlide) && requestedSlide > 0) {
  const selected = document.querySelector(
    `[aria-labelledby="selected-slides"] [data-gallery-index="${requestedSlide}"]`,
  );
  if (selected) {
    selected.closest('.gallery-album').querySelector('.gallery-sheet--cover').classList.remove('gallery-sheet--cover');
    selected.classList.add('gallery-sheet--cover');
    selected.setAttribute('aria-current', 'true');
  }
}

const lightbox = document.querySelector('[data-gallery-lightbox]');
if (lightbox) {
  const image = lightbox.querySelector('img');
  const caption = lightbox.querySelector('figcaption');
  lightbox.querySelector('[data-gallery-close]').addEventListener('click', () => lightbox.close());
  lightbox.addEventListener('click', (event) => {
    if (event.target === lightbox) lightbox.close();
  });
  document.addEventListener('click', (event) => {
    const link = event.target.closest('[data-gallery-enlarge]');
    if (!link || event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    image.src = link.href;
    image.alt = link.querySelector('img').alt;
    caption.textContent = image.alt;
    lightbox.showModal();
  });
}
