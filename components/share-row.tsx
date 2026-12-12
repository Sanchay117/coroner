"use client";

import { useState } from "react";

export function ShareRow({ path, text }: { path: string; text: string }) {
  const [copied, setCopied] = useState(false);
  const fullUrl = () => `${window.location.origin}${path}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(fullUrl());
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      window.prompt("Copy this link", fullUrl());
    }
  }

  function post() {
    const intent = `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(fullUrl())}`;
    window.open(intent, "_blank", "noopener,noreferrer");
  }

  return (
    <div className="flex flex-wrap gap-3">
      <button type="button" className="btn btn-line" onClick={copy}>
        {copied ? "Link copied" : "Copy link to this certificate"}
      </button>
      <button type="button" className="btn btn-line" onClick={post}>
        Post it on X
      </button>
    </div>
  );
}
