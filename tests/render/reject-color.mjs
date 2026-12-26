// Reject only the first full-size, colour-only history allocation. Shadow,
// depth, multisample and quarter-resolution targets are unaffected.
export function rejectColorOnce() {
  const api = WebGL2RenderingContext.prototype;
  const check = api.checkFramebufferStatus;
  let rejected = false;
  api.checkFramebufferStatus = function(target) {
    if (!rejected && this.getParameter(this.FRAMEBUFFER_BINDING)) {
      const viewport = this.getParameter(this.VIEWPORT);
      const type = slot => this.getFramebufferAttachmentParameter(
        target, slot, this.FRAMEBUFFER_ATTACHMENT_OBJECT_TYPE);
      if (viewport[2] === this.drawingBufferWidth && viewport[3] === this.drawingBufferHeight &&
          type(this.COLOR_ATTACHMENT0) === this.TEXTURE && type(this.DEPTH_ATTACHMENT) === this.NONE) {
        rejected = true;
        this.canvas.dataset.colorRejection = String(this.drawingBufferWidth * this.drawingBufferHeight);
        return this.FRAMEBUFFER_UNSUPPORTED;
      }
    }
    return check.call(this, target);
  };
}
