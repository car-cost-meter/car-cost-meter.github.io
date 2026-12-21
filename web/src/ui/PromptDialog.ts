import { I18n } from '../core/I18n.js';
import { bindOverlayClose } from './overlayClose.js';
import { escapeHtml } from './format.js';

export class PromptDialog {
  /**
   * Modal asking for one line of text. Resolves with the trimmed text, or
   * undefined when cancelled. The confirm button stays disabled while the
   * text is blank.
   */
  static ask(
    title: string, label: string, initial = '', confirmLabel: string = I18n.t('common.save'),
    container: HTMLElement = document.body
  ): Promise<string | undefined> {
    return new Promise((resolve) => {
      const overlay = document.createElement('div');
      overlay.className = 'modal-overlay';
      overlay.innerHTML = `
        <div class="modal-content" style="max-width: 420px;">
          <h3 style="margin-top: 0;">${escapeHtml(title)}</h3>
          <div class="form-group">
            <label for="prompt-input">${escapeHtml(label)}</label>
            <input id="prompt-input" class="form-control" type="text" value="${escapeHtml(initial)}" />
          </div>
          <div class="modal-actions">
            <div class="modal-actions-left"></div>
            <div class="modal-actions-right">
              <button type="button" class="btn-secondary" id="prompt-cancel">${I18n.t('common.cancel')}</button>
              <button type="button" class="btn-primary" id="prompt-ok" disabled>${escapeHtml(confirmLabel)}</button>
            </div>
          </div>
        </div>`;
      container.appendChild(overlay);

      const input = overlay.querySelector<HTMLInputElement>('#prompt-input')!;
      const ok = overlay.querySelector<HTMLButtonElement>('#prompt-ok')!;
      const refresh = (): void => { ok.disabled = input.value.trim() === ''; };
      const finish = (value: string | undefined): void => {
        document.removeEventListener('keydown', onKey);
        overlay.remove();
        resolve(value);
      };
      const confirm = (): void => { if (!ok.disabled) finish(input.value.trim()); };
      const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape') finish(undefined); };

      document.addEventListener('keydown', onKey);
      input.addEventListener('input', refresh);
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') confirm(); });
      ok.addEventListener('click', confirm);
      overlay.querySelector('#prompt-cancel')!.addEventListener('click', () => finish(undefined));
      bindOverlayClose(overlay, () => finish(undefined));
      refresh();
      input.focus();
      input.select();
    });
  }
}
