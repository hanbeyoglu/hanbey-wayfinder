/**
 * Görünüm paneli: harita OrbitControls’a gesture sızmasını keser,
 * yeniden açılışta gövdeyi üste alır.
 */
export function bindViewPanelBehavior(panel: HTMLDetailsElement): () => void {
  const body = panel.querySelector<HTMLElement>('.view-panel__body');

  const stopPropagation = (event: Event): void => {
    event.stopPropagation();
  };

  const onToggle = (): void => {
    if (panel.open && body) body.scrollTop = 0;
  };

  panel.addEventListener('wheel', stopPropagation, { passive: true });
  panel.addEventListener('touchmove', stopPropagation, { passive: true });
  panel.addEventListener('pointerdown', stopPropagation);
  panel.addEventListener('pointermove', stopPropagation);
  panel.addEventListener('toggle', onToggle);

  return () => {
    panel.removeEventListener('wheel', stopPropagation);
    panel.removeEventListener('touchmove', stopPropagation);
    panel.removeEventListener('pointerdown', stopPropagation);
    panel.removeEventListener('pointermove', stopPropagation);
    panel.removeEventListener('toggle', onToggle);
  };
}
