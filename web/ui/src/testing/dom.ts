// happy-dom no implementa por completo el elemento <dialog> modal: se simula lo imprescindible.
export function simularDialogo(): void {
  const d = HTMLDialogElement.prototype as HTMLDialogElement & { open: boolean };
  if (!d.showModal) {
    d.showModal = function (this: HTMLDialogElement) {
      this.setAttribute("open", "");
    };
    d.close = function (this: HTMLDialogElement) {
      this.removeAttribute("open");
    };
  }
}
