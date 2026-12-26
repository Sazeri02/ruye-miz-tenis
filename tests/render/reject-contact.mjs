// Playwright init script. Reject the first texture-backed depth+color
// framebuffer only. A restored context can then exercise real recovery.
export function rejectContactOnce() {
  if (new URLSearchParams(location.search).get('fault') !== 'no-depth') return;
  const api = WebGL2RenderingContext.prototype;
  const check = api.checkFramebufferStatus;
  let rejected = false;
  api.checkFramebufferStatus = function(target) {
    const isTexture = attachment => this.getFramebufferAttachmentParameter(
      target, attachment, this.FRAMEBUFFER_ATTACHMENT_OBJECT_TYPE) === this.TEXTURE;
    if (!rejected && this.getParameter(this.FRAMEBUFFER_BINDING) &&
        isTexture(this.DEPTH_ATTACHMENT) && isTexture(this.COLOR_ATTACHMENT0)) {
      rejected = true;
      return this.FRAMEBUFFER_UNSUPPORTED;
    }
    return check.call(this, target);
  };
}
