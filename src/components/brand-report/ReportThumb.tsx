'use client';

import { useEffect, useRef, useState } from 'react';

export default function ReportThumb({
  name,
  url,
  accent,
}: {
  name: string;
  url: string | null;
  accent: string;
}) {
  const [failed, setFailed] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);
  useEffect(() => {
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth === 0) setFailed(true);
  }, [url]);
  if (url && !failed) {
    return (
      <img
        ref={imgRef}
        src={url}
        alt=""
        referrerPolicy="no-referrer"
        className="h-10 w-10 shrink-0 rounded-md object-cover"
        onError={() => setFailed(true)}
      />
    );
  }
  return (
    <div
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-xs"
      style={{ background: `${accent}33`, color: accent }}
    >
      {name.slice(0, 2).toUpperCase()}
    </div>
  );
}
