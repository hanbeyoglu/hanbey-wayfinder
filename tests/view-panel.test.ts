import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { bindViewPanelBehavior } from '../demo/view-panel-behavior';

const css = readFileSync(
  resolve(dirname(fileURLToPath(import.meta.url)), '../demo/style.css'),
  'utf8'
);

describe('view panel scrollability', () => {
  it('keeps panel within viewport and scrolls body', () => {
    expect(css).toMatch(/\.view-panel\s*\{[\s\S]*?max-height:/);
    expect(css).toMatch(/overflow:\s*hidden/);
    expect(css).toMatch(/overscroll-behavior:\s*contain/);
    expect(css).toMatch(/\.view-panel__body\s*\{[\s\S]*?overflow-y:\s*auto/);
    expect(css).toMatch(/\.view-panel__body\s*\{[\s\S]*?overscroll-behavior:\s*contain/);
    expect(css).toMatch(/safe-area-inset-top/);
    expect(css).toMatch(/safe-area-inset-bottom/);
    expect(css).toMatch(/100dvh/);
  });

  it('stops wheel/touch/pointer from bubbling and resets scroll on reopen', () => {
    document.body.innerHTML = `
      <details class="view-panel">
        <summary>Görünüm</summary>
        <div class="view-panel__body" style="height:40px;overflow:auto">
          <button type="button" id="ctrl-a">A</button>
          <select id="ctrl-b"><option>1</option></select>
          <div style="height:200px"></div>
        </div>
      </details>
    `;
    const panel = document.querySelector<HTMLDetailsElement>('.view-panel')!;
    const body = panel.querySelector<HTMLElement>('.view-panel__body')!;
    const unbind = bindViewPanelBehavior(panel);

    let bubbled = 0;
    document.addEventListener('wheel', () => {
      bubbled += 1;
    });
    document.addEventListener('touchmove', () => {
      bubbled += 1;
    });
    document.addEventListener('pointerdown', () => {
      bubbled += 1;
    });

    panel.dispatchEvent(new WheelEvent('wheel', { bubbles: true }));
    panel.dispatchEvent(new Event('touchmove', { bubbles: true }));
    panel.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(bubbled).toBe(0);

    body.scrollTop = 80;
    panel.open = true;
    panel.dispatchEvent(new Event('toggle'));
    expect(body.scrollTop).toBe(0);

    const controls = [...panel.querySelectorAll<HTMLElement>('button, select, input, textarea')];
    expect(controls.length).toBeGreaterThanOrEqual(2);
    for (const control of controls) {
      expect(control.tabIndex).toBeGreaterThanOrEqual(0);
      expect(control.hasAttribute('disabled')).toBe(false);
    }

    unbind();
  });
});
