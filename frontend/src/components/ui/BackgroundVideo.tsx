"use client";

import { useEffect, useRef } from "react";

const VIDEO_URL =
  "https://res.cloudinary.com/p4qoflmx/video/upload/q_auto:best/v1797838596/hpeuwz6gdz8pritqeuau.mp4";

export default function BackgroundVideo() {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = true;
    const play = () => {
      void video.play().catch(() => undefined);
    };
    if (video.readyState >= 2) play();
    video.addEventListener("loadeddata", play);
    video.addEventListener("canplay", play);
    return () => {
      video.removeEventListener("loadeddata", play);
      video.removeEventListener("canplay", play);
    };
  }, []);

  return (
    <div className="app-bg" aria-hidden="true">
      <video
        ref={videoRef}
        className="app-bg-video"
        src={VIDEO_URL}
        autoPlay
        loop
        muted
        playsInline
        preload="auto"
      />
      <div className="app-bg-overlay" />
    </div>
  );
}
