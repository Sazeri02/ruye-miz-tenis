// Only the first matching colour-only allocation fails. A divisor of
// four selects the glare buffers, one selects a full-frame history.
export function rejectColorOnce(divisor = 1) {
  const api = WebGL2RenderingContext.prototype;
  const check = api.checkFramebufferStatus;
  let rejected = false;
  api.checkFramebufferStatus = function(target) {
    if (!rejected && this.getParameter(this.FRAMEBUFFER_BINDING)) {
      const viewport = this.getParameter(this.VIEWPORT);
      const type = slot => this.getFramebufferAttachmentParameter(
        target, slot, this.FRAMEBUFFER_ATTACHMENT_OBJECT_TYPE);
      if (viewport[2] === Math.ceil(this.drawingBufferWidth / divisor) &&
          viewport[3] === Math.ceil(this.drawingBufferHeight / divisor) &&
          type(this.COLOR_ATTACHMENT0) === this.TEXTURE && type(this.DEPTH_ATTACHMENT) === this.NONE) {
        rejected = true;
        this.canvas.dataset.colorRejection = String(this.drawingBufferWidth * this.drawingBufferHeight);
        return this.FRAMEBUFFER_UNSUPPORTED;
      }
    }
    return check.call(this, target);
  };
}
