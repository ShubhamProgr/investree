"use client";

const IMAGE_BASE =
  "https://res.cloudinary.com/p4qoflmx/image/upload/q_auto:good,f_auto/v1797913204/ko5phrxg0ge232phwp8z.jpg";

function imageUrl(width: number) {
  return IMAGE_BASE.replace("/upload/", `/upload/w_${width}/`);
}

export default function BackgroundImage() {
  return (
    <div className="app-bg" aria-hidden="true">
      <img
        className="app-bg-image"
        src={imageUrl(1600)}
        srcSet={`${imageUrl(1200)} 1200w, ${imageUrl(1600)} 1600w, ${imageUrl(2000)} 2000w`}
        sizes="100vw"
        alt=""
        decoding="async"
        fetchPriority="low"
        draggable={false}
      />
      <div className="app-bg-overlay" />
    </div>
  );
}
