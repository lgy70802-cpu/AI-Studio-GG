import React, { useEffect, useState } from 'react';
import { getAuthToken } from '../api/client';

export function ResourceImage({
  src,
  ...props
}: React.ImgHTMLAttributes<HTMLImageElement>) {
  const [image, setImage] = useState('');
  useEffect(() => {
    setImage('');
    if (!src) return;
    const url = new URL(src, location.origin);
    if (
      url.origin !== location.origin ||
      !url.pathname.startsWith('/api/storage/')
    ) {
      setImage(src);
      return;
    }
    const controller = new AbortController();
    let objectUrl = '';
    fetch(url, {
      headers: { Authorization: 'Bearer ' + getAuthToken() },
      signal: controller.signal,
    })
      .then((r) => {
        if (!r.ok) throw new Error();
        return r.blob();
      })
      .then((blob) => {
        if (!controller.signal.aborted) {
          objectUrl = URL.createObjectURL(blob);
          setImage(objectUrl);
        }
      })
      .catch(() => {});
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [src]);
  return image ? <img src={image} {...props} /> : null;
}
