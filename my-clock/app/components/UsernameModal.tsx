"use client";

import React, { useState } from "react";
import { useAuth } from "@/app/context/AuthContext";

interface UsernameModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const USERNAME_RE = /^[a-zA-Z0-9_-]{3,24}$/;

export function UsernameModal({ isOpen, onClose }: UsernameModalProps) {
  const { createUserProfile } = useAuth();
  const [username, setUsername] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  if (!isOpen) return null;

  const handleSave = async () => {
    const trimmed = username.trim();
    if (!trimmed) {
      setError("Please enter a username.");
      return;
    }
    if (!USERNAME_RE.test(trimmed)) {
      setError(
        "Use 3–24 characters with letters, numbers, underscores, or hyphens."
      );
      return;
    }

    setLoading(true);
    setError("");

    try {
      let taken: string[] = [];
      try {
        const raw = window.localStorage.getItem("taken_usernames");
        const parsed = raw ? JSON.parse(raw) : [];
        if (Array.isArray(parsed)) taken = parsed;
      } catch {
        taken = [];
      }

      if (taken.includes(trimmed.toLowerCase())) {
        setError("That username is already taken on this device.");
        setLoading(false);
        return;
      }

      const nextTaken = [...taken, trimmed.toLowerCase()].slice(-200);
      window.localStorage.setItem("taken_usernames", JSON.stringify(nextTaken));
      await createUserProfile({ username: trimmed });
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to save username.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="apple-sheet-wrap fixed inset-0 z-[65] flex items-end sm:items-center justify-center p-0 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="username-modal-title"
    >
      <div className="apple-sheet-backdrop absolute inset-0" onClick={onClose} />
      <div
        className="apple-sheet-card relative w-full sm:max-w-[392px] rounded-t-[26px] sm:rounded-[24px] p-6 sm:p-7 space-y-4"
        style={{
          background: "var(--apple-bg-elevated, #ffffff)",
          color: "var(--apple-ink, #1d1d1f)",
          boxShadow:
            "0 24px 60px rgba(0, 0, 0, 0.22), 0 0 0 0.5px rgba(0, 0, 0, 0.08)",
        }}
      >
        <div className="space-y-1">
          <h2
            id="username-modal-title"
            className="text-[20px] font-semibold tracking-[-0.02em]"
          >
            Choose a handle
          </h2>
          <p
            className="text-[13px]"
            style={{ color: "var(--apple-ink-secondary, #6e6e73)" }}
          >
            Shown in your Zoned profile. You can skip and use your Google name.
          </p>
        </div>

        <div>
          <input
            type="text"
            value={username}
            maxLength={24}
            onChange={(e) => {
              setUsername(e.target.value);
              setError("");
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") void handleSave();
            }}
            placeholder="saumya"
            className="w-full rounded-xl px-3.5 py-2.5 text-[15px] font-medium focus:outline-none"
            style={{
              background: "var(--apple-bg-fill, rgba(118,118,128,0.10))",
              color: "var(--apple-ink, #1d1d1f)",
            }}
          />
        </div>

        {error && (
          <div
            className="rounded-xl px-3.5 py-2 text-[12px]"
            style={{
              background: "rgba(255, 59, 48, 0.10)",
              color: "var(--apple-red, #ff3b30)",
            }}
          >
            {error}
          </div>
        )}

        <div className="flex items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="flex-1 py-2.5 rounded-[12px] text-[14px] font-medium cursor-pointer hover:opacity-75"
            style={{
              background: "var(--apple-bg-fill, rgba(118,118,128,0.10))",
              color: "var(--apple-ink-secondary, #6e6e73)",
            }}
          >
            Skip
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={loading || username.trim().length < 3}
            className="press flex-1 py-2.5 rounded-[12px] text-[14px] font-semibold text-white cursor-pointer hover:opacity-90 disabled:opacity-50"
            style={{ background: "var(--apple-blue, #0071e3)" }}
          >
            {loading ? "Saving…" : "Continue"}
          </button>
        </div>
      </div>
    </div>
  );
}
