"use client";

// Share a link: the system share sheet on phones (Web Share API); on desktop, copy the link and,
// when the page has a preview image, offer it as a download.
import { useState } from "react";
import { btn } from "@/components/ui";

interface Props {
  url: string;
  title?: string;
  /** The page's preview image (opengraph-image), offered as a download on desktop. */
  imageUrl?: string;
  label?: string;
}

export function ShareButton({ url, title, imageUrl, label = "Share" }: Props) {
  const [copied, setCopied] = useState(false);
  const share = async () => {
    if (navigator.share && matchMedia("(pointer: coarse)").matches) {
      await navigator.share({ url, title }).catch(() => undefined);
      return;
    }
    await navigator.clipboard?.writeText(url).catch(() => undefined);
    setCopied(true);
  };
  return (
    <span className="inline-flex flex-wrap items-center justify-center gap-2">
      <button onClick={share} className={btn("secondary", "sm")} data-testid="share-link">
        {copied ? "Link copied" : label}
      </button>
      {imageUrl && (
        <a href={imageUrl} download="virtualcubeleague-result.png" className={btn("ghost", "sm")} data-testid="share-image">
          Download image
        </a>
      )}
    </span>
  );
}
