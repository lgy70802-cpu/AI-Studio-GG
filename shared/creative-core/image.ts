export const masks = ['rectangle', 'rounded', 'circle', 'ellipse'] as const;
export const fits = ['contain', 'cover', 'stretch'] as const;
export interface ImageStyle {
  mask: (typeof masks)[number];
  fit: (typeof fits)[number];
  zoom: number;
  x: number;
  y: number;
}
export const defaultImageStyle: ImageStyle = {
  mask: 'rectangle',
  fit: 'contain',
  zoom: 1,
  x: 0,
  y: 0,
};

export function normalizeImageStyle(style: ImageStyle): ImageStyle {
  if (
    !style ||
    !masks.includes(style.mask) ||
    !fits.includes(style.fit) ||
    !Number.isFinite(style.zoom) ||
    style.zoom < 1 ||
    style.zoom > 4 ||
    [style.x, style.y].some(
      (value) => !Number.isFinite(value) || Math.abs(value) > 1,
    )
  )
    throw Error('图片裁剪或蒙版参数无效。');
  return {
    mask: style.mask,
    fit: style.fit,
    zoom: style.zoom,
    x: style.x,
    y: style.y,
  };
}

export function paintImage(
  ctx: CanvasRenderingContext2D,
  image: ImageBitmap,
  width: number,
  height: number,
  style = defaultImageStyle,
) {
  const ratio =
    style.fit === 'cover'
      ? Math.max(width / image.width, height / image.height)
      : Math.min(width / image.width, height / image.height);
  const w =
    (style.fit === 'stretch' ? width : image.width * ratio) * style.zoom;
  const h =
    (style.fit === 'stretch' ? height : image.height * ratio) * style.zoom;
  ctx.save();
  ctx.beginPath();
  if (style.mask === 'circle')
    ctx.arc(width / 2, height / 2, Math.min(width, height) / 2, 0, Math.PI * 2);
  else if (style.mask === 'ellipse')
    ctx.ellipse(
      width / 2,
      height / 2,
      width / 2,
      height / 2,
      0,
      0,
      Math.PI * 2,
    );
  else if (style.mask === 'rounded')
    ctx.roundRect(0, 0, width, height, Math.min(width, height) / 8);
  else ctx.rect(0, 0, width, height);
  ctx.clip();
  ctx.drawImage(
    image,
    (width - w) / 2 + (Math.abs(w - width) * style.x) / 2,
    (height - h) / 2 + (Math.abs(h - height) * style.y) / 2,
    w,
    h,
  );
  ctx.restore();
}
