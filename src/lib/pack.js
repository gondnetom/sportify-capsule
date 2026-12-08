export function packMarkup(pack, { hint = '' } = {}) {
  return `
    <div class="pk" style="--pc:${pack.color}">
      <div class="pk-body">
        <div class="pk-art">
          <span class="pk-brand">Sportify 캡슐 가챠</span>
          <i class="pk-mark"><span>♪</span></i>
          <b class="pk-name">${pack.name}</b>
          <small class="pk-sub">SPORTIFY CARD PACK</small>
        </div>
      </div>
      <div class="pk-top"><span>${hint}</span></div>
      <div class="pk-shine"></div>
      <div class="pk-seam"></div>
      <div class="pk-cut"><i></i></div>
      <div class="pk-leak"></div>
    </div>`;
}
